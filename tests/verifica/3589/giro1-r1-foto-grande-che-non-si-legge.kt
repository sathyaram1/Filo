package red.filo.app.aree.qr

import android.app.Application
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import androidx.core.net.toUri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import com.google.zxing.qrcode.encoder.Encoder
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.perLaRiga
import red.filo.app.finti.ServiziFinti

/** Una foto condivisa con dentro un QR rovinato in mezzo: Filo dice che c'è e che non lo legge, a ogni grandezza di foto. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1R1 {
    private val app = ApplicationProvider.getApplicationContext<Application>().conIDomini()

    private fun rovinato(larga: Int, alta: Int): ByteArray {
        val m = Encoder.encode("https://menu.ristorante.it/tavolo/12", ErrorCorrectionLevel.L).matrix
        val passo = alta / 2 / m.width
        val lato = m.width * passo
        val x0 = (larga - lato) / 2
        val y0 = (alta - lato) / 2
        val foto = Bitmap.createBitmap(larga, alta, Bitmap.Config.ARGB_8888)
        val tela = Canvas(foto).apply { drawColor(Color.rgb(225, 222, 215)) }
        val nero = Paint().apply { color = Color.rgb(25, 25, 25) }
        for (y in 0 until m.width) for (x in 0 until m.width) if (m[x, y].toInt() == 1) {
            tela.drawRect((x0 + x * passo).toFloat(), (y0 + y * passo).toFloat(), (x0 + (x + 1) * passo).toFloat(), (y0 + (y + 1) * passo).toFloat(), nero)
        }
        // Una macchia sui dati, che lascia stare i tre angoli e il righello.
        tela.drawRect((x0 + 9 * passo).toFloat(), (y0 + 9 * passo).toFloat(), (x0 + 17 * passo).toFloat(), (y0 + 17 * passo).toFloat(), Paint().apply { color = Color.rgb(225, 222, 215) })
        return ByteArrayOutputStream().also { foto.compress(Bitmap.CompressFormat.JPEG, 92, it) }.toByteArray()
    }

    private fun riga(larga: Int, alta: Int): String? = runBlocking {
        val uri = "content://galleria/$larga".toUri()
        val foto = rovinato(larga, alta)
        shadowOf(app.contentResolver).registerInputStreamSupplier(uri) { foto.inputStream() }
        val servizi = ServiziFinti(app, listOf(Qr))
        servizi.permessi.stati[Permesso.FOTO] = StatoPermesso.NEGATO
        val sguardo = Sguardo()
        val codici = Codici(servizi, Mosse(app, sguardo))
        servizi.ambito.launch { Schermate(servizi, sguardo, codici).veglia() }
        servizi.bozza.allega(Allegato.Immagine("$uri", "image/jpeg"))
        suspend fun prima() = codici.proposte.first().perLaRiga(System.currentTimeMillis()).firstOrNull()?.testo
        withTimeoutOrNull(20_000) { while (prima() == null) delay(50) }
        prima().also { servizi.ambito.cancel() }
    }

    private val atteso = "C'è un QR ma non riesco a leggerlo · Prova con una foto più vicina"

    @Test
    fun `r1 una foto da due milioni di punti lo dice`() = assertEquals(atteso, riga(1600, 1200))

    @Test
    fun `r1 una foto da dodici milioni di punti, come quelle della fotocamera, lo dice`() = assertEquals(atteso, riga(4000, 3000))

    @Test
    fun `r1 e anche una da dodici milioni in verticale`() = assertEquals(atteso, riga(3000, 4000))
}
