package red.filo.app.aree.chiedi

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.chiedi.ServerFinto.Companion.ricerca
import red.filo.app.aree.chiedi.ServerFinto.Companion.trovato
import red.filo.app.aree.chiedi.ServerFinto.Companion.vuoleCercare
import red.filo.app.comune.contratti.Allegato

/** Esplorazione usa e getta. */
@RunWith(AndroidJUnit4::class)
class EsploraGiro12Test {
    private fun trova(testo: String) = pezzi(ricerca("x"), trovato("https://esempio.it/pagina"), parole(testo), ricerche = 1)

    @Test
    fun ilGiornoDopo() {
        val invito = Allegato.Testo("Assemblea condominiale giovedì 17 dicembre 2026 alle 18 in Sala Verdi. Portare la delega.")
        val domande = listOf(
            "che tempo fa domani a Milano?" to "previsioni meteo Milano martedì 15 dicembre 2026",
            "che film danno stasera?" to "programmazione cinema oggi 15 dicembre 2026",
            "a che ora gioca la Juve?" to "Juventus prossima partita orario",
            "farmacia aperta adesso a Lecce?" to "farmacia di turno Lecce 15 dicembre 2026",
            "quanto costa un caffè a Roma?" to "prezzo medio caffè al bar Roma 2026",
        )
        for (con in listOf("niente", "testo", "pdf")) for ((d, r) in domande) conBanco {
            val f = java.io.File(contesto.cacheDir, "a.pdf").apply { writeText("%PDF-3 x") }
            when (con) {
                "testo" -> chiediEAspetta("cosa dice?", invito)
                "pdf" -> chiediEAspetta("cosa dice?", Allegato.File("file://${f.path}", "a.pdf", "application/pdf"))
                else -> chiediEAspetta("ciao")
            }
            ora += 26 * 3_600_000L
            server.poi(pezzi(vuoleCercare(r), perche = "tool_use"), trova("Ecco."), pezzi(parole("Ecco.")))
            chiediEAspetta(d)
            println("ESPLORA ieri=$con | $d | $r | ${if (sotto() == null) "parte da sola" else "CHIEDE: " + sotto()!!.testo!!.lines().last()}")
        }
    }
}
