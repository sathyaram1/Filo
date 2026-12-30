package red.filo.app.aree.filtro

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import kotlin.random.Random
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.archivio.RigaNotifica.Fine
import red.filo.app.comune.archivio.RigaNotifica.Giudizio
import red.filo.app.comune.contratti.Messaggio

/**
 * Il giudizio vero sui [CASI], con la domanda che manda l'app. Costa, e parte solo a mano: FILO_BANCO_FILTRO è il file dove
 * scrivere il resoconto, OPENROUTER_API_KEY la chiave, FILO_BANCO_MODELLO il modello se non è quello di partenza, FILO_BANCO_RAGIONA per farlo ragionare.
 */
@RunWith(AndroidJUnit4::class)
class BancoDelFiltroTest {
    private class Chiamata(val verdetti: Map<Int, Verdetto>, val millis: Long, val costo: Double, val ingresso: Long, val uscita: Long, val grezza: String)

    private val modello = System.getenv("FILO_BANCO_MODELLO") ?: "anthropic/claude-haiku-5.5"

    private fun chiama(voci: List<DaGiudicare>): Chiamata {
        val r = richiesta(voci, "Nina", "HAIKU", "a1b2c3d4e5f60718")
        // La stessa forma che manda l'app ad Anthropic: con un'altra lo sforzo peserebbe diverso, e i tempi non direbbero niente.
        val corpo = JSONObject().put("model", modello).put("provider", JSONObject().put("only", JSONArray().put("anthropic"))).put("output_config", JSONObject().put("effort", r.sforzo))
            .put("max_tokens", 16_000).put("system", JSONArray().put(JSONObject().put("type", "text").put("text", r.istruzioni).put("cache_control", JSONObject().put("type", "ephemeral"))))
            .put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", (r.messaggi.single() as Messaggio.DellUtente).testo)))
        if (r.subito && "haiku" in modello && System.getenv("FILO_BANCO_RAGIONA") == null) corpo.put("thinking", JSONObject().put("type", "disabled"))
        val file = File.createTempFile("banco", ".json").apply { writeText(corpo.toString()) }
        repeat(4) { giro ->
            val da = System.nanoTime()
            // La chiave passa dall'ingresso: fra gli argomenti la leggerebbe chiunque guardi i processi.
            val p = ProcessBuilder("curl", "-sS", "--max-time", "120", "-K", "-", "-H", "Content-Type: application/json", "--data-binary", "@$file", "https://openrouter.ai/api/v1/messages").redirectErrorStream(true).start()
            p.outputStream.use { it.write("header = \"Authorization: Bearer ${System.getenv("OPENROUTER_API_KEY")}\"\n".toByteArray()) }
            val testo = p.inputStream.bufferedReader().readText()
            val millis = (System.nanoTime() - da) / 1_000_000
            val o = runCatching { JSONObject(testo) }.getOrNull()
            val risposta = o?.optJSONArray("content")?.let { c -> List(c.length()) { c.getJSONObject(it).optString("text") }.joinToString("") }
            if (risposta != null) {
                val uso = o.getJSONObject("usage")
                val ingresso = uso.getLong("input_tokens") + uso.optLong("cache_creation_input_tokens") + uso.optLong("cache_read_input_tokens")
                return Chiamata(leggiVerdetti(risposta, voci.size), millis, uso.getJSONObject("cost_details").getDouble("upstream_inference_cost"), ingresso, uso.getLong("output_tokens"), risposta)
            }
            Thread.sleep(2_000L * (giro + 1))
            if (giro == 3) error(testo.take(500))
        }
        error("mai")
    }

    /** «Aste Finte» il modello la prendeva per una truffa. */
    private fun RigaNotifica.senzaFinto(): RigaNotifica = Regex(" (Fint|Inventat)[oaie]\\b").let { r -> copy(app = app?.replace(r, ""), conversazione = conversazione?.replace(r, ""), mittente = mittente?.replace(r, ""), titolo = titolo?.replace(r, ""), testo = testo?.replace(r, "")) }

    /** Un po' di storia per ogni fonte, sempre la stessa: per una su cinque anche una correzione. */
    private fun storia(caso: Caso): List<RigaNotifica> = Random(fonteDaZittire(caso.riga).chiave.hashCode()).let { r ->
        List(r.nextInt(0, 60)) { i -> caso.riga.copy(id = 1000L + i, testo = "ciao a tutti", quando = -1L - i, fine = Fine.TOLTA.takeIf { r.nextBoolean() }, giudizio = Giudizio.NON_DOVEVA_SUONARE.takeIf { i == 0 && r.nextInt(5) == 0 && !caso.deveSuonare }) }
    }

    private fun prova(gruppi: List<List<Caso>>): Pair<List<Pair<Caso, Verdetto?>>, List<Chiamata>> {
        val mani = Executors.newFixedThreadPool(6)
        val fatte = gruppi.map { g -> mani.submit(Callable { chiama(g.map { DaGiudicare(it.riga.senzaFinto(), it.regola, storia(it)) }) }) }.map { it.get() }
        mani.shutdown()
        return gruppi.zip(fatte).flatMap { (g, c) -> g.mapIndexed { i, caso -> caso to c.verdetti[i] } } to fatte
    }

    private fun racconta(nome: String, esito: Pair<List<Pair<Caso, Verdetto?>>, List<Chiamata>>): String = buildString {
        val (coppie, chiamate) = esito
        fun quante(vero: (Caso, Verdetto?) -> Boolean) = coppie.filter { (c, v) -> vero(c, v) }
        fun Verdetto?.vale() = this?.esito ?: Esito.SUONA
        val zitte = quante { c, v -> c.deveSuonare && v.vale() != Esito.SUONA }
        val rumorose = quante { c, v -> v.vale() == Esito.SUONA && Esito.SUONA !in c.giusti }
        val altre = quante { c, v -> v.vale() != Esito.SUONA && v.vale() !in c.giusti && !c.deveSuonare }
        val rumore = quante { c, v -> c.deveSuonare && v?.rumore == true }
        val tempi = chiamate.map { it.millis }.sorted()
        appendLine("== $nome: ${coppie.size} casi, ${chiamate.size} chiamate, ${coppie.count { it.second == null }} non capite")
        appendLine("giuste ${quante { c, v -> v.vale() in c.giusti }.size}; dovevano suonare e tacciono ${zitte.size}; suonano e non dovevano ${rumorose.size}; altre sbagliate ${altre.size}; fonte detta rumore da un messaggio che conta ${rumore.size}")
        appendLine("costo ${"%.5f".format(chiamate.sumOf { it.costo })} $, a notifica ingresso ${chiamate.sumOf { it.ingresso } / coppie.size} uscita ${chiamate.sumOf { it.uscita } / coppie.size}; tempi metà ${tempi[tempi.size / 2]} ms, 95 su 100 ${tempi[tempi.size * 95 / 100]} ms, il peggiore ${tempi.last()} ms")
        for ((titolo, quali) in listOf("TACE" to zitte, "SUONA" to rumorose, "ALTRA" to altre, "RUMORE" to rumore)) quali.forEach { (c, v) -> appendLine("$titolo giusti ${c.giusti} dice ${v?.esito} (${v?.perche}) $c") }
        appendLine("esempio: ${chiamate.first().grezza.lines().take(3).joinToString(" / ")}")
    }

    @Test
    fun `quanto indovina, quanto costa e quanto ci mette`() {
        val dove = System.getenv("FILO_BANCO_FILTRO")
        assumeTrue(dove != null)
        val caso = Random(7)
        // Una giornata da duecento: arrivano a ondate, e si giudicano insieme quelle dello stesso quarto di minuto.
        val giornata = buildList {
            val sciolte = List(200) { CASI[caso.nextInt(CASI.size)] }.iterator()
            while (sciolte.hasNext()) add(List(if (caso.nextInt(10) < 6) 1 else caso.nextInt(2, 6)) { if (sciolte.hasNext()) sciolte.next() else null }.filterNotNull())
        }
        // Di un altro modello servono solo il costo e i tempi da scrivere nel menu: basta un pezzo di giornata.
        val testi = if (System.getenv("FILO_BANCO_MODELLO") != null) listOf(racconta("un pezzo di giornata", prova(giornata.take(25)))) else listOf(
            racconta("a gruppi di $PER_VOLTA", prova((1..2).flatMap { CASI.shuffled(caso).chunked(PER_VOLTA) })),
            racconta("una per volta", prova(CASI.map { listOf(it) })),
            racconta("una giornata", prova(giornata)),
        )
        File(dove!!).writeText("$modello, ${CASI.size} casi\n" + testi.joinToString("\n"))
    }
}
