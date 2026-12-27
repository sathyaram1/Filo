package red.filo.app.aree.qr

import android.app.Application
import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.MediaStore.Images.Media
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowContentResolver
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.ServiziFinti

/** Quali immagini del telefono Filo apre: solo le schermate nuove, e solo se glielo si lascia fare. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class SchermateTest {
    /** La galleria del telefono. [aperte]: quali immagini qualcuno ha guardato. */
    class Galleria : ContentProvider() {
        private val vuota = File.createTempFile("vuota", ".png")
        val aperte = CopyOnWriteArrayList<Long>()
        private val righe = CopyOnWriteArrayList<Array<Any>>()

        fun arriva(id: Long, secondiFa: Long, cartella: String = "Pictures/Screenshots") {
            righe += arrayOf(id, System.currentTimeMillis() / 1000 - secondiFa, "$id.png", cartella)
        }

        override fun query(uri: Uri, colonne: Array<String>?, dove: String?, con: Array<String>?, ordine: String?): Cursor =
            MatrixCursor(colonne).apply { righe.filter { it[1] as Long >= con!![0].toLong() }.sortedBy { it[1] as Long }.forEach(::addRow) }

        override fun openFile(uri: Uri, modo: String): ParcelFileDescriptor {
            aperte.addIfAbsent(uri.lastPathSegment!!.toLong())
            return ParcelFileDescriptor.open(vuota, ParcelFileDescriptor.MODE_READ_ONLY)
        }

        override fun onCreate() = true
        override fun getType(uri: Uri) = "image/png"
        override fun insert(uri: Uri, valori: ContentValues?): Uri? = null
        override fun delete(uri: Uri, dove: String?, con: Array<String>?) = 0
        override fun update(uri: Uri, valori: ContentValues?, dove: String?, con: Array<String>?) = 0
    }

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val galleria = Galleria(File.createTempFile("vuota", ".png")).also { ShadowContentResolver.registerProviderInternal(Media.EXTERNAL_CONTENT_URI.authority!!, it) }
    private val servizi = ServiziFinti(app, listOf(Qr)).also { it.permessi.stati[Permesso.FOTO] = StatoPermesso.DATO }
    private val pezzi = Qr.di(servizi)

    @After
    fun spegni() = servizi.ambito.cancel()

    private suspend fun tornaInCasa(aperte: List<Long>) {
        pezzi.sguardo.davanti.value = false
        delay(50)
        pezzi.sguardo.davanti.value = true
        withTimeoutOrNull(5_000) { while (galleria.aperte.lastOrNull() != aperte.last()) delay(20) }
        assertEquals(aperte, galleria.aperte.toList())
    }

    @Test
    fun `quelle fatte a lettura spenta non si aprono mai, nemmeno dopo averla riaccesa`() = runBlocking {
        servizi.ambito.launch { pezzi.schermate.veglia() }
        galleria.arriva(1, secondiFa = 60)
        galleria.arriva(2, secondiFa = 60, cartella = "DCIM/Camera")
        tornaInCasa(listOf(1))
        Qr.scrivi(servizi, Qr.SCHERMATE, false)
        galleria.arriva(3, secondiFa = 30)
        Qr.scrivi(servizi, Qr.SCHERMATE, true)
        galleria.arriva(4, secondiFa = -1)
        tornaInCasa(listOf(1, 4))
    }
}
