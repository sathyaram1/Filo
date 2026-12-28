package red.filo.app.aree.dati

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.system.Os
import java.io.File
import java.io.InputStream

/** I file dove li tiene l'utente: memoria, scheda, chiavetta, disco in rete. Ci si arriva solo da dove ha scelto lui. */
internal open class Posti(private val contesto: Context) {
    private val documenti get() = contesto.contentResolver

    /** Vuoto e riscritto da capo: chi ha scelto un file che c'era già ha detto sì a sostituirlo. */
    open fun apriPerScrivere(dove: Uri): ParcelFileDescriptor? = documenti.openFileDescriptor(dove, "wt")

    fun apri(dove: Uri): InputStream? = documenti.openInputStream(dove)

    fun nome(dove: Uri): String? = colonna(dove, OpenableColumns.DISPLAY_NAME) { getString(0) } ?: dove.lastPathSegment?.substringAfterLast('/')
    fun grandezza(dove: Uri): Long? = colonna(dove, OpenableColumns.SIZE) { getLong(0) }

    /**
     * Se lì c'è ancora qualcosa. Sul telefono si apre: l'elenco dei file può ricordarne uno già tolto. Di un disco in rete
     * basta l'elenco, aprirlo lo scaricherebbe.
     */
    fun cEAncora(dove: Uri): Boolean {
        val grande = grandezza(dove)
        if (grande == 0L) return false
        if (grande != null && !suQuestoTelefono(dove)) return true
        return runCatching { apri(dove)?.use { it.read() >= 0 } }.getOrNull() == true
    }

    private fun <T> colonna(dove: Uri, quale: String, leggi: android.database.Cursor.() -> T): T? = runCatching {
        documenti.query(dove, arrayOf(quale), null, null, null)?.use { if (it.moveToFirst() && !it.isNull(0)) it.leggi() else null }
    }.getOrNull()

    /** Quanto spazio ha il posto di [file]. Un disco in rete spesso non lo sa: allora nullo, e lo si dice. */
    open fun libero(file: ParcelFileDescriptor): Long? = runCatching { Os.fstatvfs(file.fileDescriptor).let { it.f_bavail * it.f_frsize } }.getOrNull()?.takeIf { it > 0 }

    /** Toglie un pezzo di copia. Se il posto non lo permette resta vuoto, e Filo non lo prende per una copia. */
    fun togli(dove: Uri) {
        val tolto = runCatching { DocumentsContract.deleteDocument(documenti, dove) }.getOrDefault(false)
        if (!tolto) runCatching { apriPerScrivere(dove)?.close() }
    }

    /** Senza, dopo un riavvio Filo non potrebbe più togliere il pezzo rimasto né aprire la copia. */
    fun ricorda(dove: Uri) {
        runCatching { documenti.takePersistableUriPermission(dove, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION) }
    }

    fun suQuestoTelefono(dove: Uri) = dove.authority in DEL_TELEFONO

    /** Dove si lavora: si svuota a ogni avvio. */
    val appoggio get() = File(contesto.cacheDir, "dati").apply { mkdirs() }

    /** Ciò che serve ad «Annulla» dell'ultima rimessa. */
    val giornale get() = File(contesto.noBackupFilesDir, "ultima-rimessa.db")

    private companion object {
        val DEL_TELEFONO = setOf("com.android.externalstorage.documents", "com.android.providers.downloads.documents", "com.android.providers.media.documents")
    }
}
