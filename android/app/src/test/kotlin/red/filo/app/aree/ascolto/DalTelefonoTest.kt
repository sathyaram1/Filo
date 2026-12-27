package red.filo.app.aree.ascolto

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.media.AudioManager
import android.os.Process
import android.provider.Settings
import android.service.notification.NotificationListenerService.Ranking
import android.service.notification.NotificationListenerService.RankingMap
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationCompat.MessagingStyle
import androidx.core.app.Person
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.Configuration
import androidx.work.Worker
import androidx.work.WorkerFactory
import androidx.work.WorkerParameters
import androidx.work.testing.SynchronousExecutor
import androidx.work.testing.TestListenableWorkerBuilder
import androidx.work.testing.WorkManagerTestInitHelper
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.shadows.ShadowNotificationListenerService
import org.robolectric.shadows.ShadowTelephony
import org.robolectric.util.ReflectionHelpers
import org.robolectric.util.ReflectionHelpers.ClassParameter
import red.filo.app.FiloApp
import red.filo.app.comune.archivio.RigaBuco
import red.filo.app.comune.archivio.RigaBuco.Causa
import red.filo.app.comune.archivio.RigaNotifica.Riservata
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.servizi
import red.filo.app.finti.ServiziFinti

/** Il servizio con le notifiche come le costruisce Android, e il modo in cui si rialza da solo. Persone e testi sono inventati. */
@RunWith(AndroidJUnit4::class)
class DalTelefonoTest {
    private val app = ApplicationProvider.getApplicationContext<FiloApp>()
    private val registro = Ascolto.registro(app.servizi)
    private val servizio by lazy { Robolectric.setupService(ServizioAscolto::class.java) }
    private val ora = System.currentTimeMillis()

    @Before
    fun prepara() {
        // Il segno di vita vero non deve partire da solo: qui lo si fa battere a mano.
        val fermo = object : WorkerFactory() {
            override fun createWorker(appContext: Context, workerClassName: String, workerParameters: WorkerParameters) =
                object : Worker(appContext, workerParameters) { override fun doWork() = Result.success() }
        }
        WorkManagerTestInitHelper.initializeTestWorkManager(app, Configuration.Builder().setExecutor(SynchronousExecutor()).setWorkerFactory(fermo).build())
        app.getSystemService(AudioManager::class.java).run { ringerMode = AudioManager.RINGER_MODE_NORMAL; setStreamVolume(AudioManager.STREAM_NOTIFICATION, 5, 0) }
        println("AUDIO " + app.getSystemService(AudioManager::class.java).run { "$ringerMode ${getStreamVolume(AudioManager.STREAM_NOTIFICATION)}" } + " " + NotificationChannel("c", "M", 3).sound)
    }

    /** La libreria di Android ricorda l'ultima risposta anche fra una prova e l'altra, finché non ne legge una diversa. */
    @After
    fun togliIlPermesso() {
        permesso("")
        app.servizi.permessi.stato(Permesso.NOTIFICHE)
    }

    private fun permesso(a: String) = Settings.Secure.putString(app.contentResolver, "enabled_notification_listeners", a)
    private fun righe() = runBlocking { registro.finito(); app.servizi.archivio.notifiche().pagina(0, 100) }

    private fun arriva(notifica: Notification, pacchetto: String = "finta.chat", id: Int = 1, importanza: Int = NotificationManager.IMPORTANCE_DEFAULT) {
        val sbn = StatusBarNotification(pacchetto, pacchetto, id, null, 10_001, 1, 0, notifica, Process.myUserHandle(), ora)
        val rango = Ranking()
        mapOf("mKey" to sbn.key, "mChannel" to NotificationChannel("c", "Messaggi", importanza), "mImportance" to importanza, "mMatchesInterruptionFilter" to true)
            .forEach { (campo, valore) -> ReflectionHelpers.setField(rango, campo, valore) }
        servizio.onNotificationPosted(sbn, ReflectionHelpers.callConstructor(RankingMap::class.java, ClassParameter.from(Array<Ranking>::class.java, arrayOf(rango))))
    }

    private fun persona(nome: String, chiave: String? = null) = Person.Builder().setName(nome).setKey(chiave).build()
    private fun chat(vararg messaggi: MessagingStyle.Message, gruppo: String? = null): Notification {
        val stile = MessagingStyle(persona("Tu", "io"))
        if (gruppo != null) { stile.conversationTitle = gruppo; stile.isGroupConversation = true }
        messaggi.forEach(stile::addMessage)
        return NotificationCompat.Builder(app, "c").setSmallIcon(android.R.drawable.ic_dialog_info).setStyle(stile).build()
    }
    private fun m(dopo: Long, testo: String, da: Person?) = MessagingStyle.Message(testo, ora + dopo, da)

    @Test
    fun `di una chat si scrive chi parla e non ciò che risponde l'utente, e degli SMS della banca niente`() {
        servizio.onListenerConnected()
        val ada = m(0, "ci sono", persona("Ada Inventata"))
        val mia = m(1, "eccomi", null)
        val anchePerChiave = m(2, "a che ora?", persona("Tu", "io"))
        val ugo = m(3, "una confidenza", persona("Ugo Inventato"))
        arriva(chat(ada, mia, gruppo = "Calcetto (1 messaggio)"))
        arriva(chat(ada, mia, anchePerChiave, ugo, gruppo = "Calcetto (2 messaggi)"))
        assertEquals(listOf("Calcetto/Ada Inventata/ci sono/Messaggi/true", "Calcetto/Ugo Inventato/una confidenza/Messaggi/true"), righe().map { "${it.conversazione}/${it.mittente}/${it.testo}/${it.canale}/${it.suonata}" })
        arriva(chat(ada, mia, anchePerChiave, m(3, "Questo messaggio è stato eliminato", persona("Ugo Inventato")), gruppo = "Calcetto (2 messaggi)"))
        assertEquals("cancellato dal mittente", listOf("ci sono"), righe().map { it.testo })

        ShadowTelephony.ShadowSms.setDefaultSmsPackage("finta.sms")
        arriva(chat(m(4, "Accesso da un nuovo dispositivo", persona("CreditAgricole"))), pacchetto = "finta.sms", id = 2)
        assertEquals(Riservata.BANCA to null, righe().last().let { it.riservata to it.testo })
    }

    @Test
    fun `se ha suonato si ricava dal canale e dalla suoneria`() {
        servizio.onListenerConnected()
        fun avviso(id: Int, importanza: Int = NotificationManager.IMPORTANCE_DEFAULT): Boolean? {
            arriva(NotificationCompat.Builder(app, "c").setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("Avviso $id").build(), id = id, importanza = importanza)
            return righe().last().suonata
        }
        assertEquals(true, avviso(1))
        assertEquals("un canale senza suono", false, avviso(2, NotificationManager.IMPORTANCE_LOW))
        app.getSystemService(AudioManager::class.java).ringerMode = AudioManager.RINGER_MODE_SILENT
        assertEquals("il telefono in silenzioso", false, avviso(3))
    }

    @Test
    fun `il segno di vita chiede ad Android di riagganciarsi solo se si è staccato`() = runBlocking<Unit> {
        suspend fun battito() = ShadowNotificationListenerService.getRebindRequestCount().let { prima ->
            TestListenableWorkerBuilder<SegnoDiVita>(app).build().doWork()
            ShadowNotificationListenerService.getRebindRequestCount() - prima
        }
        assertEquals("senza permesso non c'è niente da chiedere", 0, battito())
        permesso(ComponentName(app, ServizioAscolto::class.java).flattenToString())
        assertEquals("Android ha chiuso Filo e non l'ha più richiamato", 1, battito())
        servizio.onListenerConnected()
        assertEquals("agganciato", 0, battito())
        val prima = ShadowNotificationListenerService.getRebindRequestCount()
        servizio.onListenerDisconnected()
        registro.finito()
        assertEquals("staccato", 1 to 1, ShadowNotificationListenerService.getRebindRequestCount() - prima to battito())
    }

    @Test
    fun `chiuso dal telefono o senza permesso, Filo lo dice e offre il rimedio`() = runBlocking<Unit> {
        val finti = ServiziFinti(app, listOf(Ascolto))
        val proposte = Ascolto.proposte(finti).single().proposte
        val buchi = finti.archivio.ascolto()
        finti.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO
        assertEquals(emptyList<String>(), proposte.first().map { it.testo })
        buchi.aggiungi(RigaBuco(da = ora - 7_200_000, a = ora, causa = Causa.CHIUSO))
        assertEquals(listOf(true), proposte.first().map { it.testo.startsWith("Il telefono mi ha chiuso dalle ") && it.testo.endsWith(" · Evita") })
        Ascolto.registro(finti).evita(ora - 7_200_000)
        assertEquals("già vista", emptyList<String>(), proposte.first().map { it.testo })
        buchi.aggiungi(RigaBuco(da = ora, causa = Causa.PERMESSO))
        assertEquals("il permesso c'è", emptyList<String>(), proposte.first().map { it.testo })
        finti.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.NEGATO
        assertEquals(listOf("Non vedo più le notifiche · Riattiva"), proposte.first().map { it.testo })
        finti.archivio.close()
    }
}
