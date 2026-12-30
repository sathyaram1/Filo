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

/** Le segnalazioni scritte su disco, già chiuse, finché il server non le ha. [parti]: quando c'è rete chiama [lavora]. */
internal class Coda(
    private val cartella: File,
    private val posta: Posta,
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
                fun campo(valore: String) = JSONObject().put("stringValue", valore)
                val campi = JSONObject().put("text", campo(lucchetto.chiudi(testo))).put("url", campo(lucchetto.chiudi(""))).put("title", campo(""))
                    .put("name", campo("Risposta segnalata dal telefono: ${perche.voce}"))
                    .put("userAgent", campo("Filo per Android $versione, Android ${Build.VERSION.RELEASE}")).put("statusPublic", campo("open"))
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
            val campi = runCatching { JSONObject(f.readText()) }.getOrNull()
            when (if (campi == null) Posta.Esito.ARRIVATA else posta.manda(f.nameWithoutExtension, campi)) {
                Posta.Esito.ARRIVATA -> f.delete()
                Posta.Esito.RIPROVA -> fatto = false
                Posta.Esito.RIFIUTATA -> Log.w("Filo", "Il server rifiuta una segnalazione")
            }
        }
        fatto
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
