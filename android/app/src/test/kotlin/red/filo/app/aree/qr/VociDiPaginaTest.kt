package red.filo.app.aree.qr

import android.app.Application
import android.content.pm.PackageManager
import android.os.BatteryManager
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.ServiziFinti

/** Le tre voci dei QR nella pagina di Filo. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class VociDiPaginaTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi = ServiziFinti(app, listOf(Qr))
    private val batteria = shadowOf(app.getSystemService(BatteryManager::class.java))

    @Before
    fun conLaFotocamera() = shadowOf(app.packageManager).setSystemFeature(PackageManager.FEATURE_CAMERA_ANY, true)

    @After
    fun spegni() = servizi.spegni()

    private fun voce(nome: String) = Qr.vociDiPagina(servizi).single { it.testo == nome }
    private suspend fun valore(nome: String) = voce(nome).valore.first()

    @Test
    fun `il tocco spegne e riaccende, e senza permesso lo chiede invece di spegnere`() = runBlocking {
        for ((nome, quale, permesso) in listOf<Triple<String, Impostazione<Boolean>, Permesso>>(Triple("QR che inquadri", Qr.INQUADRATI, Permesso.FOTOCAMERA), Triple("QR nelle schermate", Qr.SCHERMATE, Permesso.FOTO))) {
            suspend fun stato() = servizi.impostazioni.leggi(quale) to valore(nome)
            servizi.permessi.chiesti.clear()
            assertEquals("$nome nasce spento, e non chiede niente", false to "Spento", stato())
            voce(nome).alTocco()
            assertEquals(nome, true to "Acceso", stato())
            assertEquals(nome, listOf(permesso), servizi.permessi.chiesti)
            voce(nome).alTocco()
            assertEquals(nome, false to "Spento", stato())
            voce(nome).alTocco()
            assertEquals(nome, true to "Acceso", stato())

            // Senza permesso il tocco è preso da «Attiva»: per spegnere c'è la pressione lunga.
            servizi.permessi.stati[permesso] = StatoPermesso.NEGATO
            assertEquals(nome, true to "Manca il permesso · Attiva", stato())
            voce(nome).menu().single { it.testo == "Spegni" }.alTocco()
            assertEquals(nome, false to "Spento", stato())
            voce(nome).alTocco()
            assertEquals("riaccesa si chiede subito", true to "Acceso", stato())
        }
    }

    /** Il conto si scrive in sottofondo: si guarda la pagina finché ci sono tutte. */
    private suspend fun misura(volte: String) = withTimeout(10_000) { voce("Fotocamera accesa oggi").valore.first { it.orEmpty().startsWith(volte) } }

    @Test
    fun `la misura dice volte, codici, secondi e batteria, e un trattino se il telefono non dice quanta ne ha`() = runBlocking {
        val codici = Qr.di(servizi).codici
        assertEquals("Mai", valore("Fotocamera accesa oggi"))
        // Il conto si scrive in sottofondo: letto subito, su una macchina lenta non c'era ancora.
        suspend fun aspetta(quante: String) = withTimeout(10_000) { voce("Fotocamera accesa oggi").valore.first { it.startsWith(quante) } }
        codici.conta(true, 1_400)
        aspetta("1 volta")
        assertEquals("1 volta, 1 con un QR, 1 s, batteria –", valore("Fotocamera accesa oggi"))
        repeat(30) { codici.conta(false, 2_000) }
        // Il conto si scrive in sottofondo: letto subito, su una macchina lenta ne mancava uno.
        withTimeout(10_000) { voce("Fotocamera accesa oggi").valore.first { it.startsWith("31 volte") } }
        // Mezza carica di una batteria da 5.000 mAh: intera sono 69.300 joule, e 61,4 secondi a un watt ne prendono 61,4.
        batteria.setIntProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER, 2_500_000)
        batteria.setIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY, 50)
        assertEquals("31 volte, 1 con un QR, 61 s, batteria circa 0,09%", misura("31 volte"))
    }
}
