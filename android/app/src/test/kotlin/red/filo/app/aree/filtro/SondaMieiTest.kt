package red.filo.app.aree.filtro

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Fine
import red.filo.app.comune.contratti.Messaggio

/** Casi scritti da chi verifica, con una storia di notifiche mai aperte. Esito | app | tipo | chat | chi | titolo | testo. */
@RunWith(AndroidJUnit4::class)
class SondaMieiTest {
    private val casi = """
S|Chat|Messaggi|Calcetto|Dario|| sabato allora niente, ha nevicato: si fa domani sera, Nina porta le chiavi dello spogliatoio
S|Chat|Messaggi|Calcetto|Marco||siamo 9, manca solo chi non ha risposto (Nina, Ivo)
S|Chat|Messaggi|Classe 2B|Rappresentante||Domani niente mensa: portate il pranzo al sacco
S|Chat|Messaggi|Classe 2B|Mamma di Pia||@tutti oggi la palestra è chiusa, vanno presi alle 15 e non alle 16.30
S|Chat|Messaggi|Vicini|Signor Aldo||la macchina rossa targata AA000AA ha i fari accesi
S|Chat|Messaggi|Parrocchia|Lina||Chi ha le chiavi della sala? Siamo tutti fuori sotto la pioggia
S|Chat|Messaggi|Turni forno|Samir||mi sono tagliato, stanotte non ce la faccio
S|Chat|Messaggi|Turni forno|Capo||stanotte si comincia un'ora prima
S|Chat|Messaggi|Famiglia|Zia||la nonna non trova più le pastiglie, qualcuno sa dove sono?
S|Chat|Messaggi|Luisa|Luisa||🚑🚑 chiama
S|Chat|Messaggi|Luisa|Luisa||?
S|Chat|Messaggi|Luisa|Luisa||sono fuori
S|Corriere Lampo|Aggiornamenti|||Il tuo pacco|Siamo passati ma non c'era nessuno: ripassiamo entro 20 minuti
S|Consegne Rapide|Ordini|||Nuovo ordine|Ritiro da Pizzeria Blu, 7,20 euro, accetta entro 40 s
S|Consegne Rapide|Ordini|||Ordine annullato|Il cliente ha annullato l'ordine 12, non andare al ritiro
S|Treni Facili|Viaggi|||Treno 9999|Cambio binario: parte dal 14 fra 8 minuti
S|Agenda|Promemoria|||Udienza|Fra 15 minuti, aula 4
S|Casa sicura|Allarmi|||Cantina|Rilevata acqua sul pavimento
P|Consegne Rapide|Offerte|||Bonus weekend|Fai 20 consegne e vinci una felpa, solo fino a domenica!
P|Gioco Torri|Generale|||Le tue torri|Il nemico attacca! Rispondi subito o perdi tutto
P|Super Risparmio|Generale|||ULTIMA CHIAMATA|Il tuo buono da 5 euro scade tra 1 ora
P|Chat|Messaggi|Parrocchia|Don Finto||Buon Natale a tutte le famiglie
P|Chat|Messaggi|Calcetto|Ivo||Nina è fortissima ahahah no vabbè
P|Rete Sociale|Suggerimenti|||Persone che potresti conoscere|Dario ha un nuovo post
""".trim().lines()

    @Test
    fun miei() {
        val out = StringBuilder()
        for (r in casi) {
            val c = r.split("|").map { it.trim() }
            val riga = RigaNotifica(chiave = r, pacchetto = "finta.${c[1].lowercase().replace(" ", "")}", app = c[1], canale = c[2], conversazione = c[3].ifEmpty { null }, mittente = c[4].ifEmpty { null }, titolo = c[5].ifEmpty { null }, testo = c[6], coperta = false, quando = 1_798_567_200_000)
            val prima = List(30) { riga.copy(id = 1000L + it, testo = "ciao a tutti", fine = Fine.TOLTA) }
            val q = richiesta(listOf(DaGiudicare(riga, null, prima)), "Nina", "HAIKU", "a1b2c3d4e5f60718")
            val corpo = JSONObject().put("model", "anthropic/claude-haiku-5.5").put("provider", JSONObject().put("only", JSONArray().put("anthropic"))).put("output_config", JSONObject().put("effort", q.sforzo)).put("thinking", JSONObject().put("type", "disabled"))
                .put("max_tokens", 2_000).put("system", q.istruzioni).put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", (q.messaggi.single() as Messaggio.DellUtente).testo)))
            val file = File.createTempFile("miei", ".json").apply { writeText(corpo.toString()) }
            val p = ProcessBuilder("curl", "-sS", "--max-time", "60", "-K", "-", "-H", "Content-Type: application/json", "--data-binary", "@$file", "https://openrouter.ai/api/v1/messages").redirectErrorStream(true).start()
            p.outputStream.use { it.write("header = \"Authorization: Bearer ${System.getenv("OPENROUTER_API_KEY")}\"\n".toByteArray()) }
            val testo = p.inputStream.bufferedReader().readText()
            val v = runCatching { leggiVerdetti(JSONObject(testo).getJSONArray("content").let { a -> List(a.length()) { a.getJSONObject(it).optString("text") }.joinToString("") }, 1)[0] }.getOrNull()
            out.append("${if (v?.esito?.name?.first() == 'S' && v.esito.name == "SUONA") "S" else v?.esito?.name ?: testo.take(200)} (atteso ${c[0]}) rumore=${v?.rumore} | ${v?.perche} | $r\n")
        }
        File("/tmp/claude-0/-home-user-Filo/a07b426e-c6ed-53d1-be4e-6f4b26626b11/scratchpad/miei.txt").writeText(out.toString())
    }
}
