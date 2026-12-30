package red.filo.app.aree.voce

import android.Manifest
import android.app.Application
import android.media.AudioFocusRequest
import android.media.AudioManager
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale

/** Ciò che sul computer è finto: il microfono, la voce che legge, il lavoro che aspetta la rete. Niente esce dal telefono. */
@RunWith(AndroidJUnit4::class)
class VoceSulTelefonoTest {
    /** Da dietro Android dà solo silenzio. */
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app = ApplicationProvider.getApplicationContext<Application>()

    @Test
    fun ilMicrofonoAscoltaFincheUnAltraAppNonVuoleIlSuono() = runBlocking {
        InstrumentationRegistry.getInstrumentation().uiAutomation.grantRuntimePermission(app.packageName, Manifest.permission.RECORD_AUDIO)
        val suono = app.getSystemService(AudioManager::class.java)
        var campioni = 0
        val preso = async { OrecchioDelTelefono(app).ascolta().onEach { if (it is Suono.Pezzo) campioni += it.campioni.size }.first { it is Suono.Preso } }
        withTimeout(20_000) { while (campioni < AL_SECONDO) kotlinx.coroutines.delay(20) }
        // Come una chiamata che arriva.
        val chiamata = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).build()
        assertEquals(AudioManager.AUDIOFOCUS_REQUEST_GRANTED, suono.requestAudioFocus(chiamata))
        try {
            withTimeout(10_000) { preso.await() }
        } finally {
            suono.abandonAudioFocusRequest(chiamata)
        }
        // Lasciato libero: si riascolta subito.
        withTimeout(20_000) { OrecchioDelTelefono(app).ascolta().first { it is Suono.Pezzo } }
        Unit
    }

    /** Il telefono di prova può non avere una voce che funziona senza rete: allora «Ascolta» non compare. */
    @Test
    fun laVoceDelTelefonoLeggeUnaFraseEDiceQuandoHaFinito() = runBlocking {
        val parlante = ParlanteDelTelefono(app)
        val voce = withTimeout(60_000) { parlante.voceDi("The first one costs less, the second one can be cancelled earlier.") }
        println("La voce trovata: $voce")
        if (voce != null) {
            var letta = false
            withTimeout(60_000) { parlante.daSolo { parlante.di("The first one costs less.", voce, 200); letta = true } }
            assertTrue(letta)
        }
    }

    @Test
    fun ilLavoroCheTrascriveQuandoTornaLaReteRestaScrittoInAndroid() {
        LavoroDellaVoce.metti(app)
        assertEquals(1, WorkManager.getInstance(app).getWorkInfosForUniqueWork(LavoroDellaVoce.NOME).get(10, TimeUnit.SECONDS).size)
    }
}
