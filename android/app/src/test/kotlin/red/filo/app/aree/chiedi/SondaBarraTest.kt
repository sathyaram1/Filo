package red.filo.app.aree.chiedi

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.time.LocalDate
import java.time.LocalDateTime
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.FiloApp
import red.filo.app.aree.ascolto.Ascolto
import red.filo.app.aree.azioni.Azioni
import red.filo.app.aree.filtro.Filtro
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.finti.ServiziFinti

/** Le frasi del punto 6.4 col modello vero. */
@RunWith(AndroidJUnit4::class)
class SondaBarraTest {
    private val app = ApplicationProvider.getApplicationContext<FiloApp>()

    @Test
    fun frasi() = runBlocking {
        val out = StringBuilder()
        for (frase in listOf(
            "Calcetto fallo suonare solo se parlano di me", "Bianchi suona sempre fino a venerdì", "le promozioni di Consegne Rapide no", "le offerte di consegne rapide non devono suonare",
            "perché non ha suonato Karim?", "cosa hai zittito?", "fino alle 21 solo mia madre e Karim", "togli il rumore dalle notifiche per favore", "non mandare fuori i messaggi di Bianchi", "zittisci calceto",
        )) {
            val servizi = ServiziFinti(app, listOf(Ascolto, Filtro, Azioni))
            servizi.impostazioni.scrivi(Filtro.ACCESO, "rumore" !in frase)
            fun r(i: Int, app: String, canale: String, chat: String?, chi: String?, testo: String, esito: Esito, perche: String) = RigaNotifica(chiave = "$i", pacchetto = "finta.${app.lowercase().replace(" ", "")}", app = app, canale = canale, conversazione = chat, mittente = chi, titolo = null, testo = testo, coperta = false, quando = System.currentTimeMillis() - 60_000L * i, giorno = LocalDate.now().toString(), suonata = true, esito = esito, perche = perche)
            listOf(
                r(1, "Chat", "Messaggi", "Calcetto", "Marco Finto", "ahah", Esito.DA_PARTE, "sono solo risate"),
                r(2, "Chat", "Messaggi", "Karim", "Karim", "ok a dopo", Esito.SENZA_SUONO, "non ti chiede niente"),
                r(3, "Consegne Rapide", "Ordini", null, null, "Nuovo ordine", Esito.SUONA, "è un ordine"),
                r(4, "Consegne Rapide", "Offerte e novità", null, null, "Invita un amico", Esito.DA_PARTE, "è pubblicità"),
                r(5, "Chat", "Messaggi", "Avv. Bianchi", "Avv. Bianchi", "Ci vediamo domani", Esito.SUONA, "ti scrive"),
            ).forEach { servizi.archivio.notifiche().aggiungi(it) }
            val corpo = JSONObject().put("model", "anthropic/claude-opus-5.6").put("max_tokens", 4000).put("system", ISTRUZIONI).put("tools", JSONArray(strumenti(servizi.aree.azioni)))
                .put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", "Adesso: ${LocalDateTime.now()}\n\n$frase")))
            val file = File.createTempFile("barra", ".json").apply { writeText(corpo.toString()) }
            val p = ProcessBuilder("curl", "-sS", "--max-time", "120", "-K", "-", "-H", "Content-Type: application/json", "--data-binary", "@$file", "https://openrouter.ai/api/v1/messages").redirectErrorStream(true).start()
            p.outputStream.use { it.write("header = \"Authorization: Bearer ${System.getenv("OPENROUTER_API_KEY")}\"\n".toByteArray()) }
            val testo = p.inputStream.bufferedReader().readText()
            val c = runCatching { JSONObject(testo).getJSONArray("content") }.getOrNull()
            out.append("\n>> $frase\n")
            if (c == null) { out.append(testo.take(400)); servizi.chiudi(); continue }
            for (b in c.oggetti()) when (b.getString("type")) {
                "text" -> out.append("   dice: ${b.getString("text")}\n")
                "tool_use" -> {
                    val a = servizi.aree.azioni.find { it.nome == b.getString("name") }
                    val arg = b.getJSONObject("input")
                    val e = if (a == null || !a.nome.startsWith("filtro")) null else runCatching { a.esegui(arg).frase }.getOrElse { "$it" }
                    out.append("   ${b.getString("name")} $arg -> $e\n")
                }
            }
            servizi.chiudi()
        }
        File("/tmp/claude-0/-home-user-Filo/a07b426e-c6ed-53d1-be4e-6f4b26626b11/scratchpad/barra.txt").apply { parentFile!!.mkdirs() }.writeText(out.toString())
    }
}
