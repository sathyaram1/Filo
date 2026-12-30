package red.filo.app.aree.browser

import android.net.Uri
import android.os.Looper
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import androidx.activity.ComponentActivity
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.Duration
import kotlinx.coroutines.delay
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.aree.chiedi.Banco
import red.filo.app.aree.chiedi.conBanco
import red.filo.app.comune.PermessiAndroid

private class Vuole(private val che: String) : PermissionRequest() {
    override fun getOrigin(): Uri = Uri.parse("https://incontri.it/")
    override fun getResources() = arrayOf(che)
    override fun grant(cosa: Array<String>) = Unit
    override fun deny() = Unit
}

@RunWith(AndroidJUnit4::class)
@Config(shadows = [VistaCheVa::class])
class VerificaGiro7 {
    @Test
    fun `r1 su ospedali e ASL Filo chiede prima di mandare la pagina`() {
        val senza = listOf(
            "https://www.humanitas.it/referto", "https://www.auslromagna.it/esami", "https://www.asl.milano.it/", "https://www.ospedaleniguarda.it/", "https://salute.regione.emilia-romagna.it/fse",
            "https://ospedale.example/MyChart/", "https://www.policlinico.mi.it/",
        ).filterNot { chiedePrima(Livello.ANTICIPO, delicata(it), password = false, incognito = false) }
        assertEquals("partono senza chiedere", emptyList<String>(), senza)
    }

    private suspend fun passa() = repeat(40) { shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50)); delay(10) }

    /** Ciò che Filo dichiara quando un sito chiede qualcosa e gli si dice di sì. Nullo: niente. */
    private fun dichiarato(chiede: (Attorno) -> Unit): String? {
        var detto: String? = null
        conBanco {
            spegni()
            inPiu = listOf(Browser)
            accendi()
            val finestra = Robolectric.buildActivity(ComponentActivity::class.java)
            val permessi = servizi.permessi as PermessiAndroid
            permessi.collega(finestra.get())
            finestra.setup()
            // Una pagina davanti senza vista: conta solo per chi chiede.
            val pagina = Pagina(Browser.di(servizi).pagine, 7, "https://incontri.it/", null)
            Pagina::class.java.getDeclaredField("davanti").apply { isAccessible = true }.setBoolean(pagina, true)
            chiede(Attorno(pagina))
            aspetta("la domanda del sito") { pagina.avvisi.value.any { a -> a.risposte.any { it.testo == "Solo questa volta" } } }
            pagina.avvisi.value.flatMap { it.risposte }.first { it.testo == "Solo questa volta" }.alTocco()
            passa()
            detto = permessi.daDire.value?.dichiarazione?.testo
            permessi.daDire.value?.rispondi?.invoke(false)
            passa()
        }
        return detto
    }

    @Test
    fun `r2 per un sito la fotocamera non si dichiara come un lettore di codici`() {
        val testo = dichiarato { it.onPermissionRequest(Vuole(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) }
        assertTrue("$testo", testo != null && "sito" in testo)
    }

    @Test
    fun `r2 per un sito il microfono non si dichiara come la dettatura`() {
        val testo = dichiarato { it.onPermissionRequest(Vuole(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) }
        assertTrue("$testo", testo != null && "sito" in testo)
    }

    @Test
    fun `r2 la posizione si dichiara prima che la chieda Android`() =
        assertNotNull(dichiarato { it.onGeolocationPermissionsShowPrompt("https://incontri.it/", GeolocationPermissions.Callback { _, _, _ -> }) })
}
