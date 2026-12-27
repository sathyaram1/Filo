package red.filo.app.aree.file

import android.app.PendingIntent
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.pm.ProviderInfo
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import android.provider.MediaStore.Files.FileColumns
import java.io.ByteArrayOutputStream
import java.io.File as FileDelDisco
import java.time.LocalDate
import java.time.ZoneId
import org.robolectric.shadows.ShadowContentResolver

/** L'elenco dei file di Android, dato a Robolectric. Nomi e contenuti inventati. */
class FileDiProva(private val contesto: Context) : ContentProvider() {
    class Suo(val id: Long, var nome: String, val cartella: String, val tipo: String?, val quando: Long, val byte: ByteArray, val padrone: String?) {
        val daVedere get() = tipo?.startsWith("image/") == true || tipo?.startsWith("video/") == true
    }

    val file = java.util.concurrent.CopyOnWriteArrayList<Suo>()

    /** Cosa lascia vedere: lo decidono i permessi di quel momento. */
    @Volatile
    var siVede: (Suo) -> Boolean = { true }

    /** Android vuole il sì dell'utente prima di toccare un file di un'altra app. */
    @Volatile
    var vuoleUnSi = false

    /** La domanda che Android farebbe. */
    var domanda: PendingIntent? = null
    override fun call(metodo: String, argomento: String?, dati: Bundle?): Bundle = Bundle().apply { putParcelable("result", domanda) }

    /** Quali documenti sono stati aperti, in ordine. */
    val aperti = java.util.concurrent.CopyOnWriteArrayList<String>()
    private var ultimo = 0L

    init {
        attachInfo(contesto, ProviderInfo().apply { authority = MediaStore.AUTHORITY })
        ShadowContentResolver.registerProviderInternal(MediaStore.AUTHORITY, this)
    }

    fun metti(nome: String, giorno: LocalDate = LocalDate.now(), cartella: String = "Download/", byte: ByteArray = byteArrayOf(1), padrone: String? = null, ora: Int = 0, tipo: String? = TIPI[estensione(nome)]): Suo {
        val quando = giorno.atTime(ora, 1).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        return Suo(++ultimo, nome, cartella, tipo, quando, byte, padrone).also { file += it }
    }

    /** Android avvisa chi ascolta che l'elenco è cambiato. */
    fun avvisa() = contesto.contentResolver.notifyChange(Telefono.TUTTI, null)

    override fun query(uri: Uri, colonne: Array<String>?, scelta: String?, argomenti: Array<String>?, ordine: String?): Cursor {
        val uno = uri.lastPathSegment?.toLongOrNull()
        val righe = MatrixCursor(colonne!!)
        for (f in file) if ((uno == null || f.id == uno) && siVede(f)) {
            righe.addRow(
                colonne.map {
                    when (it) {
                        FileColumns._ID -> f.id
                        FileColumns.DISPLAY_NAME -> f.nome
                        FileColumns.MIME_TYPE -> f.tipo
                        FileColumns.SIZE -> f.byte.size.toLong()
                        FileColumns.DATE_ADDED, FileColumns.DATE_MODIFIED -> f.quando / 1000
                        Telefono.SCATTO -> if (f.daVedere) f.quando else null
                        FileColumns.RELATIVE_PATH -> f.cartella
                        FileColumns.VOLUME_NAME -> Telefono.PRINCIPALE
                        FileColumns.OWNER_PACKAGE_NAME -> f.padrone
                        else -> error("Colonna inattesa: $it")
                    }
                },
            )
        }
        return righe
    }

    override fun update(uri: Uri, values: ContentValues?, scelta: String?, argomenti: Array<String>?): Int {
        val suo = file.find { it.id == uri.lastPathSegment!!.toLong() } ?: return 0
        if (vuoleUnSi) throw SecurityException("chiedi all'utente")
        val nome = values!!.getAsString(FileColumns.DISPLAY_NAME)
        check(file.none { it !== suo && it.cartella == suo.cartella && it.nome.equals(nome, ignoreCase = true) }) { "Failed to build unique file" }
        suo.nome = nome
        return 1
    }

    override fun openFile(uri: Uri, modo: String): ParcelFileDescriptor {
        val suo = file.find { it.id == uri.lastPathSegment!!.toLong() } ?: throw java.io.FileNotFoundException()
        aperti += suo.nome
        val copia = FileDelDisco.createTempFile("filo", null, contesto.cacheDir).apply { writeBytes(suo.byte) }
        return ParcelFileDescriptor.open(copia, ParcelFileDescriptor.MODE_READ_ONLY)
    }

    override fun onCreate() = true
    override fun getType(uri: Uri): String? = file.find { it.id == uri.lastPathSegment?.toLongOrNull() }?.tipo
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, scelta: String?, argomenti: Array<String>?) = 0

    companion object {
        val TIPI = mapOf("pdf" to "application/pdf", "jpg" to "image/jpeg", "png" to "image/png", "mp4" to "video/mp4", "txt" to "text/plain", "docx" to "application/vnd.openxmlformats-officedocument.wordprocessingml.document")

        /** Una pagina scritta come la scrive un vecchio programma, o [conMappa]: numeri al posto delle lettere, e una tabella che li traduce. */
        fun pdf(testo: String, conMappa: Boolean = false, altroInFondo: String = "", inLettere: Boolean = false): ByteArray {
            val fuori = ByteArrayOutputStream()
            val dove = ArrayList<Int>()
            fun scrivi(cosa: String) = fuori.write(cosa.toByteArray(Charsets.ISO_8859_1))
            fun oggetto(cosa: String) { dove += fuori.size(); scrivi("${dove.size} 0 obj\n$cosa\nendobj\n") }
            fun flusso(cosa: String) = oggetto("<</Length ${cosa.length}>>\nstream\n$cosa\nendstream")
            val lettere = testo.toSet().sorted()
            fun codice(c: Char) = "%04X".format(lettere.indexOf(c) + 3)
            val righe = testo.lines()
            val scritto = righe.joinToString(" ") { r -> (if (conMappa) "<${r.map(::codice).joinToString("")}>" else "(${r.replace("(", "\\(").replace(")", "\\)")})") + " Tj T*" }
            scrivi("%PDF-1.4\n")
            oggetto("<</Type/Catalog/Pages 2 0 R>>")
            oggetto("<</Type/Pages/Count 1/Kids[3 0 R]/MediaBox[0 0 595 842]>>")
            oggetto("<</Type/Page/Parent 2 0 R/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>")
            val pagina = "BT /F1 12 Tf 14 TL 40 780 Td $scritto ET"
            if (inLettere) ascii85(pagina.toByteArray(Charsets.ISO_8859_1)).let { oggetto("<</Filter[/ASCII85Decode]/Length ${it.length}>>\nstream\n$it\nendstream") } else flusso(pagina)
            if (conMappa) {
                oggetto("<</Type/Font/Subtype/Type0/BaseFont/ABCDEF+Prova/Encoding/Identity-H/DescendantFonts[7 0 R]/ToUnicode 6 0 R>>")
                flusso("1 begincodespacerange\n<0000><FFFF>\nendcodespacerange\n${lettere.size} beginbfchar\n${lettere.joinToString("\n") { "<${codice(it)}><${"%04X".format(it.code)}>" }}\nendbfchar")
                oggetto("<</Type/Font/Subtype/CIDFontType2/BaseFont/ABCDEF+Prova/DW 500>>")
            } else {
                oggetto("<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>")
            }
            val indice = fuori.size()
            scrivi("xref\n0 ${dove.size + 1}\n0000000000 65535 f \n${dove.joinToString("") { "%010d 00000 n \n".format(it) }}trailer\n<</Size ${dove.size + 1}/Root 1 0 R$altroInFondo>>\nstartxref\n$indice\n%%EOF\n")
            return fuori.toByteArray()
        }

        private fun ascii85(byte: ByteArray) = byte.toList().chunked(4).joinToString("", postfix = "~>") { quattro ->
            var valore = (quattro + List(4 - quattro.size) { 0.toByte() }).fold(0L) { v, b -> (v shl 8) or (b.toLong() and 0xFF) }
            CharArray(5).also { for (i in 4 downTo 0) { it[i] = '!' + (valore % 85).toInt(); valore /= 85 } }.concatToString().take(quattro.size + 1)
        }
    }
}
