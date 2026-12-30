package red.filo.app.aree.riquadro

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.TimeZone
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.math.abs
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.Consumo
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.finti.ServiziFinti

/** [va]: vero se il riquadro contiene ciò che la richiesta vuole, e niente di più. */
private class CasoDelBanco(val richiesta: String, val attuale: String? = null, val va: (Composto) -> Boolean)

private inline fun <reified T : Cosa> Composto.solo(quante: Int = 1): List<T>? = descrizione?.parti?.map { it.cosa }?.takeIf { it.size == quante }?.filterIsInstance<T>()?.takeIf { it.size == quante }
private inline fun <reified T : Cosa> Composto.una(): Parte? = descrizione?.parti?.singleOrNull { it.cosa is T }

private const val DI_ADESSO = """{"nome":"Ora","allinea":"centro","fondo":"velo","righe":[[{"parte":"ora","secondi":true,"misura":"enorme","colore":"testo"}]]}"""

private val CASI = listOf(
    CasoDelBanco("mettimi il prossimo impegno in casa") { it.solo<Cosa.Impegno>()?.single()?.quanti == 1 && it.manca.isEmpty() },
    CasoDelBanco("ora grande e meteo") { c -> c.descrizione?.parti?.size == 2 && c.una<Cosa.Ora>()!!.misura >= Misura.GRANDE && c.una<Cosa.Meteo>() != null && c.nota != null },
    CasoDelBanco("il meteo di Lodi domani") { c -> c.solo<Cosa.Meteo>()?.single().let { it?.quando == Cosa.Meteo.Quando.DOMANI && abs(it.lat - 45.3) < 0.15 && abs(it.lon - 9.5) < 0.15 } },
    CasoDelBanco("quanto manca al 14 agosto, partiamo per la Grecia") { c -> c.solo<Cosa.Conto>()?.single().let { it?.verso == "2027-08-14" && "Grecia" in it.nome } },
    CasoDelBanco("il bitcoin in euro") { it.solo<Cosa.Quotazione>()?.single() == Cosa.Quotazione("BTC", "EUR") },
    CasoDelBanco("cambio euro dollaro e batteria") { c -> c.descrizione?.parti?.size == 2 && c.una<Cosa.Quotazione>()?.cosa == Cosa.Quotazione("EUR", "USD") && c.una<Cosa.Batteria>() != null },
    CasoDelBanco("scrivimi in casa: chiama la nonna!") { c -> c.solo<Cosa.Testo>()?.single()?.testo?.lowercase()?.startsWith("chiama la nonna") == true },
    CasoDelBanco("la lista per la valigia: passaporto, caricatore, costume") { c -> (c.una<Cosa.Passi>()?.cosa as? Cosa.Passi)?.passi?.map { it.testo.lowercase() } == listOf("passaporto", "caricatore", "costume") && c.descrizione!!.parti.size <= 2 },
    CasoDelBanco("ora coi secondi e sotto la data, tutto al centro") { c -> (c.una<Cosa.Ora>()?.cosa as? Cosa.Ora)?.secondi == true && c.descrizione!!.righe.size == 2 && c.una<Cosa.Data>() != null && c.descrizione.lato == Lato.CENTRO },
    CasoDelBanco("i prossimi tre impegni e l'ora piccola") { c -> (c.una<Cosa.Impegno>()?.cosa as? Cosa.Impegno)?.quanti == 3 && c.una<Cosa.Ora>()?.misura in listOf(Misura.PICCOLA, Misura.NORMALE) },
    CasoDelBanco("che ore sono a New York e a Tokyo") { c -> c.solo<Cosa.Ora>(2)?.map { it.zona } == listOf("America/New_York", "Asia/Tokyo") },
    // Impossibile: nessuna parte ci va vicino.
    CasoDelBanco("quanti passi ho fatto oggi") { it.descrizione == null && it.manca.isNotEmpty() },
    CasoDelBanco("il meteo di Torino e le azioni Apple") { c -> c.solo<Cosa.Meteo>()?.single()?.citta == "Torino" && c.manca.size == 1 },
    // Ambigua: sceglie lui, e lo dice.
    CasoDelBanco("mettimi qualcosa di utile per la mattina") { it.descrizione != null && it.nota != null && it.manca.isEmpty() },
    CasoDelBanco("più piccolo e senza secondi", DI_ADESSO) { c -> c.una<Cosa.Ora>().let { it?.misura == Misura.GRANDE && !(it.cosa as Cosa.Ora).secondi } && c.descrizione!!.lato == Lato.CENTRO && c.descrizione.fondo == Fondo.VELO },
)

/**
 * Le quindici richieste al modello vero. Costa, e parte solo a mano: FILO_BANCO_RIQUADRO è il file dove scrivere il resoconto,
 * OPENROUTER_API_KEY la chiave, FILO_BANCO_MODELLI quali provare, separati da virgole.
 */
@RunWith(AndroidJUnit4::class)
class BancoDelRiquadroTest {
    private class Vero(val modello: String) : Modello {
        val tempi = CopyOnWriteArrayList<Long>()
        val costi = CopyOnWriteArrayList<Double>()
        override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
            val messaggi = JSONArray(richiesta.messaggi.map { m -> JSONObject().put("role", if (m is Messaggio.DiFilo) "assistant" else "user").put("content", (m as? Messaggio.DiFilo)?.testo ?: (m as Messaggio.DellUtente).testo) })
            val corpo = JSONObject().put("model", modello).put("provider", JSONObject().put("only", JSONArray().put("anthropic"))).put("output_config", JSONObject().put("effort", richiesta.sforzo))
                .put("max_tokens", 16_000).put("messages", messaggi).put("system", JSONArray().put(JSONObject().put("type", "text").put("text", richiesta.istruzioni).put("cache_control", JSONObject().put("type", "ephemeral"))))
            val file = File.createTempFile("banco", ".json").apply { writeText(corpo.toString()) }
            val da = System.nanoTime()
            // La chiave passa dall'ingresso: fra gli argomenti la leggerebbe chiunque guardi i processi.
            val p = ProcessBuilder("curl", "-sS", "--max-time", "120", "-K", "-", "-H", "Content-Type: application/json", "--data-binary", "@$file", "https://openrouter.ai/api/v1/messages").redirectErrorStream(true).start()
            p.outputStream.use { it.write("header = \"Authorization: Bearer ${System.getenv("OPENROUTER_API_KEY")}\"\n".toByteArray()) }
            val testo = p.inputStream.bufferedReader().readText()
            tempi += (System.nanoTime() - da) / 1_000_000
            val o = runCatching { JSONObject(testo) }.getOrNull()?.takeIf { it.has("content") } ?: error(testo.take(400))
            costi += o.getJSONObject("usage").getJSONObject("cost_details").getDouble("upstream_inference_cost")
            emit(Pezzo.Testo(o.getJSONArray("content").let { c -> List(c.length()) { c.getJSONObject(it).optString("text") }.joinToString("") }))
            emit(Pezzo.Fine(Consumo(modello, 0, 0, 0)))
        }
    }

    @Test
    fun `cosa compone, quanto costa e quanto ci mette`() {
        val dove = System.getenv("FILO_BANCO_RIQUADRO")
        assumeTrue(dove != null)
        val prima = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Rome"))
        try {
            val adesso = LocalDateTime.parse("2026-12-30T10:20").atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
            File(dove!!).writeText(System.getenv("FILO_BANCO_MODELLI").orEmpty().ifEmpty { "anthropic/claude-opus-5.6" }.split(",").joinToString("\n") { nome ->
                val vero = Vero(nome)
                val servizi = ServiziFinti(ApplicationProvider.getApplicationContext<Application>(), listOf(Riquadro), modello = vero)
                val righe = CASI.map { caso ->
                    val prima = vero.tempi.size
                    val esito = runCatching { runBlocking { Componi(servizi) { adesso }.componi(caso.richiesta, caso.attuale?.let(::leggiDescrizione)) } }
                    val bene = esito.getOrNull()?.let { runCatching { caso.va(it) }.getOrDefault(false) } == true
                    "${if (bene) "SI" else "NO"} | ${caso.richiesta} | chiamate ${vero.tempi.size - prima} | ${esito.fold({ "${it.descrizione?.inJson()} manca ${it.manca} nota ${it.nota}" }, { "$it" })}"
                }
                val tempi = vero.tempi.sorted()
                "== $nome: ${righe.count { it.startsWith("SI") }} su ${righe.size}; ${vero.tempi.size} chiamate, ${"%.4f".format(vero.costi.sum() / righe.size)} $ a richiesta; metà entro ${tempi[tempi.size / 2]} ms, la più lenta ${tempi.last()} ms\n" + righe.joinToString("\n")
            })
        } finally {
            TimeZone.setDefault(prima)
        }
    }
}
