package red.filo.app.aree.chiedi

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.CountDownLatch
import kotlinx.coroutines.delay
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.ServerFinto.Companion.azione
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.chiedi.ServerFinto.Companion.ricerca
import red.filo.app.aree.chiedi.ServerFinto.Companion.trovato
import red.filo.app.aree.chiedi.ServerFinto.Companion.vuoleCercare
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Costo

/** Esplorazione usa e getta. */
@RunWith(AndroidJUnit4::class)
class EsploraGiro12Test {
    private val messaggio = AzioneContata("manda_messaggio", Costo.IRREVERSIBILE)
    private val luce = AzioneContata("accendi_luce", Costo.SI_DISFA)
    private fun trova(testo: String) = pezzi(ricerca("x"), trovato("https://esempio.it/pagina"), parole(testo), ricerche = 1)
    private suspend fun Banco.stampa(caso: String) {
        println("ESPLORA [$caso] sotto=${sotto()?.testo?.replace("\n", " / ")} | risposte=${sotto()?.risposte?.map { it.testo }} | filo=${cose().map { it.toString().take(160) }} | richieste=${server.richieste.size} | cercate=${server.richieste.count { "\"web_search\"" in it.toString() }} | aperte=${aperte().map { it.perche to it.dati.take(400) }} | avvisi=$avvisi | detti=$detti | speso=${speso()}")
    }

    private suspend fun Banco.mentreCerca(chiuso: CountDownLatch) {
        server.poi(pezzi(azione("accendi_luce", mapOf("a" to "cucina")), vuoleCercare("meteo Milano"), perche = "tool_use"), pezzi(parole("a", "b"), aspetta = chiuso, dopo = -1))
        chiedi("accendi la luce e che tempo fa a Milano?")
        aspetta("che cerchi") { server.richieste.size == 2 }
        delay(400)
    }

    @Test
    fun ferma() = conBanco(luce) {
        val chiuso = CountDownLatch(1)
        mentreCerca(chiuso)
        stampa("mentre cerca")
        sotto()!!.voci.single { it.testo == "Ferma" }.alTocco()
        delay(100); fermo(); chiuso.countDown()
        stampa("fermata")
        chiediEAspetta("grazie")
        stampa("dopo la ferma, luce=${luce.fatte.size}")
    }

    @Test
    fun tolta() = conBanco(luce) {
        val chiuso = CountDownLatch(1)
        mentreCerca(chiuso)
        servizi.filo.togli(filo().first { it.cosa is CosaNelFilo.Domanda }.id)
        delay(100); fermo(); chiuso.countDown()
        stampa("tolta mentre cerca")
        chiediEAspetta("grazie")
        stampa("dopo tolta")
    }

    @Test
    fun chiusa() = conBanco(luce) {
        val chiuso = CountDownLatch(1)
        mentreCerca(chiuso)
        spegni(); chiuso.countDown()
        accendi()
        server.poi(pezzi(vuoleCercare("meteo Milano"), perche = "tool_use"), trova("Sole."), pezzi(parole("C'è il sole.")))
        davanti.value = false
        domande.motore.lavora()
        stampa("chiusa e ripresa, luce=${luce.fatte.size}")
    }

    @Test
    fun dueInsieme() = conBanco(luce) {
        server.poi(pezzi(vuoleCercare("meteo Milano"), perche = "tool_use"), pezzi(vuoleCercare("meteo Milano"), perche = "tool_use"), trova("Sole."), trova("Sole."), pezzi(parole("Uno.")), pezzi(parole("Due.")))
        chiedi("che tempo fa a Milano?"); chiedi("che tempo fa a Milano?")
        delay(300); fermo()
        stampa("due insieme")
    }

    @Test
    fun foto() {
        val casi = listOf("quanto costa questa lampada?" to "prezzo lampada Ikea Fado", "che pianta è e come si cura?" to "monstera deliciosa cura foglie gialle")
        for ((d, r) in casi) conBanco {
            val f = java.io.File(contesto.cacheDir, "a.pdf").apply { writeText("%PDF-3 x") }
            server.poi(pezzi(vuoleCercare(r), perche = "tool_use"), trova("Ecco."), pezzi(parole("Ecco.")))
            chiediEAspetta(d, Allegato.File("file://${f.path}", "a.pdf", "application/pdf"))
            stampa("allegato non leggibile: $d")
        }
    }

    @Test
    fun tettoQuasi() = conBanco(luce) {
        servizi.impostazioni.scrivi(TETTO, 5)
        servizi.archivio.spesa().prenota(ora - 1000, "claude-opus-5-6", "chiedi", 4_880_000, 0, 5_000_000)
        servizi.archivio.spesa().chiudiPrenotazioni()
        server.poi(pezzi(vuoleCercare("meteo Milano"), perche = "tool_use"))
        chiediEAspetta("che tempo fa a Milano?")
        stampa("poco tetto")
        println("ESPLORA proposte=" + proposte().map { it.testo })
    }
}
