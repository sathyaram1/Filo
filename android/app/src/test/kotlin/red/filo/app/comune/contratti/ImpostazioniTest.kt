package red.filo.app.comune.contratti

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.flow.take
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.yield
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import android.os.Looper
import red.filo.app.comune.ImpostazioniAndroid
import red.filo.app.finti.ImpostazioniFinte

private enum class Autonomia { CHIEDE, FA }

private val ACCESA = Impostazione.siNo("prova.accesa", true)
private val TETTO = Impostazione.intero("prova.tetto", 20, 1..1000)
private val NOME = Impostazione.testo("prova.nome")
private val LIVELLO = Impostazione.scelta("prova.livello", Autonomia.CHIEDE)

/** Le stesse prove per le impostazioni vere e per quelle finte. */
abstract class ImpostazioniTest {
    abstract val impostazioni: Impostazioni
    open fun aspettaGliAvvisi() {}

    @Test
    fun `ognuna parte dal suo valore, si cambia e si azzera`() {
        assertEquals(listOf(true, 20, "", Autonomia.CHIEDE), listOf(ACCESA, TETTO, NOME, LIVELLO).map { impostazioni.leggi(it) })
        impostazioni.scrivi(ACCESA, false)
        impostazioni.scrivi(TETTO, 50)
        impostazioni.scrivi(NOME, "  uno\ndue €  ")
        impostazioni.scrivi(LIVELLO, Autonomia.FA)
        assertEquals(listOf(false, 50, "  uno\ndue €  ", Autonomia.FA), listOf(ACCESA, TETTO, NOME, LIVELLO).map { impostazioni.leggi(it) })
        impostazioni.azzera(TETTO)
        assertEquals(20, impostazioni.leggi(TETTO))
        impostazioni.scrivi(ACCESA, true)
        assertEquals("una scelta uguale alla partenza resta una scelta", listOf(true, false), listOf(ACCESA, TETTO).map(impostazioni::scritta))
    }

    @Test
    fun `un numero oltre i limiti resta al limite, e chi lo scrive lo sa`() {
        assertEquals(1000, impostazioni.scrivi(TETTO, 5000))
        assertEquals(1000, impostazioni.leggi(TETTO))
        assertEquals(1, impostazioni.scrivi(TETTO, -3))
        assertEquals(1, impostazioni.leggi(TETTO))
        assertEquals(700, impostazioni.scrivi(TETTO, 700))
    }

    @Test
    fun `una scelta che non c'è si rifiuta, e resta quella di prima`() {
        val sola = Impostazione.scelta("prova.livello", Autonomia.CHIEDE, listOf(Autonomia.CHIEDE))
        assertThrows(IllegalArgumentException::class.java) { impostazioni.scrivi(sola, Autonomia.FA) }
        assertEquals(Autonomia.CHIEDE, impostazioni.leggi(sola))
        assertThrows(IllegalArgumentException::class.java) { Impostazione.intero("prova.storta", 0, 1..10) }
    }

    @Test
    fun `un valore salvato che non vale più torna a quello di partenza`() {
        impostazioni.scrivi(Impostazione.testo("prova.tetto"), "9999")
        impostazioni.scrivi(Impostazione.testo("prova.livello"), "SPARITO")
        impostazioni.scrivi(Impostazione.testo("prova.accesa"), "forse")
        assertEquals(20, impostazioni.leggi(TETTO))
        assertEquals(Autonomia.CHIEDE, impostazioni.leggi(LIVELLO))
        assertEquals(true, impostazioni.leggi(ACCESA))
    }

    @Test
    fun `chi segue un'impostazione vede ogni cambio suo, e non quelli delle altre`() = runBlocking {
        val visti = mutableListOf<Int>()
        val segue = launch { impostazioni.flusso(TETTO).take(3).toList(visti) }
        suspend fun fino(quanti: Int) { while (visti.size < quanti) { aspettaGliAvvisi(); yield() } }
        fino(1)
        impostazioni.scrivi(ACCESA, false)
        impostazioni.scrivi(TETTO, 30)
        fino(2)
        impostazioni.azzera(TETTO)
        fino(3)
        segue.join()
        assertEquals(listOf(20, 30, 20), visti)
    }
}

@RunWith(AndroidJUnit4::class)
class ImpostazioniFinteTest : ImpostazioniTest() {
    override val impostazioni = ImpostazioniFinte()
}

@RunWith(AndroidJUnit4::class)
class ImpostazioniAndroidTest : ImpostazioniTest() {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    override val impostazioni = ImpostazioniAndroid(contesto)
    override fun aspettaGliAvvisi() = shadowOf(Looper.getMainLooper()).idle()

    @Test
    fun `restano anche dopo che l'app si è chiusa`() {
        impostazioni.scrivi(LIVELLO, Autonomia.FA)
        assertEquals(Autonomia.FA, ImpostazioniAndroid(contesto).leggi(LIVELLO))
    }
}
