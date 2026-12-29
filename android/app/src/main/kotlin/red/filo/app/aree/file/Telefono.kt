package red.filo.app.aree.file

import android.content.ContentResolver
import android.content.Context
import android.database.Cursor
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.provider.MediaStore.Files.FileColumns
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import red.filo.app.comune.normalizza

/** L'elenco dei file che Android tiene già da sé: lì c'è tutto ciò che Filo può vedere, senza girare le cartelle. */
internal class Telefono(private val contesto: Context, private val adesso: () -> Long) {
    private val archivi: ContentResolver get() = contesto.contentResolver
    private val etichette = HashMap<String, String?>()

    private class Cartella(val da: String?, val parole: String)

    /** Tutti quelli che si vedono adesso. [prima]: quelli già noti, che non si rifanno. Nullo se Android non risponde. */
    fun elenco(prima: Map<Long, FileNoto>): List<FileNoto>? = runCatching {
        archivi.query(TUTTI, colonne(), null, null, null)?.use { leggi(it, prima) }
    }.getOrNull()

    /** Le sole foto scelte l'ultima volta, quando Filo ne vede altre per un'altra strada. */
    fun ultimaScelta(): Set<Long>? {
        if (Build.VERSION.SDK_INT < 34) return null
        val solo = Bundle().apply { putBoolean("android:query-arg-latest-selection-only", true) }
        return runCatching { archivi.query(TUTTI, arrayOf(FileColumns._ID), solo, null)?.use { c -> buildSet { while (c.moveToNext()) add(c.getLong(0)) } } }.getOrNull()
    }

    fun ceAncora(file: FileNoto): Boolean =
        runCatching { archivi.query(file.indirizzo, arrayOf(FileColumns._ID), null, null, null)?.use { it.count > 0 } }.getOrNull() == true

    private fun colonne() = buildList {
        addAll(listOf(FileColumns._ID, FileColumns.DISPLAY_NAME, FileColumns.MIME_TYPE, FileColumns.SIZE, FileColumns.DATE_ADDED, FileColumns.DATE_MODIFIED, SCATTO))
        if (Build.VERSION.SDK_INT >= 29) addAll(listOf(FileColumns.RELATIVE_PATH, FileColumns.VOLUME_NAME, FileColumns.OWNER_PACKAGE_NAME)) else add(PERCORSO)
    }.toTypedArray()

    private fun leggi(c: Cursor, prima: Map<Long, FileNoto>): List<FileNoto> {
        val dove = c.columnNames.withIndex().associate { (i, nome) -> nome to i }
        fun testo(nome: String) = dove[nome]?.let(c::getString)
        fun numero(nome: String) = dove[nome]?.let(c::getLong) ?: 0L
        val giorni = HashMap<Long, LocalDate>()
        val cartelle = HashMap<String, Cartella>()
        val zona = ZoneId.systemDefault()
        val domani = adesso() + UN_GIORNO
        fun buona(quando: Long) = quando.takeIf { it in PRIMA_DATA..domani }
        val tutti = ArrayList<FileNoto>(c.count)
        while (c.moveToNext()) {
            val nome = testo(FileColumns.DISPLAY_NAME) ?: testo(PERCORSO)?.substringAfterLast('/') ?: continue
            val tipo = testo(FileColumns.MIME_TYPE)
            // Una cartella sta nello stesso elenco, senza tipo; un nome che comincia col punto è di un'app, non dell'utente.
            if (nome.startsWith('.') || (tipo == null && '.' !in nome) || numero(FileColumns.SIZE) <= 0) continue
            val cartella = testo(FileColumns.RELATIVE_PATH) ?: testo(PERCORSO)?.let(::daPercorso).orEmpty()
            if ("/." in "/$cartella" || (cartella.startsWith("Android/") && !cartella.startsWith("Android/media/"))) continue
            val id = numero(FileColumns._ID)
            val aggiunto = numero(FileColumns.DATE_ADDED)
            val modificato = numero(FileColumns.DATE_MODIFIED)
            val quando = (if (tipo != null && (tipo.startsWith("image/") || tipo.startsWith("video/"))) buona(numero(SCATTO)) else null) ?: buona(aggiunto * 1000) ?: buona(modificato * 1000) ?: 0
            val padrone = testo(FileColumns.OWNER_PACKAGE_NAME)
            val posto = cartelle.getOrPut("$cartella|$padrone") { cartella(cartella, padrone) }
            val nuovo = FileNoto(
                id, aggiunto, modificato, numero(FileColumns.SIZE), nome, prima[id]?.cartella?.takeIf { it == cartella } ?: cartella, testo(FileColumns.VOLUME_NAME) ?: PRINCIPALE, tipo ?: "application/octet-stream",
                quando, if (quando == 0L) null else giorni.getOrPut(Math.floorDiv(quando, QUARTO_D_ORA)) { Instant.ofEpochMilli(quando).atZone(zona).toLocalDate() }, posto.da, posto.parole,
            )
            tutti += prima[id]?.takeIf { it.eLoStessoDi(nuovo) && it.da == nuovo.da } ?: nuovo
        }
        tutti.sortByDescending { it.quando }
        return tutti
    }

    private fun daPercorso(percorso: String) = percorso.substringBeforeLast('/').replace(Regex("^/storage/(emulated/\\d+|[^/]+)/?"), "") + "/"

    private fun cartella(cartella: String, padrone: String?): Cartella {
        val da = provenienza(cartella, padrone)
        return Cartella(da, " " + normalizza("$cartella ${da.orEmpty()}"))
    }

    private fun provenienza(cartella: String, padrone: String?): String? {
        if (cartella.startsWith("Android/media/")) cartella.split('/').getOrNull(2)?.let(::etichetta)?.let { return it }
        Provenienza.diUnaCartella(cartella)?.let { return it }
        val pezzi = cartella.split('/').filter { it.isNotEmpty() }
        if (pezzi.any { it.startsWith("Screenshot", ignoreCase = true) }) return Provenienza.SCREENSHOT
        if (pezzi.firstOrNull() == "DCIM") return Provenienza.FOTOCAMERA
        // Di un file scaricato chi l'ha salvato è il browser, che non dice niente di più.
        val app = padrone?.takeIf { it !in SCARICANO && it != contesto.packageName }?.let(::etichetta)
        return app ?: if (pezzi.firstOrNull().equals("Download", ignoreCase = true)) Provenienza.SCARICATI else pezzi.lastOrNull()
    }

    private fun etichetta(pacchetto: String): String? = etichette.getOrPut(pacchetto) {
        runCatching { contesto.packageManager.run { getApplicationLabel(getApplicationInfo(pacchetto, 0)).toString() } }.getOrNull() ?: Provenienza.diUnaCartella(pacchetto)
    }

    companion object {
        val TUTTI: Uri = MediaStore.Files.getContentUri("external")
        const val PRINCIPALE = "external_primary"

        // Ci sono anche prima dell'API 29, ma le costanti no.
        const val SCATTO = "datetaken"
        private const val PERCORSO = "_data"
        private const val UN_GIORNO = 86_400_000L
        private const val QUARTO_D_ORA = 900_000L

        /** Il 2 gennaio 1990: prima è un orologio mai messo a posto. */
        private const val PRIMA_DATA = 631_238_400_000L
        private val SCARICANO = setOf(
            "com.android.providers.downloads", "com.android.providers.media", "com.google.android.providers.media.module", "com.android.chrome", "org.mozilla.firefox", "com.sec.android.app.sbrowser",
            "com.microsoft.emmx", "com.brave.browser", "com.opera.browser", "com.android.shell", "com.android.documentsui", "com.google.android.documentsui",
        )
    }
}
