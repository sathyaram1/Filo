package red.filo.app.aree.chiedi

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.CountDownLatch
import org.json.JSONObject
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.ServerFinto.Companion.azione
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Costo

@RunWith(AndroidJUnit4::class)
class Giro8R1Test {
    private val vecchia = "metti un timer di cinque minuti"

    /** O la vecchia domanda non parte più, o parte con qualcosa (una nota, la risposta che ha avuto) che la dice chiusa. */
    private suspend fun Banco.laVecchiaPassaPerChiusa() {
        ora += 60_000
        chiediEAspetta("apri le mappe")
        val messaggi = server.richieste.last().getJSONArray("messages")
        val scritti = (0 until messaggi.length()).flatMap { m ->
            val blocchi = messaggi.getJSONObject(m).getJSONArray("content")
            (0 until blocchi.length()).map { blocchi.getJSONObject(it) }.map(JSONObject::toString).zip((0 until blocchi.length()).map { blocchi.getJSONObject(it).optString("text") })
        }.map { it.second }
        if (scritti.none { vecchia in it }) return
        val soloDomande = Regex("""\[[^\]\n]*]\n(${Regex.escape(vecchia)}|apri le mappe)""")
        val soloOra = Regex("""Adesso: [^\n]*\.""")
        val altro = scritti.filterNot { soloDomande.matches(it.trim()) || soloOra.matches(it.trim()) }
        assertTrue("la domanda chiusa torna al modello come una richiesta da fare, e niente dice che è chiusa: $scritti", altro.isNotEmpty())
    }

    @Test
    fun `r1 una domanda fermata prima delle parole non torna come richiesta da fare`() = conBanco {
        val resto = CountDownLatch(1)
        server.poi(pezzi(parole("Lo metto"), aspetta = resto, dopo = 0))
        chiedi(vecchia)
        aspetta("il modo di fermarla") { sotto()?.voci.orEmpty().any { it.testo == "Ferma" } }
        aspetta("che la richiesta sia arrivata") { server.richieste.isNotEmpty() }
        sotto()!!.voci.single { it.testo == "Ferma" }.alTocco()
        fermo()
        resto.countDown()
        aspetta("che non resti aperta") { aperte().isEmpty() }
        laVecchiaPassaPerChiusa()
    }

    @Test
    fun `r1 tolta la risposta in arrivo la domanda non torna come richiesta da fare`() = conBanco {
        val resto = CountDownLatch(1)
        server.poi(pezzi(parole("Lo metto ", "subito"), aspetta = resto))
        chiedi(vecchia)
        aspetta("le prime parole") { risposta() == "Lo metto " }
        servizi.filo.togli(filo().last { it.cosa is CosaNelFilo.Risposta }.id)
        fermo()
        resto.countDown()
        aspetta("che non resti aperta") { aperte().isEmpty() }
        laVecchiaPassaPerChiusa()
    }

    @Test
    fun `r1 tolta la riga di un'azione fatta la domanda non torna come richiesta da fare`() {
        val timer = AzioneContata("metti_timer", Costo.SI_DISFA)
        conBanco(timer) {
            server.poi(pezzi(azione("metti_timer", mapOf("a" to "cinque minuti")), perche = "tool_use"))
            chiediEAspetta(vecchia)
            assertTrue("il timer è messo", timer.fatte.size == 1)
            servizi.filo.togli(filo().last { it.cosa is CosaNelFilo.Azione }.id)
            filo().filter { it.cosa is CosaNelFilo.Risposta }.forEach { servizi.filo.togli(it.id) }
            laVecchiaPassaPerChiusa()
        }
    }

    @Test
    fun `r1 tolta una risposta finita la domanda non torna come richiesta da fare`() = conBanco {
        server.poi(pezzi(parole("Il timer c'è già.")))
        chiediEAspetta(vecchia)
        servizi.filo.togli(filo().last { it.cosa is CosaNelFilo.Risposta }.id)
        laVecchiaPassaPerChiusa()
    }
}
