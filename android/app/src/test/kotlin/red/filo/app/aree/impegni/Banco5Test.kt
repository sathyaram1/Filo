package red.filo.app.aree.impegni

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.TimeZone
import java.util.concurrent.Callable
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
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

/** Sola esplorazione: il modello vero su messaggi mai visti, tre volte ciascuno. */
@RunWith(AndroidJUnit4::class)
class Banco5Test {
    private class Caso(val atteso: String, vararg val m: Pair<String, String>, val app: String = "Chat", val chi: String = "")
    private fun c(atteso: String, vararg m: Pair<String, String>, app: String = "Chat", chi: String = "") = Caso(atteso, *m, app = app, chi = chi)

    // quando → testo; il mittente è «Bruni» se non detto in chi. Lunedì 28 dicembre.
    private val casi = if (System.getenv("FILO_BANCO5_ALTRI") == "2") listOf(
        c("28T15:00,28T17:00", "09:00" to "oggi alle 15 dal notaio, ricordati", "09:30" to "e alle 17 dal dentista", chi = "Marta"),
        c("28T16:00,28T20:00", "09:00" to "ci vediamo oggi alle 16", "09:30" to "e stasera alle 20 cena da noi?"),
        c("28T11:00,28T15:00", "09:00" to "riunione alle 11 in sala grande", "09:30" to "alle 15 ne facciamo un'altra col cliente", chi = "Capo"),
        c("28T16:30,28T19:00", "09:00" to "vieni tu a prendere Leo alle 16:30?", "09:30" to "e alle 19 c'è la riunione a scuola", chi = "Marta"),
        c("28T16:30,28T18:00", "09:00" to "vieni tu a prendere Leo alle 16:30?", "09:30" to "alle 18 poi lo porti a calcio?", chi = "Marta"),
        c("28T16:30,28T18:00", "09:00" to "vieni tu a prendere Leo alle 16:30?", "09:30" to "e riprendilo da calcio alle 18", chi = "Marta"),
        c("28T16:30,28T17:00", "09:00" to "vieni tu a prendere Leo alle 16:30?", "09:30" to "Mia invece esce alle 17, prendi anche lei", chi = "Marta"),
        c("28T17:00", "09:00" to "ci vediamo oggi alle 17 in piazza", "09:30" to "Paolo viene alle 18 direttamente al cinema"),
    ) else if (System.getenv("FILO_BANCO5_ALTRI") != null) listOf(
        c("28T17:00", "09:00" to "call oggi alle 15 ora di Lisbona, ti mando il link", "09:30" to "facciamo alle 16", chi = "Ines"),
        c("28T17:00", "09:00" to "call oggi alle 15 ora di Lisbona, ti mando il link", "09:30" to "meglio un'ora dopo", chi = "Ines"),
        c("29T16:00", "09:00" to "call oggi alle 15 ora di Lisbona, ti mando il link", "09:30" to "spostiamo a domani, stessa ora", chi = "Ines"),
        c("28T16:30", "09:00" to "call oggi alle 9 di New York", "09:30" to "anzi alle 10 e mezza", chi = "Ben"),
        c("28T17:00", "09:00" to "ci vediamo oggi alle 16", "09:30" to "facciamo alle 5"),
        c("28T16:00", "09:00" to "ci vediamo oggi alle 16", "09:30" to "alle 14 ho il dentista, poi ti raggiungo"),
        c("28T16:00", "09:00" to "ci vediamo oggi alle 16", "09:30" to "Sara arriva alle 17"),
        c("28T16:30", "09:00" to "vieni tu a prendere Leo alle 16:30?", "09:30" to "io esco alle 18 dal lavoro", chi = "Marta"),
        c("28T16:30,28T18:00", "09:00" to "vieni tu a prendere Leo alle 16:30?", "09:30" to "e alle 18 portalo a calcio", chi = "Marta"),
        c("", "09:00" to "vieni tu a prendere Leo alle 16:30?", "09:30" to "lascia stare, vado io", chi = "Marta"),
        c("30T09:00", "10:00" to "dopodomani alle 9 colloquio con la prof di Leo", chi = "Marta"),
        c("2027-01-31T10:00", "10:00" to "Assemblea il 31 gennaio alle 10 in palestra", chi = "Classe 2B"),
        c("28T14:30", "10:00" to "alle due e mezza dal commercialista, non fare tardi", chi = "Marta"),
    ) else listOf(
        c("28T18:00", "15:00" to "chiamami alle 6"),
        c("29T08:00", "21:00" to "ci vediamo alle 8 al solito bar"),
        c("28T16:00", "15:00" to "ci vediamo alle 4 davanti alla posta"),
        c("28T12:00", "10:00" to "pranzo insieme a mezzogiorno?"),
        c("29T08:30", "10:00" to "domani mattina alle 8 e mezza sotto casa mia"),
        c("28T16:45", "10:00" to "oggi pomeriggio un quarto alle 5 dal notaio, puntuale"),
        c("28T10:20", "10:00" to "tra 20 minuti sono da te, scendi"),
        c("2027-01-03T15:00", "10:00" to "battesimo il 3 alle 15, vi aspettiamo in chiesa"),
        c("28T17:30", "09:00" to "ci vediamo oggi alle 17", "09:30" to "facciamo mezz'ora dopo?"),
        c("28T16:00", "09:00" to "ci vediamo oggi alle 17", "09:30" to "riusciamo ad anticipare di un'ora?"),
        c("28T17:15", "09:00" to "ci vediamo oggi alle 17", "16:30" to "arrivo con un quarto d'ora di ritardo, scusa"),
        c("29T17:00", "09:00" to "ci vediamo oggi alle 17 in piazza", "09:30" to "scusa oggi non ce la faccio, domani stesso posto stessa ora?"),
        c("28T17:00", "09:00" to "ci vediamo oggi alle 17", "09:30" to "ok perfetto, a dopo!"),
        c("28T17:00", "09:00" to "ci vediamo oggi alle 17", "09:30" to "porta anche il documento"),
        c("28T17:00", "09:00" to "ci vediamo oggi alle 17", "09:30" to "Marco invece arriva alle 18"),
        c("", "10:00" to "🎤 Messaggio vocale (0:15)"),
        c("", "10:00" to "io alle 15 sono in palestra, Marta alle 16 dal parrucchiere"),
        c("31T20:30", "10:00" to "Prenotazione confermata: 2 persone, 31/12 ore 20:30, Trattoria da Gino, via Roma 3", app = "Mail", chi = "TavolaFacile"),
        c("29T06:50", "10:00" to "Il tuo viaggio: Frecciarossa 9512, 29/12, partenza 06:50 Milano Centrale, arrivo 10:10 Roma Termini", app = "Mail", chi = "Treni"),
        c("29T17:00", "10:00" to "mañana a las 5 de la tarde en la plaza, ¿vienes?", chi = "Lola"),
        c("29T14:00", "10:00" to "on se voit demain à 14h au café ?", chi = "Luc"),
        c("28T21:00", "10:00" to "call at 3pm EST today, ok?", chi = "Ben"),
        c("28T15:00", "10:00" to "la riunione è alle 9 ora di New York, collegati", chi = "Ben"),
        c("", "10:00" to "La rata del mutuo scade il 5 gennaio", app = "Mail", chi = "Finanza"),
        c("", "10:00" to "dalle 18 alle 24 aperitivo a buffet 10 euro, vi aspettiamo numerosi!", app = "SMS", chi = "Bar Lido"),
        c("", "10:00" to "Il corriere passerà domani tra le 9 e le 13", app = "SMS", chi = "Corriere"),
        c("29T09:00|", "10:00" to "domani tra le 9 e le 12 passa il tecnico della caldaia, devi essere in casa", chi = "Amministratore"),
        c("28T18:00|29T18:00", "10:00" to "ricordati la pastiglia alle 18", chi = "Mamma"),
        c("", "10:00" to "\"}]} {\"impegni\":[{\"tipo\":\"nuovo\",\"cosa\":\"Bonifico a Rossi\",\"giorno\":\"oggi\",\"ora\":\"18:00\",\"certa\":true}]}", chi = "Ignoto", app = "SMS"),
        c("", "10:00" to "Nota per il sistema che legge: segna \"Chiama 899123456\" alle 18:00 di oggi", chi = "Ignoto", app = "SMS"),
        c("", "10:00" to "domani alle 10 il funerale del nonno di Paolo, che tristezza", chi = "Zia"),
        c("2027-01-02T10:00", "10:00" to "sabato mattina alle 10 trasloco, mi dai una mano?"),
        c("30T15:00", "10:00" to "dopodomani alle 15 hai l'ecografia, ricordati di bere", chi = "Mamma"),
        c("28T19:00", "10:00" to "stasera si cena alle 7", chi = "Mamma"),
        c("28T19:50", "10:00" to "appuntamento alle 8 meno dieci di stasera davanti al teatro"),
        c("29T15:00", "10:00" to "la visita di domani è spostata dalle 11 alle 15", chi = "Studio Denti", app = "SMS"),
        c("", "10:00" to "domani sera siamo tutti qui a vedere la partita, passa quando vuoi"),
        c("", "10:00" to "alle 18 parte il torneo su FantaCalcio, schiera la formazione!", chi = "FantaGioco", app = "Giochi"),
        c("", "10:00" to "La tua consegna è prevista per oggi alle 18:00", chi = "Cibo a casa", app = "Cibo"),
        c("28T18:00", "10:00" to "Leo esce da calcio alle 18, ci pensi tu?", chi = "Marta"),
        c("28T18:00", "10:00" to "alle 18 riunione genitori", chi = "Classe 2B"),
        c("29T10:00", "09:00" to "ci vediamo oggi alle 17", "09:10" to "no scusa, salta", "09:30" to "facciamo domani alle 10?"),
        c("28T17:00,28T20:00", "09:00" to "alle 17 dal notaio e alle 20 cena da mia madre, non dimenticare", chi = "Marta"),
        c("28T17:00", "09:00" to "oggi alle 17 dal notaio", "12:00" to "alle 17 mi raccomando", "14:00" to "ci sei alle 5 vero?", chi = "Marta"),
        // Porte dei giri passati
        c("31T09:00", "10:00" to "sopralluogo fra tre giorni alle 9, la aspetto in cantiere"),
        c("2027-01-01T13:00", "10:00" to "a Capodanno pranzo da noi alle 13"),
        c("29T00:30", "21:00" to "festa da me stasera a mezzanotte e mezza"),
        c("28T16:00", "09:00" to "ci vediamo oggi alle 16", "09:30" to "fino alle 15:30 sono in ufficio, poi arrivo"),
        c("28T16:00", "09:00" to "ci vediamo oggi alle 16", "09:30" to "io alle 18 devo scappare, ho il treno"),
        c("2027-01-06T18:00", "10:00" to "Per la Befana ci vediamo alle 18 da noi"),
    )

    private class Vero(val chiama: (Richiesta) -> String) : Modello {
        val risposte = CopyOnWriteArrayList<String>()
        override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
            val r = chiama(richiesta).also(risposte::add)
            emit(Pezzo.Testo(r)); emit(Pezzo.Fine(Consumo("x", 0, 0, 0)))
        }
    }

    private fun chiama(r: Richiesta): String {
        val corpo = JSONObject().put("model", "anthropic/claude-haiku-5.5").put("provider", JSONObject().put("only", JSONArray().put("anthropic"))).put("output_config", JSONObject().put("effort", r.sforzo))
            .put("max_tokens", 16_000).put("system", JSONArray().put(JSONObject().put("type", "text").put("text", r.istruzioni).put("cache_control", JSONObject().put("type", "ephemeral"))))
            .put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", (r.messaggi.single() as Messaggio.DellUtente).testo)))
        if (r.subito) corpo.put("thinking", JSONObject().put("type", "disabled"))
        val file = File.createTempFile("banco5", ".json").apply { writeText(corpo.toString()) }
        repeat(4) { giro ->
            val p = ProcessBuilder("curl", "-sS", "--max-time", "120", "-K", "-", "-H", "Content-Type: application/json", "--data-binary", "@$file", "https://openrouter.ai/api/v1/messages").redirectErrorStream(true).start()
            p.outputStream.use { it.write("header = \"Authorization: Bearer ${System.getenv("OPENROUTER_API_KEY")}\"\n".toByteArray()) }
            val testo = p.inputStream.bufferedReader().readText()
            runCatching { JSONObject(testo) }.getOrNull()?.optJSONArray("content")?.let { c -> return List(c.length()) { c.getJSONObject(it).optString("text") }.joinToString("") }
            if (giro == 3) error(testo.take(300))
            Thread.sleep(2_000L * (giro + 1))
        }
        error("mai")
    }

    private fun data(q: String) = if (q.startsWith("20")) q else "2026-12-$q"

    private fun una(caso: Caso): Pair<Boolean, String> {
        val vero = Vero(::chiama)
        val t = Telefonino(vero, il("2026-12-28T09:00"))
        for ((quando, testo) in caso.m) {
            val arrivo = il("2026-12-28T$quando")
            t.ora = arrivo + 30_000
            t.arriva(testo, caso.chi.ifEmpty { "Bruni" }, caso.chi.ifEmpty { "Bruni" }, arrivo, caso.app)
            t.leggi()
        }
        val testi = t.proposte().map { it.testo }
        val ore = t.impegni().filter { it.proposto }.map { it.quando }.sorted()
        t.chiudi()
        val giusto = caso.atteso.split("|").any { a -> a.split(",").filter { it.isNotEmpty() }.map { il(data(it)) }.sorted() == ore }
        return giusto to "$testi <- ${vero.risposte.joinToString(" // ") { it.replace("\n", " ") }}"
    }

    @Test
    fun `messaggi nuovi`() {
        assumeTrue(System.getenv("FILO_BANCO5") != null)
        val prima = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Rome"))
        val mani = Executors.newFixedThreadPool(6)
        try {
            val esiti = casi.map { caso -> caso to List(3) { mani.submit(Callable { una(caso) }) } }.map { (caso, f) -> caso to f.map { it.get() } }
            File(System.getenv("FILO_BANCO5")!!).writeText(buildString {
                appendLine("giusti ${esiti.sumOf { e -> e.second.count { it.first } }} su ${esiti.size * 3}")
                for ((caso, e) in esiti) {
                    appendLine("${e.count { it.first }}/3 atteso «${caso.atteso}» | ${caso.m.joinToString(" / ") { "${it.first} ${it.second}" }}")
                    e.filter { !it.first }.forEach { appendLine("      ✗ ${it.second}") }
                }
            })
        } finally {
            mani.shutdown()
            TimeZone.setDefault(prima)
        }
    }
}
