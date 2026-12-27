package red.filo.app.aree.dati

import android.content.pm.PackageManager
import androidx.room.PooledConnection
import androidx.room.deferredTransaction
import androidx.room.useReaderConnection
import androidx.sqlite.SQLiteStatement
import java.io.OutputStream
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import kotlin.coroutines.coroutineContext
import kotlinx.coroutines.ensureActive
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import org.json.JSONTokener
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.Archivio

// Il file dei dati: uno zip con la descrizione per prima e poi una tabella per file, una riga JSON per elemento. Lo legge
// anche android/strumenti/leggi-copia.mjs. Un campo si aggiunge; se uno di prima cambia senso si alza VERSIONE_FORMATO.

internal const val FORMATO = "filo-telefono"
internal const val VERSIONE_FORMATO = 1
internal const val DESCRIZIONE = "filo.json"
internal const val FILE_IMPOSTAZIONI = "impostazioni.jsonl"

/** [impronta]: cambia se cambia una riga, e dice se la copia di prima è ancora intera. */
internal class Conto(val tabella: Tabella, val righe: Long, val caratteri: Long, val dal: Long?, val al: Long?, val impronta: String)

internal class Contenuto(val conti: List<Conto>, val impostazioni: List<Pair<String, String>>) {
    val notifiche = conti.first { it.tabella.nome == NOTIFICHE }
    val righe = conti.sumOf { it.righe } + impostazioni.size
    val impronta = conti.joinToString("|") { it.impronta } + "|" + impostazioni.hashCode()

    /** Largo: i testi si comprimono a meno di metà, i nomi dei campi quasi a niente. Serve anche a dire se lo spazio basta. */
    val byte = 4_000 + conti.sumOf { it.caratteri * 7 / 10 + it.righe * 40 }

    /** Tutto tranne le notifiche, senza ciò che non c'è. */
    fun ilResto(): List<String> = conti.filter { it.tabella.nome != NOTIFICHE && it.righe > 0 }.map { it.tabella.quante(it.righe) } +
        listOfNotNull(quanteImpostazioni(impostazioni.size).takeIf { impostazioni.isNotEmpty() })
}

internal fun quanteImpostazioni(quante: Int) = if (quante == 1) "1 impostazione" else "$quante impostazioni"

/** Un lavoro lungo mentre va: [quanto] fra 0 e 1. */
internal class Avanzamento(val frase: String, val quanto: Float)

/** Una colonna com'è nell'archivio aperto adesso. */
internal class ColonnaVera(val nome: String, val tipo: String, val obbligatoria: Boolean, val partenza: String?)

internal suspend fun PooledConnection.colonne(tabella: String): List<ColonnaVera> = usePrepared("PRAGMA table_info(`$tabella`)") {
    buildList { while (it.step()) add(ColonnaVera(it.getText(1), it.getText(2), it.getLong(3) != 0L, if (it.isNull(4)) null else it.getText(4))) }
}

internal suspend fun PooledConnection.numero(domanda: String): Long? = usePrepared(domanda) { if (it.step() && !it.isNull(0)) it.getLong(0) else null }

/** [evento]: quello che racconta l'ultima copia. È nato dopo di lei, e contarlo la direbbe sempre vecchia. */
private suspend fun PooledConnection.conta(tabella: Tabella, evento: Long): Conto {
    val colonne = colonne(tabella.nome)
    val caratteri = colonne.joinToString(" + ") { "TOTAL(LENGTH(`${it.nome}`))" }
    val dove = tabella.soloDove + if (tabella.nome == EVENTI) " AND id <> $evento" else ""
    val momento = tabella.momento ?: "NULL"
    return usePrepared("SELECT COUNT(*), $caratteri, MIN($momento), MAX($momento), MAX(rowid) FROM `${tabella.nome}` WHERE $dove") {
        it.step()
        val (righe, lunghezza) = it.getLong(0) to it.getDouble(1).toLong()
        fun oNiente(indice: Int) = if (it.isNull(indice)) null else it.getLong(indice)
        Conto(tabella, righe, lunghezza, oNiente(2), oNiente(3), "$righe $lunghezza ${oNiente(4)}")
    }
}

/** Le impostazioni che escono: quelle toccate, mai le chiavi. */
private fun Servizi.impostazioniDaSalvare() = aree.impostazioni.filter { !it.segreta && impostazioni.scritta(it) }.map { it.chiave to inTesto(it) }

internal suspend fun Servizi.contenuto(evento: Long): Contenuto {
    val conti = archivio.useReaderConnection { c -> c.deferredTransaction { TABELLE.map { conta(it, evento) } } }
    return Contenuto(conti, impostazioniDaSalvare())
}

/** Scrive la copia in [dove], tutta dello stesso istante. → ciò che c'era in quell'istante. */
internal suspend fun Servizi.scriviCopia(dove: OutputStream, evento: Long, adesso: Long, avanza: (Avanzamento) -> Unit): Contenuto {
    val senzaChiavi = senzaChiavi()
    val nomiApp = NomiApp(contesto.packageManager)
    val lavoro = coroutineContext
    return archivio.useReaderConnection { c ->
        c.deferredTransaction {
            val contenuto = Contenuto(TABELLE.map { conta(it, evento) }, impostazioniDaSalvare())
            val zip = ZipOutputStream(dove)
            fun riga(testo: String) = zip.run { write(testo.toByteArray()); write('\n'.code) }
            zip.putNextEntry(ZipEntry(DESCRIZIONE))
            // L'evento dell'ultima copia manca dal conto ma nel file c'è.
            val quante = TABELLE.associateWith { numero("SELECT COUNT(*) FROM `${it.nome}` WHERE ${it.soloDove}") ?: 0 }
            zip.write(descrizione(contenuto, quante, adesso, TABELLE.associateWith { colonne(it.nome) }).toString(2).toByteArray())
            var fatte = 0L
            val tutte = quante.values.sum().coerceAtLeast(1)
            for (tabella in TABELLE) {
                zip.putNextEntry(ZipEntry(tabella.file))
                val colonne = colonne(tabella.nome)
                val scrittori = colonne.map { vera -> Scrittore(vera, tabella.colonne.find { it.nome == vera.nome }) }
                val dellaTabella = quante.getValue(tabella)
                usePrepared("SELECT ${colonne.joinToString { "`${it.nome}`" }} FROM `${tabella.nome}` WHERE ${tabella.soloDove} ORDER BY rowid") { s ->
                    val testo = StringBuilder()
                    var qui = 0L
                    while (s.step()) {
                        testo.setLength(0)
                        testo.append('{')
                        scrittori.forEachIndexed { indice, scrittore ->
                            if (indice > 0) testo.append(',')
                            scrittore.scrivi(s, indice, senzaChiavi, testo)
                            if (tabella.conNomeApp && scrittore.nome == "pacchetto") {
                                testo.append(",\"$NOME_APP\":")
                                nomiApp.di(s.getText(indice))?.let { testo.fraVirgolette(it) } ?: testo.append("null")
                            }
                        }
                        riga(testo.append('}').toString())
                        qui++
                        if (++fatte % OGNI == 0L) {
                            lavoro.ensureActive()
                            avanza(Avanzamento("${qui.scritto()} di ${tabella.quante(dellaTabella)}", fatte.toFloat() / tutte))
                        }
                    }
                }
            }
            zip.putNextEntry(ZipEntry(FILE_IMPOSTAZIONI))
            contenuto.impostazioni.forEach { (chiave, valore) ->
                riga(JSONObject().put("chiave", chiave).put("valore", senzaChiavi.pulito(valore)).toString())
            }
            zip.finish()
            contenuto
        }
    }
}

/** Ogni quante righe si guarda se fermarsi e si racconta a che punto si è. */
internal const val OGNI = 500L

/** Il campo in più accanto a `pacchetto`: serve a chi legge il file, al rientro si salta. */
private const val NOME_APP = "nomeApp"

private fun Servizi.descrizione(contenuto: Contenuto, quante: Map<Tabella, Long>, adesso: Long, colonne: Map<Tabella, List<ColonnaVera>>): JSONObject {
    fun campi(tabella: Tabella) = JSONObject().apply {
        colonne.getValue(tabella).forEach { vera ->
            put(vera.nome, tabella.colonne.find { it.nome == vera.nome }?.descrizione ?: "")
            if (tabella.conNomeApp && vera.nome == "pacchetto") put(NOME_APP, "nome dell'app come si legge sul telefono, vuoto se non c'è più")
        }
    }
    return JSONObject()
        .put("formato", FORMATO)
        .put("versione", VERSIONE_FORMATO)
        .put("archivio", Archivio.VERSIONE)
        .put("scritto", DataInTesto.scrivi(adesso))
        .put("app", contesto.packageManager.getPackageInfo(contesto.packageName, 0).versionName)
        .put(
            "leggimi",
            "I dati di Filo sul telefono. Un file .jsonl per tabella, una riga JSON per elemento, date con ora e fuso. " +
                "Dove c'era una chiave c'è scritto $CHIAVE_TOLTA.",
        )
        .put(
            "tabelle",
            JSONArray(
                TABELLE.map {
                    JSONObject().put("nome", it.nome).put("file", it.file).put("righe", quante.getValue(it))
                        .put("descrizione", it.descrizione).put("campi", campi(it))
                } + JSONObject().put("nome", "impostazioni").put("file", FILE_IMPOSTAZIONI).put("righe", contenuto.impostazioni.size)
                    .put("descrizione", "Le impostazioni cambiate a mano. Le chiavi non ci sono.")
                    .put("campi", JSONObject().put("chiave", "quale impostazione").put("valore", "com'era")),
            ),
        )
}

private class Scrittore(vera: ColonnaVera, detta: Colonna?) {
    val nome = vera.nome
    private val davanti = "\"$nome\":"
    private val tipo = vera.tipo
    private val forma = detta?.forma ?: Forma.COM_E

    fun scrivi(s: SQLiteStatement, indice: Int, senzaChiavi: SenzaChiavi, qui: StringBuilder) {
        qui.append(davanti)
        when {
            s.isNull(indice) -> qui.append("null")
            forma == Forma.DATA -> qui.append('"').append(DataInTesto.scrivi(s.getLong(indice))).append('"')
            forma == Forma.SI_NO -> qui.append(s.getLong(indice) != 0L)
            forma == Forma.JSON -> qui.valore(senzaChiavi.pulito(daJson(s.getText(indice))))
            tipo == "INTEGER" -> qui.append(s.getLong(indice))
            tipo == "REAL" -> qui.append(s.getDouble(indice))
            else -> qui.fraVirgolette(senzaChiavi.pulito(s.getText(indice)))
        }
    }

    private fun daJson(testo: String): Any = try { JSONTokener(testo).nextValue() } catch (_: JSONException) { testo }
}

private fun StringBuilder.valore(cosa: Any?) {
    when (cosa) {
        is JSONObject -> {
            append('{')
            cosa.keys().asSequence().forEachIndexed { indice, nome ->
                if (indice > 0) append(',')
                fraVirgolette(nome)
                append(':')
                valore(cosa.get(nome))
            }
            append('}')
        }
        is JSONArray -> {
            append('[')
            repeat(cosa.length()) { if (it > 0) append(','); valore(cosa.get(it)) }
            append(']')
        }
        is String -> fraVirgolette(cosa)
        else -> append(cosa.toString())
    }
}

/**
 * Come `JSONObject.quote`, che però lascia com'è mezza emoji: le app tagliano i testi delle notifiche dove capita, e in
 * UTF-8 quel mezzo carattere diventerebbe un punto di domanda.
 */
private fun StringBuilder.fraVirgolette(testo: String) {
    append('"')
    for (indice in testo.indices) {
        val c = testo[indice]
        val solo = c.isHighSurrogate() && testo.getOrNull(indice + 1)?.isLowSurrogate() != true ||
            c.isLowSurrogate() && testo.getOrNull(indice - 1)?.isHighSurrogate() != true
        when {
            c == '"' || c == '\\' -> append('\\').append(c)
            c == '\n' -> append("\\n")
            c < ' ' || c == '\u2028' || c == '\u2029' || solo -> append("\\u").append(c.code.toString(16).padStart(4, '0'))
            else -> append(c)
        }
    }
    append('"')
}

/** L'ora con millesimi e fuso: si legge a occhio, e torna identica. */
internal object DataInTesto {
    // I secondi nel fuso servono alle date di prima che i fusi fossero interi.
    private val forma = DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSSxxxxx")
    private val fuso: ZoneId get() = ZoneId.systemDefault()

    fun scrivi(quando: Long): String = forma.format(Instant.ofEpochMilli(quando).atZone(fuso))
    fun leggi(testo: String): Long = forma.parse(testo, Instant::from).toEpochMilli()
}

private class NomiApp(private val telefono: PackageManager) {
    private val visti = HashMap<String, String>()

    fun di(pacchetto: String): String? = visti.getOrPut(pacchetto) {
        try { telefono.getApplicationInfo(pacchetto, 0).loadLabel(telefono).toString() } catch (_: PackageManager.NameNotFoundException) { "" }
    }.ifEmpty { null }
}
