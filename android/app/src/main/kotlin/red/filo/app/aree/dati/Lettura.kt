package red.filo.app.aree.dati

import androidx.room.useReaderConnection
import androidx.sqlite.SQLiteConnection
import androidx.sqlite.SQLiteStatement
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import androidx.sqlite.execSQL
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.util.zip.CRC32
import java.util.zip.CheckedInputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipException
import java.util.zip.ZipFile
import kotlin.coroutines.coroutineContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ensureActive
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Bozza
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.Archivio
import red.filo.app.comune.archivio.CosaScritta
import red.filo.app.comune.archivio.allegatiDaTesto
import red.filo.app.comune.archivio.letta
import red.filo.app.comune.archivio.scritta
import red.filo.app.comune.contratti.CHIAVE_TOLTA
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.piena

internal enum class Rifiuto(val frase: String) {
    ROVINATO("Questo file è incompleto, non posso usarlo. I tuoi dati sono come prima."),
    PIU_NUOVO("Questo file viene da un Filo più recente. Aggiorna Filo e riprova."),
    DEL_COMPUTER("Questa è una copia del Filo per computer: sul telefono non entra."),
    NON_DI_FILO("Questo non è un file di Filo."),
    NON_SI_APRE("Non riesco ad aprire questo file. Se sta su un disco in rete, controlla la connessione."),
    SENZA_POSTO("Sul telefono non c'è abbastanza spazio per leggere questo file. I tuoi dati sono come prima."),
}

internal class FileRifiutato(val perche: Rifiuto, causa: Throwable? = null) : Exception(perche.name, causa)

/** [piuNuova]: scritta da un Filo più recente, e ciò che qui non si conosce non è entrato. */
internal class CopiaLetta(val scritta: Long, val righe: Map<Tabella, Long>, val impostazioni: Map<String, String>, val frasi: List<Bozza.Contenuto>, val piuNuova: Boolean)

/**
 * Legge tutta la copia e la controlla prima che l'archivio venga toccato: ciò che è buono finisce in [appoggio], un
 * database a parte. Un file che non va lancia [FileRifiutato].
 */
internal suspend fun Servizi.leggiCopia(copia: File, appoggio: File, avanza: (Avanzamento) -> Unit): CopiaLetta {
    var piuNuova = false
    try {
        val colonne = archivio.useReaderConnection { c -> TABELLE.associateWith { c.colonne(it.nome) } }
        return apriZip(copia).use { zip ->
            val db = BundledSQLiteDriver().open(appoggio.path)
            val lettore = Lettore(zip, db, colonne, avanza)
            try { lettore.leggi() } finally { piuNuova = lettore.piuNuova; db.close() }
        }
    } catch (e: CancellationException) {
        throw e
    } catch (e: FileRifiutato) {
        throw e
    } catch (e: Throwable) {
        // Un campo del tipo sbagliato, una data storta, un JSON a metà: per chi l'ha scelto è lo stesso file rovinato. Anche
        // gli Error: mille parentesi una dentro l'altra finiscono la pila, e chiuderebbero l'app.
        throw FileRifiutato(if (spazioFinito(e)) Rifiuto.SENZA_POSTO else if (piuNuova) Rifiuto.PIU_NUOVO else Rifiuto.ROVINATO, e)
    }
}

private fun apriZip(copia: File): ZipFile = try {
    ZipFile(copia)
} catch (e: ZipException) {
    // Uno zip tagliato ha perso l'indice, che sta in fondo; ma il primo file ha ancora il suo nome, e si sa di chi era.
    val inizio = copia.inputStream().use { it.readNBytesOvunque(30 + DESCRIZIONE.length) }
    val nostro = inizio.size > 30 && inizio.decodeToString(30) == DESCRIZIONE.take(inizio.size - 30)
    throw FileRifiutato(if (nostro) Rifiuto.ROVINATO else Rifiuto.NON_DI_FILO, e)
}

/** `readNBytes` c'è solo da Android 13. */
private fun InputStream.readNBytesOvunque(quanti: Int): ByteArray {
    val letti = ByteArray(quanti)
    var fin = 0
    while (fin < quanti) { val n = read(letti, fin, quanti - fin); if (n < 0) break; fin += n }
    return letti.copyOf(fin)
}

private class Lettore(private val zip: ZipFile, private val db: SQLiteConnection, private val colonne: Map<Tabella, List<ColonnaVera>>, private val avanza: (Avanzamento) -> Unit) {
    /** L'archivio da cui viene è di una versione che qui non c'è ancora. */
    var piuNuova = false
        private set

    private fun rovinato(): Nothing = throw FileRifiutato(Rifiuto.ROVINATO)

    suspend fun leggi(): CopiaLetta {
        val descrizione = zip.getEntry(DESCRIZIONE)?.let(::descrizione) ?: throw FileRifiutato(
            if (zip.getEntry("data.json") != null && zip.getEntry("manifest.json") != null) Rifiuto.DEL_COMPUTER else Rifiuto.NON_DI_FILO,
        )
        if (descrizione.getInt("versione") > VERSIONE_FORMATO) throw FileRifiutato(Rifiuto.PIU_NUOVO)
        // Chi torna alla versione di prima ha in mano proprio un file così: ciò che questo Filo conosce entra.
        piuNuova = descrizione.getInt("archivio") > Archivio.VERSIONE
        val vecchio = descrizione.getInt("versione") < VERSIONE_FORMATO || descrizione.getInt("archivio") < Archivio.VERSIONE
        val dette = descrizione.getJSONArray("tabelle").let { a -> List(a.length()) { a.getJSONObject(it) } }.associate { it.getString("nome") to it.getLong("righe") }
        val tutte = dette.values.sum().coerceAtLeast(1)

        // Il file d'appoggio si butta: se si spegne il telefono si rilegge la copia.
        db.execSQL("PRAGMA journal_mode = OFF")
        db.execSQL("PRAGMA synchronous = OFF")
        db.execSQL("BEGIN")
        var prima = 0L
        val righe = TABELLE.associateWith { tabella ->
            db.execSQL("CREATE TABLE `${tabella.nome}` (${colonne.getValue(tabella).joinToString { if (it.nome == "id") "`id` INTEGER PRIMARY KEY" else "`${it.nome}` ${it.tipo}" }})")
            if (tabella.chiaveUnica) db.execSQL("CREATE UNIQUE INDEX `unica_${tabella.nome}` ON `${tabella.nome}` (${tabella.chiave.joinToString()})")
            // Una versione di prima può non averla ancora avuta.
            val quante = dette[tabella.nome] ?: if (vecchio) return@associateWith 0L else throw FileRifiutato(if (piuNuova) Rifiuto.PIU_NUOVO else Rifiuto.ROVINATO)
            tabella(tabella, quante, vecchio, prima, tutte)
            prima += quante
            quante
        }
        val impostazioni = buildMap {
            val lette = righe(FILE_IMPOSTAZIONI) { o -> put(o.getString("chiave"), o.getString("valore")) }
            if (lette != dette["impostazioni"]) rovinato()
        }
        // Le copie di prima non le avevano.
        val frasi = buildList {
            val quante = dette[FRASI_A_META] ?: return@buildList
            val lette = righe(FILE_FRASI) { o -> add(Bozza.Contenuto(o.getString("testo"), allegatiDaTesto(o.getJSONArray("allegati").toString()))) }
            if (lette != quante) rovinato()
        }
        db.execSQL("COMMIT")
        return CopiaLetta(DataInTesto.leggi(descrizione.getString("scritto")), righe, impostazioni, frasi.filter { it.piena }, piuNuova)
    }

    private fun descrizione(voce: ZipEntry): JSONObject {
        if (voce.size > RIGA_PIU_LUNGA) throw FileRifiutato(Rifiuto.NON_DI_FILO)
        val letta = runCatching { JSONObject(controllato(voce) { it.readBytes().decodeToString() }) }.getOrElse { rovinato() }
        if (letta.optString("formato") != FORMATO) throw FileRifiutato(Rifiuto.NON_DI_FILO)
        return letta
    }

    private suspend fun tabella(tabella: Tabella, quante: Long, vecchio: Boolean, prima: Long, tutte: Long) {
        val vere = colonne.getValue(tabella)
        val lettori = vere.map { vera -> LettoreDiColonna(vera, tabella.colonne.find { it.nome == vera.nome }, vecchio) }
        val lavoro = coroutineContext
        var lette = 0L
        db.prepare("INSERT INTO `${tabella.nome}` (${vere.joinToString { "`${it.nome}`" }}) VALUES (${vere.joinToString { "?" }})").use { s ->
            righe(tabella.file) { o ->
                if (tabella.nome == EVENTI) controllaEvento(o)
                if (tabella.nome == FRASI) sistemaFrase(o)
                // Una parola imparata che era una chiave: senza, non porta a niente, e due così sarebbero la stessa.
                if (!tabella.chiaveUnica || tabella.chiave.none { CHIAVE_TOLTA in o.optString(it) }) {
                    s.reset()
                    lettori.forEachIndexed { indice, lettore -> lettore.metti(o, s, indice + 1) }
                    s.step()
                }
                if (++lette % OGNI == 0L) {
                    lavoro.ensureActive()
                    avanza(Avanzamento("Leggo ${lette.scritto()} di ${tabella.quante(quante)}", (prima + lette).toFloat() / tutte))
                }
            }
        }
        if (lette != quante) rovinato()
    }

    /** Il filo si legge tutto insieme: un evento che non si legge lo fermerebbe a ogni apertura. Se non va, qui lancia. */
    private fun controllaEvento(o: JSONObject) {
        val cosa = CosaScritta(o.getString("tipo"), o.getString("testo"), o.get("dati").toString()).letta()
        // La copia l'ha colta mentre arrivava, e il resto non arriverà più.
        if (cosa is CosaNelFilo.Risposta && !cosa.finita) o.put("dati", cosa.copy(finita = true).scritta().dati)
    }

    private fun sistemaFrase(o: JSONObject) {
        // Partono solo con un tocco: da sole, appena c'è la rete o la chiave, partirebbero anche dal telefono da cui viene la copia.
        if (o.getString("perche") in PARTONO_DA_SOLE) o.put("perche", ErroreModello.ALTRO.name)
        if (!o.has("dati")) return
        // In un file cambiato a mano la domanda sopra il sì può dire una cosa e farne un'altra. Senza, il tocco la richiede al modello.
        o.put("dati", JSONObject(o.get("dati").toString()).apply { remove("conferme"); if (optString("fermo") == "CONFERMA") remove("fermo") })
    }

    private inline fun righe(file: String, cosa: (JSONObject) -> Unit): Long {
        var quante = 0L
        controllato(zip.getEntry(file) ?: rovinato()) { dentro ->
            val riga = ByteArrayOutputStream()
            val pezzo = ByteArray(64 * 1024)
            while (true) {
                val letti = dentro.read(pezzo)
                if (letti < 0) break
                var inizio = 0
                for (i in 0 until letti) if (pezzo[i] == '\n'.code.toByte()) {
                    riga.write(pezzo, inizio, i - inizio)
                    cosa(JSONObject(riga.toString("UTF-8")))
                    quante++
                    riga.reset()
                    inizio = i + 1
                }
                riga.write(pezzo, inizio, letti - inizio)
                if (riga.size() > RIGA_PIU_LUNGA) rovinato()
            }
            if (riga.size() > 0) rovinato()
        }
        return quante
    }

    /** `ZipFile` non guarda il codice di controllo: un byte cambiato passerebbe in silenzio. */
    private inline fun <T> controllato(voce: ZipEntry, leggi: (InputStream) -> T): T =
        CheckedInputStream(zip.getInputStream(voce), CRC32()).use { dentro ->
            leggi(dentro).also { if (dentro.checksum.value != voce.crc) rovinato() }
        }
}

/** Molto più di qualunque notifica o risposta: ferma solo un file fatto apposta per riempire la memoria. */
private const val RIGA_PIU_LUNGA = 64 * 1024 * 1024

private val PARTONO_DA_SOLE = setOf(ErroreModello.RETE.name, ErroreModello.CHIAVE.name)

/** Oltre, un id nuovo non troverebbe più posto dopo di lui. Quelli delle pagine sono l'ora in milionesimi di secondo. */
private val ID_AMMESSI = 1L..1_000_000_000_000_000_000L

private class LettoreDiColonna(private val vera: ColonnaVera, private val detta: Colonna?, private val vecchio: Boolean) {
    private val forma = detta?.forma ?: Forma.COM_E

    fun metti(o: JSONObject, s: SQLiteStatement, posto: Int) {
        if (!o.has(vera.nome)) {
            // Una colonna nata dopo quella copia prende il valore che le dà il suo passo di aggiornamento.
            require(vecchio) { "manca ${vera.nome}" }
            return when {
                vera.partenza != null -> s.bindText(posto, vera.partenza.trim('\''))
                vera.obbligatoria && vera.tipo == "TEXT" -> s.bindText(posto, "")
                vera.obbligatoria -> s.bindLong(posto, 0)
                else -> s.bindNull(posto)
            }
        }
        val valore = o.get(vera.nome)
        if (valore == JSONObject.NULL) {
            require(!vera.obbligatoria) { "${vera.nome} è vuota" }
            return s.bindNull(posto)
        }
        detta?.ammessi?.let { require(valore in it) { "${vera.nome} non può valere $valore" } }
        when {
            forma == Forma.DATA -> s.bindLong(posto, DataInTesto.leggi(valore as String))
            forma == Forma.SI_NO -> s.bindLong(posto, if (valore as Boolean) 1 else 0)
            forma == Forma.JSON -> s.bindText(posto, if (valore is JSONObject || valore is JSONArray) valore.toString() else valore as String)
            vera.tipo == "INTEGER" -> s.bindLong(posto, intero(valore).also { if (vera.nome == "id") require(it in ID_AMMESSI) })
            vera.tipo == "REAL" -> s.bindDouble(posto, (valore as Number).toDouble())
            else -> s.bindText(posto, valore as String)
        }
    }

    private fun intero(valore: Any): Long = when (valore) {
        is Int -> valore.toLong()
        is Long -> valore
        else -> throw IllegalArgumentException("${vera.nome} non è un numero intero")
    }
}

/** Lo dicono in modi diversi chi scrive un file («ENOSPC», «No space left») e SQLite («disk is full»). */
internal fun spazioFinito(e: Throwable): Boolean = generateSequence(e) { it.cause }.any { c ->
    listOf("ENOSPC", "No space left", "is full").any { c.message.orEmpty().contains(it) }
}
