package red.filo.app.aree.mani

import android.app.Application
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.delay
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.Copertura
import red.filo.app.comune.SenzaAree
import red.filo.app.finti.ServiziFinti

/** Esplorazione del giro 1: stampa, non asserisce. Non resta. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class EsploraTest {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val copertura = Copertura.da(contesto)
    private val regole = Regole.da(contesto, copertura)
    private val velo = Velo(copertura)

    private fun di(s: String) = println("ESPLORA $s")

    @Test
    fun timer() {
        for (accanto in listOf(false, true)) scena(schermata(titolo("Ascolto"), testo("1:00"), tasto("Pausa", "pausa"))) {
            fun conSecondi(n: Int) = if (accanto) schermata(titolo("Ascolto"), elencoCheScorre(testo("x")), testo("$n s"), Grezzo("g", figli = listOf(tasto("Prima", "a"), tasto("Pausa", "pausa")))) else schermata(titolo("Ascolto"), testo("1:0$n"), tasto("Pausa", "pausa"))
            telefono.schermata = conSecondi(1)
            val f = compito { tocca(elemento("Pausa")) }
            telefono.schermata = conSecondi(3)
            rispondi(true)
            di("[timer accanto=$accanto] ${f()} stato=$stato fatti=${telefono.fatti}")
        }
    }

    @Test
    fun tempi() {
        for (quanti in listOf(100, 400, 1500)) {
            val s = schermata(titolo("Elenco"), elencoCheScorre(*Array(quanti) { Grezzo("r", segni = setOf(Segno.TOCCA), figli = listOf(testo("Fisioterapia lunedì $it alle 14:30, ambulatorio della dottoressa Bianchi"), testo("Conferma la presenza entro domani"))) }))
            Lettura(CHAT, s, regole, velo)
            val t = System.nanoTime()
            repeat(3) { Lettura(CHAT, s, regole, velo) }
            di("[tempi] $quanti righe: ${(System.nanoTime() - t) / 3_000_000} ms")
        }
    }

    @Test
    fun guardaDueVolte() {
        val servizi = ServiziFinti(ApplicationProvider.getApplicationContext<Application>())
        servizi.impostazioni.scrivi(Portineria.SCELTE, """{"$CHAT":"USA"}""")
        val telefono = TelefonoFinto(davanti = "altra", schermata = chat()).apply { lenta = 2_000 }
        val ambito = CoroutineScope(Dispatchers.Default + Job())
        val motore = Mani.motore(servizi, telefono, InsegnaFinta(), ambito)
        Mani.collegato.value = motore
        Mani.guarda(servizi, CHAT)
        runBlocking { delay(500) }
        di("[guarda] prima: ${motore.stato.value}")
        telefono.succede(Interruzione.TOCCO)
        val prima = motore.stato.value
        Mani.guarda(servizi, "finta.altra")
        runBlocking { delay(3_000) }
        di("[guarda] dopo il secondo: ${motore.stato.value} uguale=${prima === motore.stato.value} visto=${Mani.visto.value} fatti=${telefono.fatti}")
        motore.ferma()
        Mani.collegato.value = null
    }
}
