package red.filo.app.aree.browser

import android.app.Application
import android.os.SystemClock
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.servizi

/**
 * Va in `android/app/src/androidTest/kotlin/red/filo/app/aree/browser/` e gira sul telefono finto (`gh workflow run android.yml
 * --ref <ramo>`): sul computer l'incognito non c'è, e la voce non compare. Rossa nella corsa 52600414773.
 */
@RunWith(AndroidJUnit4::class)
class Giro1R5SulTelefonoTest {
    private val telefono = InstrumentationRegistry.getInstrumentation()
    private val servizi = ApplicationProvider.getApplicationContext<Application>().servizi
    private val pagine = Browser.di(servizi).pagine

    private fun <T> sulPrimo(fai: () -> T): T {
        var esito: Result<T>? = null
        telefono.runOnMainSync { esito = runCatching(fai) }
        return esito!!.getOrThrow()
    }

    @Test
    fun r5CercatoInIncognitoNonRestaNellaBarraNeFraLeFrasiAMeta() {
        ActivityScenario.launch(AttivitaPrincipale::class.java).use {
            assertTrue(sulPrimo { pagine.incognitoSiPuo })
            val frase = "regalo per la coinquilina"
            try {
                sulPrimo {
                    servizi.bozza.scrivi(frase)
                    Browser.di(servizi).mosse.scrivendo(frase, null) {}.first { it.riga.testo == "Cerca sul web" }.riga.menu!!.voci.first { it.testo == "Cerca in incognito" }.alTocco()
                }
                SystemClock.sleep(3_000)
                assertTrue(sulPrimo { pagine.aperte.value.values.any { it.incognito } })
                assertEquals("nella barra di sempre", "", sulPrimo { servizi.bozza.contenuto.value.testo })
            } finally {
                sulPrimo { servizi.bozza.prendiTutto(); servizi.navigazione.allaBase(); pagine.chiudiLIncognito() }
            }
        }
    }
}
