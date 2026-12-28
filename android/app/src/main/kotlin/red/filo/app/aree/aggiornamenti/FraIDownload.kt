package red.filo.app.aree.aggiornamenti

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.provider.MediaStore
import android.util.Log
import androidx.annotation.RequiresApi
import java.io.FileOutputStream
import java.io.IOException
import java.io.OutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

// Ciò che deve restare quando Filo si disinstalla. Lavora sui file: l'archivio e il resto dell'app possono non aprirsi.

val Motore.Prima.perIDownload get() = "Filo-$nome.apk"

/** Falso se la copia non è più quella messa via, o se il telefono non la prende. */
fun mettiFraIDownload(contesto: Context, prima: Motore.Prima): Boolean = Build.VERSION.SDK_INT >= 29 && riesce("La versione di prima") {
    if (prima.file.impronta() != prima.sha256) throw IOException("la copia è rovinata")
    scriviFraIDownload(contesto, prima.perIDownload, "application/vnd.android.package-archive") { a -> prima.file.inputStream().use { it.copyTo(a) } }
}

/** → il nome del file, nullo se non è riuscito. Cosa c'è dentro lo sa [scrivi]. */
fun salvaDati(contesto: Context, scrivi: (Context, OutputStream) -> Unit): String? {
    val nome = "filo-dati-${SimpleDateFormat("yyyy-MM-dd-HHmm", Locale.ROOT).format(Date())}.zip"
    return nome.takeIf { Build.VERSION.SDK_INT >= 29 && riesce("I dati") { scriviFraIDownload(contesto, nome, "application/zip") { scrivi(contesto, it) } } }
}

private fun riesce(cosa: String, fai: () -> Unit) = runCatching(fai).onFailure { Log.w("Filo", "$cosa non va fra i Download", it) }.isSuccess

@RequiresApi(29)
private fun scriviFraIDownload(contesto: Context, nome: String, tipo: String, scrivi: (OutputStream) -> Unit) {
    val raccolta = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
    val riga = ContentValues().apply {
        put(MediaStore.Downloads.DISPLAY_NAME, nome)
        put(MediaStore.Downloads.MIME_TYPE, tipo)
        put(MediaStore.Downloads.IS_PENDING, 1)
    }
    val file = contesto.contentResolver.insert(raccolta, riga) ?: throw IOException("nessun posto per $nome")
    try {
        contesto.contentResolver.openOutputStream(file)!!.use { a ->
            scrivi(a)
            // Fra un minuto Filo non c'è più: il file deve essere già scritto davvero.
            (a as? FileOutputStream)?.fd?.sync()
        }
        contesto.contentResolver.update(file, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
    } catch (e: Exception) {
        runCatching { contesto.contentResolver.delete(file, null, null) }
        throw e
    }
}
