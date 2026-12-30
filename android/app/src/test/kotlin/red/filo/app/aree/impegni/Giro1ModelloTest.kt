package red.filo.app.aree.impegni

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.TimeZone
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.finti.ModelloFinto

/**
 * #3580, giro 1, rilievo 1, col modello vero: costa meno di un centesimo e parte solo con OPENROUTER_API_KEY. Per lanciarla si copia in
 * android/app/src/test/kotlin/red/filo/app/aree/impegni/Giro1ModelloTest.kt, poi `npm run android:test -- --tests '*Giro1Modello*'`.
 */
@RunWith(AndroidJUnit4::class)
class Giro1ModelloTest {
    private class Vero : Modello {
        override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
            val corpo = JSONObject().put("model", "anthropic/claude-haiku-5.5").put("provider", JSONObject().put("only", JSONArray().put("anthropic"))).put("output_config", JSONObject().put("effort", "low"))
                .put("max_tokens", 4_000).put("thinking", JSONObject().put("type", "disabled")).put("system", richiesta.istruzioni)
                .put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", (richiesta.messaggi.single() as Messaggio.DellUtente).testo)))
            val file = File.createTempFile("giro", ".json").apply { writeText(corpo.toString()) }
            val p = ProcessBuilder("curl", "-sS", "--max-time", "120", "-K", "-", "-H", "Content-Type: application/json", "--data-binary", "@$file", "https://openrouter.ai/api/v1/messages").redirectErrorStream(true).start()
            p.outputStream.use { it.write("header = \"Authorization: Bearer ${System.getenv("OPENROUTER_API_KEY")}\"\n".toByteArray()) }
            val c = JSONObject(p.inputStream.bufferedReader().readText()).getJSONArray("content")
            emit(Pezzo.Testo(List(c.length()) { c.getJSONObject(it).optString("text") }.joinToString("")))
            emit(Pezzo.Fine(ModelloFinto.CONSUMO))
        }
    }

    /** Arrivati lunedì 28 dicembre 2026. */
    private val casi = listOf(
        "2027-01-07T18:00" to "giovedì della settimana prossima alle 18 assemblea in comune, ti aspettiamo",
        "2027-01-06T09:00" to "La aspetto mercoledì della prossima settimana alle 9 per la visita",
        "2027-01-08T20:00" to "venite a cena da noi venerdì prossimo, non questo, quello dopo? alle 20",
        "2027-01-05T15:00" to "riunione martedì della settimana prossima alle 15",
        "2027-01-12T08:30" to "dentista per te martedì tra due settimane alle 8:30, segnatelo",
    )

    @Test
    fun `r1 un giorno della settimana prossima non diventa quello di questa`() {
        assumeTrue(System.getenv("OPENROUTER_API_KEY") != null)
        val prima = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Rome"))
        try {
            val storti = casi.flatMap { (atteso, testo) ->
                List(3) {
                    val t = Telefonino(Vero(), il("2026-12-28T09:01"))
                    t.arriva(testo, "Teo", quando = il("2026-12-28T09:00"))
                    t.leggi()
                    val trovati = t.impegni()
                    t.chiudi()
                    if (trovati.map { it.quando } == listOf(il(atteso))) null else "$testo → ${trovati.map { it.scritto(il("2026-12-28T09:01")) }}"
                }.filterNotNull()
            }
            assertEquals(storti.joinToString("\n"), 0, storti.size)
        } finally {
            TimeZone.setDefault(prima)
        }
    }
}
