package red.filo.app.aree.aggiornamenti

import android.content.ContentUris
import android.content.Context
import android.net.Uri
import android.provider.MediaStore
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.util.zip.ZipInputStream
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.dati.scriviCopiaDiRiserva

/** I due file che devono restare quando Filo si disinstalla, coi Download veri. L'aggiornamento dalla riga lo prova `android-aggiorna-dalla-riga.mjs`. */
@RunWith(AndroidJUnit4::class)
class FraIDownloadSulTelefonoTest {
    private val contesto: Context = InstrumentationRegistry.getInstrumentation().targetContext.applicationContext
    private val lasciati = mutableListOf<Uri>()

    private fun fraIDownload(nome: String): Uri {
        val dove = MediaStore.Downloads.EXTERNAL_CONTENT_URI
        return contesto.contentResolver.query(dove, arrayOf(MediaStore.Downloads._ID), "${MediaStore.Downloads.DISPLAY_NAME} = ?", arrayOf(nome), null)!!.use {
            assertTrue("$nome non è fra i Download", it.moveToFirst())
            ContentUris.withAppendedId(dove, it.getLong(0))
        }.also(lasciati::add)
    }

    @Test
    fun laVersioneDiPrimaEIDatiFinisconoFraIDownloadInteri() {
        val io = File(contesto.applicationInfo.sourceDir)
        val prima = Motore.Prima(1, "0.0.1-prova", io.impronta(), io)
        assertTrue(mettiFraIDownload(contesto, prima))
        val copia = contesto.contentResolver.openInputStream(fraIDownload(prima.perIDownload))!!.use { it.readBytes() }
        assertEquals(prima.sha256, copia.impronta())
        // La firma del Filo installato si legge anche dal suo file: è il confronto che decide se un aggiornamento è buono.
        assertEquals(installato(contesto), leggiPacchetto(contesto, io))

        // L'archivio di Filo si apre anche da fuori dalla sua libreria, com'è sul telefono. Che poi rientri lo prova CopiaTest.
        val dati = salvaDati(contesto, ::scriviCopiaDiRiserva)!!
        val dentro = contesto.contentResolver.openInputStream(fraIDownload(dati))!!.use { a -> ZipInputStream(a).let { z -> generateSequence { z.nextEntry }.map { it.name }.toList() } }
        assertTrue("$dentro", "filo.json" in dentro && "notifiche.jsonl" in dentro)
    }

    @After
    fun togli() = lasciati.forEach { contesto.contentResolver.delete(it, null, null) }
}
