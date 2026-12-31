package red.filo.app.aree.edizioni

import android.os.Build
import android.util.Log
import java.io.File
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject
import red.filo.app.comune.contratti.Segnalazioni

/**
 * Le segnalazioni scritte su disco, già chiuse, finché il server non le ha. [parti]: quando c'è rete chiama [lavora].
 * [manda]: ciò che dice il server, `{ ok }`, o niente se non ci si è arrivati.
 */
internal class Coda(
    private val cartella: File,
    private val manda: suspend (JSONObject) -> JSONObject?,
    private val lucchetto: Lucchetto,
    private val versione: String,
    private val dici: suspend (String) -> Unit,
    private val parti: () -> Unit,
) : Segnalazioni {
    private val unoAllaVolta = Mutex()

    override suspend fun segnala(risposta: String, domanda: String?, perche: Segnalazioni.Perche) {
        val (testo, intera) = componi(risposta, domanda, perche)
        val scritta = withContext(Dispatchers.IO) {
            runCatching {
                val campi = JSONObject().put("text", lucchetto.chiudi(testo)).put("url", lucchetto.chiudi(""))
                    .put("name", "Risposta segnalata dal telefono: ${perche.voce}")
                    .put("userAgent", "Filo per Android $versione, Android ${Build.VERSION.RELEASE}")
                cartella.mkdirs()
                val id = UUID.randomUUID().toString().replace("-", "")
                // Prima intera a parte: spento a metà, il telefono non ne lascia una rotta.
                val nuova = File(cartella, "$id.nuova").apply { writeText(campi.toString()) }
                check(nuova.renameTo(File(cartella, "$id.json")))
            }.onFailure { Log.w("Filo", "La segnalazione non si scrive", it) }.isSuccess
        }
        if (!scritta) return dici("Non riesco a scrivere la segnalazione: c'è spazio sul telefono?")
        dici(if (intera) "Grazie. Parte appena c'è rete." else "Grazie. È lunga: parte l'inizio, appena c'è rete.")
        parti()
    }

    fun aspettano() = cartella.listFiles { f -> f.extension == "json" }.orEmpty().sortedBy { it.lastModified() }

    /** → vero se non resta niente da riprovare. Una che il server rifiuta resta qui, e si riprova alla prossima apertura. */
    suspend fun lavora(): Boolean = unoAllaVolta.withLock {
        var fatto = true
        for (f in withContext(Dispatchers.IO) { aspettano() }) {
            val campi = withContext(Dispatchers.IO) { runCatching { JSONObject(f.readText()) }.getOrNull() }
            if (campi == null) { f.delete(); continue }
            // Con lo stesso id il server ritrova quella già arrivata, se a perdersi era stata la risposta.
            val esito = manda(daMandare(campi).put("id", f.nameWithoutExtension))
            when {
                esito == null -> fatto = false
                esito.optBoolean("ok") -> f.delete()
                // Si dice una volta: riprova a ogni apertura.
                !File(cartella, "${f.nameWithoutExtension}.detta").createNewFile() -> Unit
                else -> dici("Una risposta che hai segnalato non è partita: il server non l'ha accettata. Aggiorna Filo, e ci riprovo.")
            }
            if (!f.exists()) File(cartella, "${f.nameWithoutExtension}.detta").delete()
        }
        fatto
    }

    /** Quelle rimaste da prima che ci fosse la porta del server hanno ogni valore dentro `{ "stringValue": … }`. */
    private fun daMandare(campi: JSONObject) = JSONObject().also { nuovi ->
        campi.keys().forEach { nuovi.put(it, campi.optJSONObject(it)?.optString("stringValue") ?: campi.get(it)) }
    }

    internal companion object {
        /** Il server accetta 10.000 caratteri del testo già chiuso: sono 7.400 byte in chiaro. */
        const val AL_PIU = 7_400
        const val DOMANDA_AL_PIU = 1_500

        /** → il testo, e se ci sta tutto. */
        fun componi(risposta: String, domanda: String?, perche: Segnalazioni.Perche): Pair<String, Boolean> {
            val chiesto = domanda?.trim().orEmpty()
            val prima = "Risposta segnalata dal telefono: ${perche.voce}\n\nDomanda:\n${chiesto.taglia(DOMANDA_AL_PIU).ifEmpty { "(non c'è più)" }}\n\nRisposta di Filo:\n"
            val resta = AL_PIU - prima.toByteArray().size
            val suo = risposta.trim()
            return prima + suo.taglia(resta) to (suo.toByteArray().size <= resta && chiesto.toByteArray().size <= DOMANDA_AL_PIU)
        }

        /** In byte, senza spezzare una lettera, e dicendo che è tagliato. */
        private fun String.taglia(byte: Int): String {
            if (toByteArray().size <= byte) return this
            val spazio = byte - TAGLIATO.toByteArray().size
            var fine = 0
            var presi = 0
            while (fine < length) {
                val lettera = codePointAt(fine)
                presi += when { lettera < 0x80 -> 1; lettera < 0x800 -> 2; lettera < 0x10000 -> 3; else -> 4 }
                if (presi > spazio) break
                fine += Character.charCount(lettera)
            }
            return substring(0, fine) + TAGLIATO
        }

        private const val TAGLIATO = " […tagliato]"
    }
}
