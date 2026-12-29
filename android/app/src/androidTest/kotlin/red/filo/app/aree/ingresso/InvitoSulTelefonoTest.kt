package red.filo.app.aree.ingresso

import android.app.Application
import android.content.Intent
import androidx.core.net.toUri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.comune.servizi

/** Ciò che decide Android: che il link dell'owner apra Filo, e che l'invito ci arrivi. */
@RunWith(AndroidJUnit4::class)
class InvitoSulTelefonoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private fun tocco(link: String) = Intent(Intent.ACTION_VIEW, link.toUri()).addCategory(Intent.CATEGORY_BROWSABLE).setPackage(app.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    @Test
    fun ilLinkDellOwnerApreFiloEDiceComeEAndata() {
        for (link in listOf("https://filo.red/i/ABCD-2345", "filo://invito/ABCD2345")) {
            val chi = app.packageManager.queryIntentActivities(tocco(link), 0).map { it.activityInfo.name }
            assertEquals(link, listOf(AttivitaInvito::class.java.name), chi)
        }
        val posto = app.servizi.posto
        runBlocking {
            withTimeout(20_000) { posto.stato.first { it is StatoDelPosto.Dentro } }
            posto.notizia.value = null
            InstrumentationRegistry.getInstrumentation().targetContext.startActivity(tocco("filo://invito/ABCD2345"))
            assertEquals("chi è già dentro non consuma l'invito", EsitoInvito.GIA_DENTRO, withTimeout(20_000) { posto.notizia.filterNotNull().first().esito })
        }
        posto.notizia.value = null
    }
}
