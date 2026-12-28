package red.filo.app.aree.aggiornamenti

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.ListenableWorker.Result
import androidx.work.NetworkType
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.testing.TestListenableWorkerBuilder
import androidx.work.testing.WorkManagerTestInitHelper
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.FiloApp
import red.filo.app.comune.Area
import red.filo.app.comune.ferma
import red.filo.app.comune.servizi

class AppConAggiornamenti : FiloApp() {
    override val elenco = listOf<Area>(Aggiornamenti)
}

/** Se il giro di ogni giorno si perde, le versioni nuove non arrivano più e nessuno se ne accorge: la riga non compare e basta. */
@RunWith(AndroidJUnit4::class)
@Config(application = AppConAggiornamenti::class)
class GiroQuotidianoTest {
    private val app = ApplicationProvider.getApplicationContext<FiloApp>()
    private val server = MockWebServer().apply { start() }

    init {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        // Il file delle impostazioni e quello degli aggiornamenti restano fra una prova e l'altra dello stesso processo.
        app.servizi.impostazioni.scrivi(Aggiornamenti.AUTOMATICI, true)
    }

    @After
    fun chiudi() {
        app.ferma()
        Motore.unico = null
        server.close()
    }

    private fun giri() = WorkManager.getInstance(app).getWorkInfosForUniqueWork("aggiornamenti_giro").get().filter { it.state != WorkInfo.State.CANCELLED }

    private fun aspetta(cosa: String, quanti: Int) {
        val fine = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
        while (giri().size != quanti && System.nanoTime() < fine) Thread.sleep(20)
        assertEquals(cosa, quanti, giri().size)
    }

    @Test
    fun `parte all'avvio una volta al giorno sul Wi-Fi, e segue l'interruttore`() {
        Aggiornamenti.avvia(app.servizi)
        aspetta("si programma da solo", 1)
        val giro = giri().single()
        assertEquals(TimeUnit.DAYS.toMillis(1) to NetworkType.UNMETERED, giro.periodicityInfo?.repeatIntervalMillis to giro.constraints.requiredNetworkType)
        LaProposta.di(app.servizi).automatici(false)
        aspetta("spento si ferma", 0)
        LaProposta.di(app.servizi).automatici(true)
        aspetta("riacceso riparte", 1)
    }

    @Test
    fun `il giro cerca la versione nuova, e da spento non chiede niente a nessuno`() = runBlocking {
        Motore.unico = Motore(app, server.url("").toString().removeSuffix("/"), aConsumo = { false }) {}
        fun giro() = runBlocking { TestListenableWorkerBuilder<GiroQuotidiano>(app).build().doWork() }
        app.servizi.impostazioni.scrivi(Aggiornamenti.AUTOMATICI, false)
        assertEquals(Result.success() to 0, giro() to server.requestCount)
        app.servizi.impostazioni.scrivi(Aggiornamenti.AUTOMATICI, true)
        server.enqueue(MockResponse(code = 404))
        assertEquals(Result.success() to 1, giro() to server.requestCount)
        assertEquals("/filo-android.json", server.takeRequest().url.encodedPath)
    }
}
