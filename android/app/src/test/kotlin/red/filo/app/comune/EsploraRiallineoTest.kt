package red.filo.app.comune

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.CountDownLatch
import kotlin.concurrent.thread
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.ServiziVeri
import red.filo.app.aree.aggiornamenti.Aggiornamenti
import red.filo.app.comune.contratti.CHIAVE_TOLTA
import red.filo.app.comune.contratti.EsitoAzione

private const val CHIAVE = "sk-" + "ant-inventata0123456789abcdef"

@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class EsploraRiallineoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private fun frase(t: String) = Bozza.Contenuto(t)

    @Test
    fun `chiavi via, lettere in fondo, una chiave sola non lascia niente`() {
        val f = FrasiAMeta(app)
        f.lascia(frase("dille che $CHIAVE non va"), false)
        f.lascia(frase(CHIAVE), false)
        f.lascia(frase(""), false)
        f.lascia(frase("map"), true)
        f.lascia(frase("mapp"), true)
        f.lascia(frase("compra il latte"), false)
        f.aggiungi(listOf(frase("compra il latte"), frase("di ieri")))
        val pulita = "dille che $CHIAVE_TOLTA non va"
        assertEquals(listOf("compra il latte", pulita, "di ieri", "mapp"), f.tutte.map { it.testo })
        assertEquals(listOf("compra il latte", pulita, "di ieri"), f.frasi.map { it.testo })
        assertEquals(listOf("compra il latte", pulita, "di ieri"), frasiNonMandate(app).map { it.testo })
        f.togli(frase(pulita))
        assertEquals(listOf("compra il latte", "di ieri"), f.frasi.map { it.testo })
        assertTrue(CHIAVE !in app.getSharedPreferences("ricerca", 0).all.toString())
    }

    @Test
    fun `scritture insieme non perdono frasi`() {
        val via = CountDownLatch(1)
        val fili = (0 until 8).map { n -> thread { via.await(); repeat(40) { if (n % 2 == 0) FrasiAMeta(app).lascia(frase("a $n $it"), false) else FrasiAMeta(app).aggiungi(listOf(frase("b $n $it"))) } } }
        via.countDown()
        fili.forEach { it.join() }
        assertEquals(320, FrasiAMeta(app).frasi.size)
    }

    @Test
    fun `l'interruttore degli aggiornamenti si legge in parole semplici e funziona`() = runBlocking {
        val servizi = ServiziVeri(app, listOf(Aggiornamenti))
        val azione = Aggiornamenti.azioni(servizi).single()
        val spegni = JSONObject().put("accesi", false)
        assertEquals("Non cercare più da solo gli aggiornamenti di Filo, nemmeno le correzioni di sicurezza", azione.anteprima(spegni)!!.toString().let { azione.cosaSuccede(spegni) })
        assertEquals("Cercare da solo gli aggiornamenti di Filo", azione.cosaSuccede(JSONObject().put("accesi", true)))
        val esito = azione.esegui(spegni) as EsitoAzione.Fatta
        assertEquals(false, servizi.impostazioni.leggi(Aggiornamenti.AUTOMATICI))
        assertTrue(azione.annulla(esito.ricevuta!!))
        assertEquals(true, servizi.impostazioni.leggi(Aggiornamenti.AUTOMATICI))
    }
}
