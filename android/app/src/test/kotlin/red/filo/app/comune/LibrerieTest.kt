package red.filo.app.comune

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.CoroutineWorker
import androidx.work.ListenableWorker
import androidx.work.WorkerParameters
import androidx.work.testing.TestListenableWorkerBuilder
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.MultiFormatReader
import com.google.zxing.MultiFormatWriter
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.HybridBinarizer
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.sse.EventSource
import okhttp3.sse.EventSourceListener
import okhttp3.sse.EventSources
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

/** Le librerie messe per le aree fanno qui, senza telefono, la cosa per cui ci sono. */
@RunWith(AndroidJUnit4::class)
class LibrerieTest {
    @Test
    fun `un codice QR si legge senza servizi di Google`() {
        val scritto = MultiFormatWriter().encode("https://menu.esempio.it", BarcodeFormat.QR_CODE, 240, 240)
        val punti = IntArray(240 * 240) { if (scritto[it % 240, it / 240]) 0xFF000000.toInt() else 0xFFFFFFFF.toInt() }
        val letto = MultiFormatReader().decode(BinaryBitmap(HybridBinarizer(RGBLuminanceSource(240, 240, punti))))
        assertEquals("https://menu.esempio.it", letto.text)
    }

    @Test
    fun `una risposta arriva dalla rete un pezzo alla volta`() {
        val pezzi = LinkedBlockingQueue<String>()
        MockWebServer().use { server ->
            server.start()
            server.enqueue(MockResponse.Builder().setHeader("Content-Type", "text/event-stream").body("data: Sono\n\ndata: le dieci\n\n").build())
            EventSources.createFactory(OkHttpClient()).newEventSource(
                Request.Builder().url(server.url("/")).build(),
                object : EventSourceListener() {
                    override fun onEvent(eventSource: EventSource, id: String?, type: String?, data: String) { pezzi += data }
                    override fun onFailure(eventSource: EventSource, t: Throwable?, response: Response?) { pezzi += "errore: $t" }
                },
            )
            assertEquals(listOf("Sono", "le dieci"), List(2) { pezzi.poll(10, TimeUnit.SECONDS) })
        }
    }

    @Test
    fun `un lavoro in sottofondo trova i servizi dell'app`() = runBlocking {
        val contesto = ApplicationProvider.getApplicationContext<Context>()
        val lavoro = TestListenableWorkerBuilder<LavoroDiProva>(contesto).build()
        assertEquals(ListenableWorker.Result.success(), lavoro.doWork())
        assertEquals("fatto di notte", contesto.servizi.bozza.prendi().testo)
    }
}

class LavoroDiProva(contesto: Context, parametri: WorkerParameters) : CoroutineWorker(contesto, parametri) {
    override suspend fun doWork(): Result {
        applicationContext.servizi.bozza.scrivi("fatto di notte")
        return Result.success()
    }
}
