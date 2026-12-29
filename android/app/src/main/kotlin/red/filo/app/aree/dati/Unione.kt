package red.filo.app.aree.dati

import androidx.room.PooledConnection
import androidx.room.Transactor
import androidx.room.execSQL
import androidx.room.immediateTransaction
import androidx.room.useWriterConnection
import androidx.sqlite.SQLiteConnection
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import androidx.sqlite.execSQL
import java.io.File
import kotlin.coroutines.CoroutineContext
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Origine

// La copia letta sta in un database a parte, attaccato a quello vero col nome `copia`: il confronto e l'unione li fa SQLite.
// Finita l'unione, di quel database resta ciò che serve ad «Annulla».

internal class Quante(val nuove: Long, val gia: Long)

/**
 * Cosa aggiunge una copia. [completate]: le cose che c'erano già e prendono dal file ciò che qui manca, come un'etichetta.
 * [dal] e [al]: di quando sono le notifiche nuove.
 */
internal class Novita(val perTabella: Map<Tabella, Quante>, val completate: Long, val dal: Long?, val al: Long?) {
    val nuove = perTabella.values.sumOf { it.nuove }
    val notifiche = perTabella.entries.first { it.key.nome == NOTIFICHE }.value
    fun ilResto() = perTabella.filter { (tabella, quante) -> tabella.nome != NOTIFICHE && quante.nuove > 0 }.map { (tabella, quante) -> tabella.quante(quante.nuove) }
}

internal suspend fun Servizi.confronta(appoggio: File): Novita = conLaCopia(appoggio) { immediateTransaction { abbina() } }

/**
 * Tutto o niente: fermata a metà, o a telefono spento, nell'archivio non è entrata nemmeno una riga. Da chiamare senza
 * cancellazione: si guarda [lavoro] fra un passo e l'altro, o un «Ferma» arrivato a cose scritte le direbbe non entrate.
 */
internal suspend fun Servizi.unisci(appoggio: File, lavoro: CoroutineContext, avanza: (Avanzamento) -> Unit): Novita {
    val novita = conLaCopia(appoggio) {
        immediateTransaction {
            val novita = abbina()
            togliAnnullaCheNonVale()
            var fatte = 0L
            for (tabella in TABELLE) {
                completa(tabella)
                val quante = novita.perTabella.getValue(tabella).nuove
                val colonne = colonne(tabella.nome)
                val valori = colonne.joinToString { vera ->
                    val detta = tabella.colonne.find { it.nome == vera.nome }
                    val punta = detta?.puntaA
                    when {
                        vera.nome == "id" -> "a.nuovo"
                        punta != null -> idNuovo(punta, "f.`${vera.nome}`")
                        detta != null && detta.dentroPuntaA.isNotEmpty() -> conGliIdNuovi("f.`${vera.nome}`", detta.dentroPuntaA)
                        else -> "f.`${vera.nome}`"
                    }
                }
                var ultima = 0L
                var qui = 0L
                while (true) {
                    lavoro.ensureActive()
                    val passo = "tabella = '${tabella.nome}' AND nuova AND vecchio > $ultima"
                    val fino = numero("SELECT MAX(vecchio) FROM (SELECT vecchio FROM copia.abbinate WHERE $passo ORDER BY vecchio LIMIT $PASSO)") ?: break
                    esegui(
                        "INSERT INTO main.`${tabella.nome}` (${colonne.joinToString { "`${it.nome}`" }}) SELECT $valori FROM copia.abbinate a " +
                            "JOIN copia.`${tabella.nome}` f ON f.rowid = a.vecchio WHERE a.tabella = '${tabella.nome}' AND a.nuova AND a.vecchio > $ultima AND a.vecchio <= $fino ORDER BY a.vecchio",
                    )
                    ultima = fino
                    qui = minOf(qui + PASSO, quante)
                    fatte += PASSO
                    avanza(Avanzamento("${qui.scritto()} di ${tabella.quante(quante)}", (fatte.toFloat() / novita.nuove).coerceAtMost(1f)))
                }
            }
            novita
        }
    }
    archivio.invalidationTracker.refreshAsync()
    return novita
}

private const val PASSO = 2_000L

private fun idNuovo(tabella: String, vecchio: String) = "(SELECT nuovo FROM copia.abbinate WHERE tabella = '$tabella' AND vecchio = $vecchio)"

/**
 * Riscrive solo il JSON che un id ce l'ha: SQLite scrive la «/» a modo suo, e gli allegati si cercano com'erano scritti. Una
 * cosa che nella copia non c'è diventa 0, che non è di nessuna riga: senza numero varrebbe come mai detta.
 */
private fun conGliIdNuovi(json: String, dove: Map<String, String>): String {
    val cE = dove.keys.joinToString(" OR ") { "json_type($json, '$it') = 'integer'" }
    val nuovi = dove.entries.joinToString { (posto, tabella) -> "'$posto', COALESCE(${idNuovo(tabella, "json_extract($json, '$posto')")}, 0)" }
    return "CASE WHEN $cE THEN json_replace($json, $nuovi) ELSE $json END"
}

/** Toglie ciò che era arrivato da quella copia. Le righe nate dopo, e quelle che c'erano già, restano. */
internal suspend fun Servizi.togliRimesse(giornale: File) {
    conLaCopia(giornale) {
        immediateTransaction {
            for (tabella in TABELLE.reversed()) {
                esegui(
                    // Senza un id suo una parola tolta lascia il posto a un'altra: lì si va per chiave.
                    if (tabella.haId) {
                        "DELETE FROM main.`${tabella.nome}` WHERE id IN (SELECT nuovo FROM copia.abbinate WHERE tabella = '${tabella.nome}' AND nuova)"
                    } else {
                        "DELETE FROM main.`${tabella.nome}` WHERE (${tabella.chiave.joinToString()}) IN (SELECT ${tabella.chiave.joinToString()} FROM copia.`${tabella.nome}` " +
                            "WHERE rowid IN (SELECT vecchio FROM copia.abbinate WHERE tabella = '${tabella.nome}' AND nuova))"
                    },
                )
                for (colonna in tabella.colonne.filter { it.siCompleta }) {
                    val di = "FROM copia.completate WHERE tabella = '${tabella.nome}' AND colonna = '${colonna.nome}'"
                    esegui(
                        "UPDATE main.`${tabella.nome}` SET `${colonna.nome}` = NULL WHERE id IN (SELECT riga $di) " +
                            "AND `${colonna.nome}` IS (SELECT valore $di AND riga = main.`${tabella.nome}`.id)",
                    )
                }
            }
        }
    }
    archivio.invalidationTracker.refreshAsync()
}

/** Dopo l'unione: ciò che serve a [togliRimesse] va in [giornale], coi testi rimessi tolti. */
internal fun tieniPerAnnullare(appoggio: File, giornale: File, altro: (SQLiteConnection) -> Unit) {
    val db = BundledSQLiteDriver().open(appoggio.path)
    try {
        altro(db)
        // Rimpicciolirlo vuole altro spazio per un attimo: se non c'è, «Annulla» funziona anche col file intero.
        runCatching {
            TABELLE.filter { it.haId }.forEach { db.execSQL("DROP TABLE `${it.nome}`") }
            db.execSQL("DELETE FROM abbinate WHERE NOT nuova")
            db.execSQL("VACUUM")
        }
    } finally {
        db.close()
    }
    giornale.delete()
    check(appoggio.renameTo(giornale)) { "Il giornale non si sposta" }
}

private val Tabella.haId get() = colonne.any { it.nome == "id" }

internal suspend fun PooledConnection.esegui(ordine: String) = execSQL(ordine)

private suspend fun <T> Servizi.conLaCopia(file: File, cosa: suspend Transactor.() -> T): T = archivio.useWriterConnection { c ->
    c.esegui("ATTACH DATABASE '${file.path.replace("'", "''")}' AS copia")
    try {
        c.cosa()
    } finally {
        withContext(NonCancellable) { c.esegui("DETACH DATABASE copia") }
    }
}

/**
 * Per ogni riga della copia dice se nell'archivio c'è già e che id ha o avrà. Due righe con la stessa chiave si contano: due
 * notifiche distinte e uguali restano due, e la copia rimessa due volte non ne aggiunge una terza.
 */
private suspend fun PooledConnection.abbina(): Novita {
    esegui("CREATE TABLE IF NOT EXISTS copia.abbinate (tabella TEXT, vecchio INTEGER, nuovo INTEGER, nuova INTEGER, PRIMARY KEY (tabella, vecchio)) WITHOUT ROWID")
    esegui("CREATE TABLE IF NOT EXISTS copia.completate (tabella TEXT, colonna TEXT, riga INTEGER, valore, PRIMARY KEY (tabella, colonna, riga)) WITHOUT ROWID")
    esegui("DELETE FROM copia.abbinate")
    esegui("DELETE FROM copia.completate")
    // Annullata qui dopo aver salvato il file: tornerebbe a trovare, e l'elenco la direbbe ancora annullata.
    esegui(
        "DELETE FROM copia.parole WHERE origine = '${Origine.MODELLO.name}' AND (fonte, chiave, testo) IN " +
            "(SELECT fonte, chiave, testo FROM main.imparate WHERE annullata AND pesoPrima IS NULL AND suona IS NULL)",
    )
    val perTabella = TABELLE.associateWith { tabella ->
        val nome = tabella.nome
        val chiave = tabella.chiave.joinToString()
        fun numerate(dove: String, quali: String) =
            "(SELECT rowid riga, $chiave, ROW_NUMBER() OVER (PARTITION BY $chiave ORDER BY rowid) volta FROM $dove.`$nome` WHERE $quali)"
        esegui(
            "INSERT INTO copia.abbinate SELECT '$nome', f.riga, q.riga, q.riga IS NULL FROM ${numerate("copia", "1")} f " +
                "LEFT JOIN ${numerate("main", tabella.soloDove)} q ON ${tabella.chiave.joinToString(" AND ") { "f.$it = q.$it" }} AND f.volta = q.volta",
        )
        val nuove = "tabella = '$nome' AND nuova"
        if (tabella.haId) {
            val occupati = numero("SELECT EXISTS (SELECT 1 FROM copia.abbinate a JOIN main.`$nome` m ON m.id = a.vecchio WHERE a.$nuove)") == 1L
            if (occupati) {
                val base = maxOf(numero("SELECT MAX(id) FROM main.`$nome`") ?: 0, numero("SELECT seq FROM main.sqlite_sequence WHERE name = '$nome'") ?: 0)
                esegui(
                    "UPDATE copia.abbinate SET nuovo = $base + n.posto FROM (SELECT vecchio, ROW_NUMBER() OVER (ORDER BY vecchio) posto FROM copia.abbinate WHERE $nuove) n " +
                        "WHERE tabella = '$nome' AND copia.abbinate.vecchio = n.vecchio",
                )
            } else {
                esegui("UPDATE copia.abbinate SET nuovo = vecchio WHERE $nuove")
            }
        }
        for (colonna in tabella.colonne.filter { it.siCompleta }) {
            esegui(
                "INSERT INTO copia.completate SELECT '$nome', '${colonna.nome}', a.nuovo, f.`${colonna.nome}` FROM copia.abbinate a " +
                    "JOIN copia.`$nome` f ON f.rowid = a.vecchio JOIN main.`$nome` m ON m.rowid = a.nuovo " +
                    "WHERE a.tabella = '$nome' AND NOT a.nuova AND m.`${colonna.nome}` IS NULL AND f.`${colonna.nome}` IS NOT NULL",
            )
        }
        Quante(numero("SELECT COUNT(*) FROM copia.abbinate WHERE $nuove") ?: 0, numero("SELECT COUNT(*) FROM copia.abbinate WHERE tabella = '$nome' AND NOT nuova") ?: 0)
    }
    val quando = "FROM copia.abbinate a JOIN copia.$NOTIFICHE f ON f.id = a.vecchio WHERE a.tabella = '$NOTIFICHE' AND a.nuova"
    val completate = numero("SELECT COUNT(*) FROM (SELECT DISTINCT tabella, riga FROM copia.completate)") ?: 0
    return Novita(perTabella, completate, numero("SELECT MIN(f.quando) $quando"), numero("SELECT MAX(f.quando) $quando"))
}

/**
 * «Annulla» di un'azione arrivata con la copia. La ricevuta può portare un id, e con gli id cambiati disferebbe la cosa
 * sbagliata; di un'altra rimessa il giornale è rimasto sull'altro telefono.
 */
private suspend fun PooledConnection.togliAnnullaCheNonVale() {
    val cambiati = numero("SELECT EXISTS (SELECT 1 FROM copia.abbinate WHERE nuovo <> vecchio AND tabella IN (${TABELLE.filter { it.haId }.joinToString { "'${it.nome}'" }}))") == 1L
    esegui(
        "UPDATE copia.$EVENTI SET dati = json_remove(dati, '$.azione', '$.ricevuta') WHERE tipo = 'azione'" +
            if (cambiati) "" else " AND json_extract(dati, '$.azione') = '$RIMETTI_DATI'",
    )
}

private suspend fun PooledConnection.completa(tabella: Tabella) {
    for (colonna in tabella.colonne.filter { it.siCompleta }) {
        val di = "FROM copia.completate WHERE tabella = '${tabella.nome}' AND colonna = '${colonna.nome}'"
        esegui("UPDATE main.`${tabella.nome}` SET `${colonna.nome}` = (SELECT valore $di AND riga = main.`${tabella.nome}`.id) WHERE id IN (SELECT riga $di)")
    }
}
