package red.filo.app.aree.dati

import android.Manifest
import android.app.Application
import android.content.ContextWrapper
import android.content.pm.PackageManager
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.ServiziVeri

/** Va in `android/app/src/test/kotlin/red/filo/app/aree/dati/`. */
@RunWith(AndroidJUnit4::class)
@Config(application = AppConDati::class)
class Giro4R1 {
    private val app = ApplicationProvider.getApplicationContext<Application>()

    @After
    fun dimentica() { Cancellazione.esito = null }

    /** I permessi che «Cancella tutto» chiede ad Android di togliere, a chi ha dato [dati]. */
    private fun restituiti(vararg dati: String): Set<String> {
        val restituiti = mutableSetOf<String>()
        val contesto = object : ContextWrapper(app) {
            override fun checkSelfPermission(permesso: String) = if (permesso in dati) PackageManager.PERMISSION_GRANTED else PackageManager.PERMISSION_DENIED
            override fun revokeSelfPermissionsOnKill(permessi: Collection<String>) { restituiti += permessi }
        }
        Cancellazione.riparti = {}
        Cancellazione.conferma(ServiziVeri(app, listOf(Dati)), null)
        Cancellazione.completa(contesto)
        return restituiti
    }

    @Test
    fun `r1 chi ha dato tutte le foto le riprende tutte con Cancella tutto`() =
        assertEquals(setOf(TUTTE, ALCUNE), restituiti(TUTTE, ALCUNE))

    @Test
    fun `r1 chi ha dato solo alcune foto le riprende con Cancella tutto`() = assertEquals(setOf(ALCUNE), restituiti(ALCUNE))

    private companion object {
        const val TUTTE = Manifest.permission.READ_MEDIA_IMAGES
        const val ALCUNE = Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED
    }
}
