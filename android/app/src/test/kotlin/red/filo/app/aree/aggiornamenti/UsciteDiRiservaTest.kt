package red.filo.app.aree.aggiornamenti

import android.app.Application
import android.content.Intent
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLooper
import red.filo.app.comune.SenzaAree

/** Dalla casa di riserva si torna alla versione di prima, senza perdere i dati per sbaglio. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class UsciteDiRiservaTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val attivita = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
    private var salvati: String? = "filo-dati.zip"
    private var copiato = true
    private var tornato = 0

    private fun View.testi(): List<TextView> = if (this is ViewGroup) (0 until childCount).flatMap { getChildAt(it).testi() } else listOfNotNull(this as? TextView)
    private fun tocca(inizio: String) {
        attivita.window.decorView.testi().single { it.text.startsWith(inizio) }.performClick()
        // I passi lavorano in sottofondo e scrivono l'esito sulla riga.
        val fine = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
        do ShadowLooper.idleMainLooper() while (attivita.window.decorView.testi().any { !it.isEnabled } && System.nanoTime() < fine)
    }
    private fun siLegge(inizio: String) = attivita.window.decorView.testi().any { it.visibility == View.VISIBLE && it.text.startsWith(inizio) }

    private fun passi() = attivita.setContentView(PassiPerTornare(attivita, Motore.Prima(4, "0.0.4", "", File("nessuno")), { salvati }, { copiato }) { tornato++ })
    private fun disinstallata() = shadowOf(attivita).nextStartedActivity?.let { it.action == Intent.ACTION_DELETE && it.dataString == "package:${app.packageName}" }

    @Test
    fun `si disinstalla solo con la versione di prima già al sicuro`() {
        passi()
        copiato = false
        tocca("2.")
        assertTrue(siLegge("2. Filo 0.0.4 non si è copiato"))
        assertFalse(siLegge("3."))
        copiato = true
        tocca("2.")
        assertTrue(siLegge("Dopo aver disinstallato apri i Download e tocca Filo-0.0.4.apk"))
        tocca("1.")
        assertTrue(siLegge("1. Dati salvati fra i Download: filo-dati.zip"))
        tocca("3.")
        assertEquals(true, disinstallata())
        attivita.onBackPressedDispatcher.onBackPressed()
        assertEquals(1, tornato)
    }

    @Test
    fun `chi non ha salvato i dati lo legge una volta, e può andare avanti`() {
        passi()
        salvati = null
        tocca("1.")
        assertTrue(siLegge("1. I dati non si sono salvati · Riprova"))
        tocca("2.")
        tocca("3.")
        assertNull(disinstallata())
        assertTrue(siLegge("3. Non hai salvato i dati"))
        tocca("3.")
        assertEquals(true, disinstallata())
    }

    @Test
    fun `«Torna a Filo» c'è solo dopo un aggiornamento`() {
        val cartella = File(app.noBackupFilesDir, "aggiornamenti").apply { mkdirs() }
        File(cartella, "prima-4.apk").writeText("quella di prima")
        app.getSharedPreferences("aggiornamenti", 0).edit().putString("prima", "4|0.0.4|x").commit()
        for ((installata, siPuo) in listOf(4L to false, 5L to true)) {
            attivita.setContentView(UsciteDiRiserva(attivita, { _, _ -> }, Motore(app, mio = Pacchetto(app.packageName, installata, "0.0.$installata", emptySet())) {}) { null })
            assertTrue(siLegge("Cerca una versione corretta"))
            assertEquals("installata la $installata", siPuo, siLegge("Torna a Filo 0.0.4"))
        }
        tocca("Torna a Filo")
        assertTrue(siLegge("1. Salva i dati in un file"))
    }

    /** [daRifare]: Android ha chiuso Filo mentre si accendeva l'interruttore, e la casa di riserva si ridisegna da capo. */
    private fun installaDopoIlPermesso(daRifare: Boolean) {
        val firma = "a".repeat(64)
        val nuova = File(app.noBackupFilesDir, "aggiornamenti/nuova-5.apk").apply { parentFile!!.mkdirs(); writeText("Filo di prova") }
        app.getSharedPreferences("aggiornamenti", 0).edit().putString("pronta", Scheda(5, "0.0.5", nuova.impronta(), nuova.length(), firma, 26, "").inTesto()).commit()
        fun motore() = Motore(app, "http://localhost:1", Pacchetto(app.packageName, 4, "0.0.4", setOf(firma)), leggi = { Pacchetto(app.packageName, 5, "0.0.5", setOf(firma)) }) {}
        fun consegne() = app.packageManager.packageInstaller.mySessions.map { it.sessionId }.toSet()
        val diPrima = consegne()

        val prima = Robolectric.buildActivity(ComponentActivity::class.java).setup()
        fun riga(di: ComponentActivity) = di.window.decorView.testi().first { it.text.startsWith("Filo 0.0.5 pronto · Installa") }
        prima.get().run { setContentView(UsciteDiRiserva(this, { _, _ -> }, motore()) { null }) }
        ShadowLooper.idleMainLooper()
        assertTrue("il motivo resta scritto", "non arriva dal Play Store" in riga(prima.get()).text)
        riga(prima.get()).performClick()
        assertEquals(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, shadowOf(prima.get()).nextStartedActivity.action)
        prima.pause()
        shadowOf(app.packageManager).setCanRequestPackageInstalls(true)
        if (daRifare) {
            prima.stop().destroy()
            Robolectric.buildActivity(ComponentActivity::class.java).setup().get().run { setContentView(UsciteDiRiserva(this, { _, _ -> }, motore()) { null }) }
        } else {
            prima.resume()
        }
        val fine = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
        var nuove = emptySet<Int>()
        while (nuove.isEmpty() && System.nanoTime() < fine) {
            ShadowLooper.idleMainLooper()
            // L'elenco finto non si lascia leggere mentre l'altro filo ci scrive.
            nuove = runCatching { consegne() - diPrima }.getOrDefault(emptySet())
        }
        assertEquals("tornando indietro si installa da solo", 1, nuove.size)
        shadowOf(app.packageManager).setCanRequestPackageInstalls(false)
    }

    @Test
    fun `dato il permesso l'installazione va avanti da sola, anche se Android intanto ha chiuso Filo`() = listOf(false, true).forEach(::installaDopoIlPermesso)
}
