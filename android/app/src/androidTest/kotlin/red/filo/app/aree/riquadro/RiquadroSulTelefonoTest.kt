package red.filo.app.aree.riquadro

import android.Manifest.permission.READ_CALENDAR
import android.Manifest.permission.WRITE_CALENDAR
import android.content.ContentValues
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.provider.CalendarContract.ACCOUNT_TYPE_LOCAL
import android.provider.CalendarContract.CALLER_IS_SYNCADAPTER
import android.provider.CalendarContract.Calendars
import android.provider.CalendarContract.Events
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.test.core.app.takeScreenshot
import androidx.test.core.graphics.writeToTestStorage
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.time.ZoneId
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.aree.casa.DisegnoCasa
import red.filo.app.aree.casa.StatoDellaCasa
import red.filo.app.aree.casa.VistaDellaCasa
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

private const val PIENO = """{"nome":"Prova","righe":[[{"parte":"ora","misura":"enorme","secondi":true}],[{"parte":"data"},{"parte":"batteria"}],[{"parte":"impegno"}]]}"""
private const val DENTISTA = "Dentista <b>inventato</b>"

/** Con la batteria, il calendario e i tempi veri di Android. */
@RunWith(AndroidJUnit4::class)
class RiquadroSulTelefonoTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val servizi get() = (schermo.activity.application as FiloApp).servizi
    private val dito = InstrumentationRegistry.getInstrumentation().uiAutomation
    private val locale = Calendars.CONTENT_URI.buildUpon().appendQueryParameter(CALLER_IS_SYNCADAPTER, "true").appendQueryParameter(Calendars.ACCOUNT_NAME, "riquadro").appendQueryParameter(Calendars.ACCOUNT_TYPE, ACCOUNT_TYPE_LOCAL).build()

    @After
    fun rimetti() {
        servizi.impostazioni.azzera(Riquadro.DESCRIZIONE)
        runCatching { schermo.activity.contentResolver.delete(locale, "${Calendars.ACCOUNT_NAME} = 'riquadro'", null) }
        dito.dropShellPermissionIdentity()
    }

    @Test
    fun oraBatteriaEImpegnoSonoQuelliDelTelefono() {
        ParcelFileDescriptor.AutoCloseInputStream(dito.executeShellCommand("pm grant ${schermo.activity.packageName} $READ_CALENDAR")).use { it.readBytes() }
        dito.adoptShellPermissionIdentity(READ_CALENDAR, WRITE_CALENDAR)
        val telefono = schermo.activity.contentResolver
        val calendario = telefono.insert(locale, ContentValues().apply {
            put(Calendars.ACCOUNT_NAME, "riquadro"); put(Calendars.ACCOUNT_TYPE, ACCOUNT_TYPE_LOCAL); put(Calendars.NAME, "Prova"); put(Calendars.CALENDAR_DISPLAY_NAME, "Prova")
            put(Calendars.CALENDAR_ACCESS_LEVEL, Calendars.CAL_ACCESS_OWNER); put(Calendars.OWNER_ACCOUNT, "riquadro"); put(Calendars.VISIBLE, 1); put(Calendars.SYNC_EVENTS, 1)
        })!!.lastPathSegment
        telefono.insert(Events.CONTENT_URI, ContentValues().apply {
            put(Events.CALENDAR_ID, calendario); put(Events.TITLE, DENTISTA); put(Events.EVENT_TIMEZONE, ZoneId.systemDefault().id)
            put(Events.DTSTART, System.currentTimeMillis() + 60_000); put(Events.DTEND, System.currentTimeMillis() + 3_600_000)
        })
        servizi.impostazioni.scrivi(Riquadro.DESCRIZIONE, PIENO)
        schermo.waitUntil(20_000) { schermo.onNodeWithText(DENTISTA).isDisplayed() }
        schermo.waitUntil(10_000) { schermo.onNodeWithText("%", substring = true).isDisplayed() }
        takeScreenshot().writeToTestStorage("riquadro-in-casa")
    }

    @Test
    fun laCasaColRiquadroSiDisegnaEntroTreDecimi() {
        val app = List(4) { appFinta("App inventata $it") }
        fun diMezzo(descrizione: String): Long {
            val finti = ServiziFinti(schermo.activity.application, listOf(Riquadro), app = AppFinte(app))
            finti.impostazioni.scrivi(Riquadro.DESCRIZIONE, descrizione)
            val casa = StatoDellaCasa(finti)
            val vista = VistaDellaCasa(app)
            return List(7) {
                var disegnata = 0L
                var via = 0L
                schermo.runOnUiThread { schermo.activity.setContent {} }
                schermo.waitForIdle()
                schermo.runOnUiThread {
                    via = SystemClock.elapsedRealtime()
                    schermo.activity.setContent {
                        Box(Modifier.drawWithContent { drawContent(); if (disegnata == 0L) disegnata = SystemClock.elapsedRealtime() }) {
                            AmbienteFilo(finti.bozza, sfondo = null) { DisegnoCasa(casa, vista, sfondoScuro = true) }
                        }
                    }
                }
                schermo.waitUntil(10_000) { disegnata != 0L }
                disegnata - via
            }.sorted()[3]
        }
        val (senza, con) = diMezzo("") to diMezzo(PIENO)
        // Della corsa in GitHub si leggono solo i nomi delle schermate.
        takeScreenshot().writeToTestStorage("casa-senza-riquadro-in-$senza-ms-e-con-in-$con")
        assertTrue("senza $senza ms, con $con ms", con < 300)
    }
}
