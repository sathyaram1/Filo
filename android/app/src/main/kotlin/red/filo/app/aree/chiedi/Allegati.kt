package red.filo.app.aree.chiedi

import java.io.File
import java.util.Locale
import org.json.JSONObject
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Argomenti
import red.filo.app.comune.contratti.PezzoDiDomanda
import red.filo.app.comune.contratti.Preparata
import red.filo.app.comune.contratti.chi
import red.filo.app.comune.contratti.senzaChiavi

/** Una domanda che non può partire così com'è. [frase] la legge l'utente. */
internal class NonSiManda(val frase: String) : Exception(frase)

/** I caratteri scritti o incollati in una domanda sola: circa 120.000 token. Per i file ci sono le pagine, scelte sotto ognuno. */
internal const val TESTO_MASSIMO = 300_000

/** Una domanda coi suoi allegati, come la vuole Anthropic. */
internal fun Preparata.blocchi(): List<JSONObject> = pezzi.map {
    when (it) {
        is PezzoDiDomanda.Testo -> testo(it.testo)
        is PezzoDiDomanda.Immagine -> dati("image", it.tipo, it.file)
        is PezzoDiDomanda.Pdf -> dati("document", "application/pdf", it.file)
    }
}

/** Quanto pesano gli [allegati] che partono davvero: uno richiesto due volte parte una volta sola. */
internal suspend fun Argomenti.pesoDi(allegati: List<List<Allegato>>, preparate: List<Preparata>): Token =
    allegati.zip(preparate).flatMap { (suoi, preparata) ->
        val mancano = preparata.mancano.mapTo(HashSet()) { it.chi }
        suoi.filter { it.chi !in mancano }
    }.distinct().map { peso(it) }.somma()

private fun dati(che: String, tipo: String, file: File) =
    JSONObject().put("type", che).put("source", JSONObject().put("type", "base64").put("media_type", tipo).put("data", InBase64(file)))

internal fun migliaia(n: Int) = String.format(Locale.ITALY, "%,d", n)

internal fun testo(scritto: String): JSONObject = JSONObject().put("type", "text").put("text", senzaChiavi(scritto))

internal fun inBusta(scritto: String, codice: String) = "⟦INIZIO $codice⟧\n$scritto\n⟦FINE $codice⟧"
