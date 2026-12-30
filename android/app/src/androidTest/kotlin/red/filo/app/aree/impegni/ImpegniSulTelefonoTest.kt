package red.filo.app.aree.impegni

import android.Manifest.permission.READ_CALENDAR
import android.Manifest.permission.WRITE_CALENDAR
import android.app.Application
import android.app.NotificationManager
import android.content.ContentValues
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.CalendarContract.ACCOUNT_TYPE_LOCAL
import android.provider.CalendarContract.CALLER_IS_SYNCADAPTER
import android.provider.CalendarContract.Calendars
import android.provider.CalendarContract.Events
import android.service.notification.StatusBarNotification
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.servizi

/** Con la sveglia e il calendario veri di Android. Il riavvio lo prova il percorso (`scripts/lib/android-riavvio.mjs`). */
@RunWith(AndroidJUnit4::class)
class ImpegniSulTelefonoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val dito = InstrumentationRegistry.getInstrumentation().uiAutomation
    private val avvisi = app.getSystemService(NotificationManager::class.java)
    private val pezzi = Impegni.di(app.servizi)
    private var calendario: Uri? = null

    private fun shell(comando: String) = ParcelFileDescriptor.AutoCloseInputStream(dito.executeShellCommand(comando)).bufferedReader().use { it.readText() }
    private fun esegui(azione: String, vararg argomenti: Pair<String, Any>) = runBlocking { app.servizi.aree.azioni.first { it.nome == azione }.esegui(JSONObject(argomenti.toMap())) }
    private fun suonata(): StatusBarNotification? = avvisi.activeNotifications.find { it.tag?.startsWith("impegno:") == true }

    @After
    fun rimetti() {
        runBlocking { pezzi.agenda.tutti }.let { runBlocking { it.collectUnaVolta().forEach { r -> pezzi.agenda.togli(r.chiave) } } }
        calendario?.let { app.contentResolver.delete(it, null, null) }
        dito.dropShellPermissionIdentity()
    }

    private suspend fun kotlinx.coroutines.flow.Flow<List<red.filo.app.comune.archivio.RigaImpegno>>.collectUnaVolta() = kotlinx.coroutines.flow.first(this)

    @Test
    fun ilPromemoriaSuonaDaSeAllOraGiusta() {
        shell("pm grant ${app.packageName} android.permission.POST_NOTIFICATIONS")
        assertTrue("al minuto giusto", pezzi.suono.esatte())
        val ora = System.currentTimeMillis() + 5_000
        runBlocking { pezzi.agenda.metti("Prendere Leo", ora + 20 * 60_000, ora, "via Verdi 8") }
        val fine = ora + 20_000
        while (suonata() == null && System.currentTimeMillis() < fine) Thread.sleep(50)
        val ritardo = System.currentTimeMillis() - ora
        val n = suonata()?.notification ?: error("mai suonato: ${shell("dumpsys alarm").lines().filter { app.packageName in it }.take(10)}")
        assertTrue("in ritardo di $ritardo ms", ritardo in -100..5_000)
        assertTrue(n.extras.getCharSequence("android.title").toString().startsWith("Prendere Leo"))
        assertTrue("si sente", avvisi.getNotificationChannel(n.channelId).run { importance >= NotificationManager.IMPORTANCE_DEFAULT && sound != null })
    }

    @Test
    fun ilCalendarioDelTelefonoSiLegge() {
        shell("pm grant ${app.packageName} $READ_CALENDAR")
        dito.adoptShellPermissionIdentity(READ_CALENDAR, WRITE_CALENDAR)
        fun Uri.come() = buildUpon().appendQueryParameter(CALLER_IS_SYNCADAPTER, "true").appendQueryParameter(Calendars.ACCOUNT_NAME, "prova").appendQueryParameter(Calendars.ACCOUNT_TYPE, ACCOUNT_TYPE_LOCAL).build()
        val nuovo = app.contentResolver.insert(Calendars.CONTENT_URI.come(), ContentValues().apply {
            put(Calendars.ACCOUNT_NAME, "prova"); put(Calendars.ACCOUNT_TYPE, ACCOUNT_TYPE_LOCAL); put(Calendars.NAME, "Prova"); put(Calendars.CALENDAR_DISPLAY_NAME, "Prova di Filo")
            put(Calendars.CALENDAR_ACCESS_LEVEL, Calendars.CAL_ACCESS_OWNER); put(Calendars.OWNER_ACCOUNT, "prova"); put(Calendars.VISIBLE, 1); put(Calendars.SYNC_EVENTS, 1)
        })!!
        calendario = nuovo.come()
        val giorno = LocalDate.now().plusDays(3)
        fun evento(titolo: String, da: Long, a: Long, come: ContentValues.() -> Unit = {}) = app.contentResolver.insert(Events.CONTENT_URI, ContentValues().apply {
            put(Events.CALENDAR_ID, nuovo.lastPathSegment!!.toLong()); put(Events.TITLE, titolo); put(Events.DTSTART, da); put(Events.DTEND, a); put(Events.EVENT_TIMEZONE, ZoneId.systemDefault().id); come()
        })
        fun alle(ora: Int) = giorno.atTime(ora, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        evento("Dentista", alle(9), alle(10)) { put(Events.EVENT_LOCATION, "via Roma 44"); put(Events.DESCRIPTION, "nota da non dire") }
        evento("Segreto", alle(15), alle(16)) { put(Events.ACCESS_LEVEL, Events.ACCESS_PRIVATE) }
        val mezzanotte = giorno.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
        evento("Festa", mezzanotte, mezzanotte + UN_GIORNO) { put(Events.ALL_DAY, 1); put(Events.EVENT_TIMEZONE, "UTC") }

        val letto = (esegui("leggi_calendario", "dal" to "$giorno") as EsitoAzione.Fatta).frase
        assertTrue(letto, "Prova di Filo" in letto.lines().first())
        val riga = letto.lines()[1].substringAfter(": ").split("; ").toSet()
        assertEquals(setOf("tutto il giorno Festa", "9:00-10:00 Dentista (via Roma 44)", "15:00-16:00 occupato"), riga)
    }
}
