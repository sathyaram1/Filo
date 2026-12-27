package red.filo.app.aree.chiedi

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.pdf.PdfRenderer
import android.os.Build
import android.os.ParcelFileDescriptor
import android.util.Base64
import androidx.core.graphics.applyCanvas
import androidx.core.graphics.createBitmap
import androidx.core.net.toUri
import java.io.File
import java.io.InputStream
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.max
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.nomeBreve
import red.filo.app.comune.contratti.scritto
import red.filo.app.comune.contratti.senzaChiavi

/** Una domanda che non può partire così com'è. [frase] la legge l'utente. */
internal class NonSiManda(val frase: String) : Exception(frase)

/**
 * Ciò che si mette accanto a una domanda. Un indirizzo dato da un'altra app vale finché quella app lo lascia: il contenuto si
 * copia subito, e da lì si rilegge quando la domanda parte.
 */
internal class Allegati(private val contesto: Context) {
    private val cartella = File(contesto.filesDir, "allegati")
    private val pesati = ConcurrentHashMap<Allegato, Long>()

    /** Lancia [NonSiManda] per ciò che è troppo grande, che Filo non sa leggere o che non si apre. */
    suspend fun copia(allegato: Allegato): Allegato = withContext(Dispatchers.IO) {
        if (delleCoseDiFilo(allegato)) throw NonSiManda("Non riesco ad aprire «${allegato.nomeBreve}»")
        when (allegato) {
            is Allegato.Testo, is Allegato.Link -> allegato
            is Allegato.Immagine -> immagine(allegato, allegato.indirizzo)
            is Allegato.File -> when {
                nostro(allegato.indirizzo) -> allegato
                allegato.tipo.startsWith("image/") -> immagine(allegato, allegato.indirizzo)
                allegato.tipo == PDF || allegato.testuale -> {
                    val tetto = if (allegato.tipo == PDF) PDF_MASSIMO else TESTO_MASSIMO * 4L
                    val copia = nuovo()
                    val scritti = apri(allegato) { da -> copia.outputStream().use { da.copiaFinoA(it, tetto) } }
                    if (scritti > tetto) {
                        copia.delete()
                        // Il limite di un testo è quello di tutta la domanda, in caratteri: un numero diverso farebbe accorciare per niente.
                        throw NonSiManda(
                            if (allegato.tipo == PDF) "«${allegato.nome}» è troppo grande per una domanda sola: ${allegato.dimensione?.let { "è ${mega(it)}, " }.orEmpty()}al massimo ${mega(tetto)}"
                            else "«${allegato.nome}» è troppo lungo per una domanda sola: al massimo ${migliaia(TESTO_MASSIMO)} caratteri",
                        )
                    }
                    allegato.copy(indirizzo = copia.toUri().toString(), dimensione = scritti).also { if (it.tipo == PDF) pagine(it) }
                }
                else -> throw NonSiManda("Non so leggere «${allegato.nome}»: capisco testi, foto e PDF")
            }
        }
    }

    /** Un'altra app può condividere l'indirizzo di un file privato di Filo: aprirlo lo farebbe uscire dal telefono. */
    private fun delleCoseDiFilo(allegato: Allegato): Boolean {
        val indirizzo = allegato.dove ?: return false
        if (nostro(indirizzo) || indirizzo.toUri().scheme == "content") return false
        val file = File(indirizzo.toUri().path ?: return true).canonicalFile
        return file.startsWith(contesto.dataDir.canonicalFile)
    }

    private fun immagine(allegato: Allegato, indirizzo: String): Allegato {
        if (nostro(indirizzo)) return allegato
        val ridotta = runCatching { riduci(indirizzo) }.getOrNull() ?: throw NonSiManda("Non riesco ad aprire «${allegato.nomeBreve}»")
        val copia = nuovo()
        copia.outputStream().use { suUnFondo(ridotta).compress(Bitmap.CompressFormat.JPEG, 85, it) }
        return Allegato.Immagine(copia.toUri().toString(), "image/jpeg")
    }

    /** Oltre questa misura Anthropic la rimpicciolisce da sé: mandarla intera sarebbe solo attesa. */
    private fun riduci(indirizzo: String): Bitmap? {
        if (Build.VERSION.SDK_INT >= 28) {
            // Questo raddrizza anche le foto fatte col telefono girato.
            return ImageDecoder.decodeBitmap(ImageDecoder.createSource(contesto.contentResolver, indirizzo.toUri())) { decoder, info, _ ->
                val scala = LATO.toDouble() / max(info.size.width, info.size.height)
                if (scala < 1) decoder.setTargetSize(max(1, (info.size.width * scala).toInt()), max(1, (info.size.height * scala).toInt()))
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            }
        }
        fun leggi(opzioni: BitmapFactory.Options) = contesto.contentResolver.openInputStream(indirizzo.toUri())?.use { BitmapFactory.decodeStream(it, null, opzioni) }
        val misure = BitmapFactory.Options().apply { inJustDecodeBounds = true }.also(::leggi)
        var passo = 1
        while (max(misure.outWidth, misure.outHeight) / (passo * 2) >= LATO) passo *= 2
        return leggi(BitmapFactory.Options().apply { inSampleSize = passo })
    }

    /**
     * I blocchi della domanda, ognuno chiuso fra due righe col [codice]: ciò che sta in mezzo l'hanno scritto altri. Un file esce
     * dal telefono solo da una copia fatta da [copia], che lo ha controllato: vale anche per una domanda di prima, già rifiutata.
     */
    suspend fun blocchi(allegato: Allegato, codice: String): List<JSONObject> = withContext(Dispatchers.IO) {
        if (allegato.dove?.let(::nostro) == false) throw NonSiManda("Non riesco ad aprire «${allegato.nomeBreve}»")
        when (allegato) {
            is Allegato.Testo -> listOf(testo(inBusta(allegato.testo, codice)))
            is Allegato.Link -> listOf(testo(inBusta("Link: ${allegato.indirizzo}${allegato.titolo?.let { "\nTitolo: $it" }.orEmpty()}", codice)))
            is Allegato.Immagine -> chiusi("Immagine", codice, dati("image", allegato, "image/jpeg"))
            is Allegato.File ->
                if (allegato.tipo == PDF) chiusi(allegato.nome, codice, dati("document", allegato, PDF))
                else listOf(testo(inBusta("${allegato.nome}\n${apri(allegato) { it.readBytes().decodeToString() }}", codice)))
        }
    }

    private fun chiusi(nome: String, codice: String, blocco: JSONObject) = listOf(testo("⟦INIZIO $codice⟧ ${senzaChiavi(nome)}"), blocco, testo("⟦FINE $codice⟧"))

    private fun dati(tipo: String, allegato: Allegato, mime: String): JSONObject {
        val dentro = Base64.encodeToString(apri(allegato) { it.readBytes() }, Base64.NO_WRAP)
        return JSONObject().put("type", tipo).put("source", JSONObject().put("type", "base64").put("media_type", mime).put("data", dentro))
    }

    /** I token che può costare leggerlo. Niente se non si apre. */
    suspend fun peso(allegato: Allegato): Long? = pesati[allegato] ?: withContext(Dispatchers.IO) {
        runCatching {
            when (allegato) {
                is Allegato.Testo, is Allegato.Link -> tokenDi(allegato.scritto)
                is Allegato.Immagine -> UN_IMMAGINE
                is Allegato.File -> when {
                    allegato.tipo == PDF -> pagine(allegato) * UNA_PAGINA
                    allegato.tipo.startsWith("image/") -> UN_IMMAGINE
                    else -> tokenDi(allegato.dimensione ?: misura(allegato))
                }
            }
        }.getOrNull()
    }?.also { pesati[allegato] = it }

    /** Quanti caratteri porta alla domanda: per un file si contano le lettere, che in cirillico o in cinese non sono i suoi byte. */
    suspend fun caratteri(allegato: Allegato): Int = when {
        allegato is Allegato.Testo -> allegato.testo.length
        allegato is Allegato.File && allegato.testuale -> withContext(Dispatchers.IO) { apri(allegato) { it.readBytes().decodeToString().length } }
        else -> 0
    }

    /** Una copia che serviva per una volta sola. */
    fun butta(copia: Allegato) {
        pesati.remove(copia)
        copia.dove?.takeIf(::nostro)?.let { File(it.toUri().path!!).delete() }
    }

    private fun misura(allegato: Allegato.File): Long = apri(allegato) { da -> da.copiaFinoA(null, PDF_MASSIMO) }

    private fun pagine(pdf: Allegato.File): Int {
        val quante = runCatching {
            val file = contesto.contentResolver.openFileDescriptor(pdf.indirizzo.toUri(), "r") ?: error("non si apre")
            file.use { f: ParcelFileDescriptor -> PdfRenderer(f).use { it.pageCount } }
        }.getOrElse { throw NonSiManda("Non riesco ad aprire «${pdf.nome}»: se ha una password, toglila prima") }
        if (quante > PAGINE_MASSIME) throw NonSiManda("«${pdf.nome}» è troppo lungo per una domanda sola: $quante pagine, al massimo $PAGINE_MASSIME")
        return quante
    }

    private fun <T> apri(allegato: Allegato, usa: (InputStream) -> T): T {
        val indirizzo = allegato.dove ?: error("Non è un file")
        val flusso = runCatching { contesto.contentResolver.openInputStream(indirizzo.toUri()) }.getOrNull()
        return flusso?.use(usa) ?: throw NonSiManda("Non riesco più ad aprire «${allegato.nomeBreve}»")
    }

    /** Le copie che nessun messaggio nomina più. Le più nuove restano: possono essere di una domanda che si sta scrivendo. */
    suspend fun pulisci(primaDi: Long, citati: suspend () -> Set<String>) {
        val vecchi = cartella.listFiles().orEmpty().filter { it.lastModified() < primaDi }
        if (vecchi.isEmpty()) return
        val tenuti = citati()
        vecchi.filter { it.toUri().toString() !in tenuti }.forEach { it.delete() }
    }

    private fun nuovo() = File(cartella.apply { mkdirs() }, UUID.randomUUID().toString())
    private fun nostro(indirizzo: String) = indirizzo.toUri().let { it.scheme == "file" && File(it.path.orEmpty()).canonicalFile.parentFile == cartella.canonicalFile }
    private val Allegato.File.testuale get() = tipo.startsWith("text/") || tipo in TESTI

    companion object {
        private const val PDF = "application/pdf"
        private val TESTI = setOf("application/json", "application/xml", "application/x-subrip")
        private const val LATO = 1568
        private const val PDF_MASSIMO = 10L * 1024 * 1024
        const val PAGINE_MASSIME = 100

        /** I caratteri di una domanda sola, allegati compresi: circa 120.000 token. */
        const val TESTO_MASSIMO = 300_000

        /** Un'immagine larga [LATO], per eccesso. */
        private const val UN_IMMAGINE = 3_200L
        private const val UNA_PAGINA = 4_500L

        /** Quanti byte sono passati: uno più di [tetto], se ce n'erano altri. */
        private fun InputStream.copiaFinoA(a: java.io.OutputStream?, tetto: Long): Long {
            val pezzo = ByteArray(64 * 1024)
            var passati = 0L
            while (passati <= tetto) {
                val letti = read(pezzo)
                if (letti < 0) return passati
                passati += letti
                a?.write(pezzo, 0, letti)
            }
            return passati
        }

        private fun mega(byte: Long) = String.format(Locale.ITALY, "%.1f MB", byte / 1024.0 / 1024.0).replace(",0 MB", " MB")
    }
}

/**
 * Un JPEG non ha il trasparente e ci mette il nero: una firma nera sparirebbe. Il fondo è bianco, o nero se ciò che si vede è
 * chiaro, così si legge anche una scritta bianca.
 */
internal fun suUnFondo(immagine: Bitmap): Bitmap {
    if (!immagine.hasAlpha()) return immagine
    val riga = IntArray(immagine.width)
    var luce = 0L
    var visto = 0L
    for (y in 0 until immagine.height) {
        immagine.getPixels(riga, 0, riga.size, 0, y, riga.size, 1)
        for (punto in riga) {
            val pieno = Color.alpha(punto)
            luce += pieno * (Color.red(punto) * 2L + Color.green(punto) * 7 + Color.blue(punto)) / 10
            visto += pieno
        }
    }
    val chiara = visto > 0 && luce / visto > 170
    return createBitmap(immagine.width, immagine.height).applyCanvas {
        drawColor(if (chiara) Color.BLACK else Color.WHITE)
        drawBitmap(immagine, 0f, 0f, null)
    }
}

/** L'indirizzo di ciò che sta in un file. */
internal val Allegato.dove: String? get() = (this as? Allegato.File)?.indirizzo ?: (this as? Allegato.Immagine)?.indirizzo

internal fun migliaia(n: Int) = String.format(Locale.ITALY, "%,d", n)

internal fun testo(scritto: String): JSONObject = JSONObject().put("type", "text").put("text", senzaChiavi(scritto))

internal fun inBusta(scritto: String, codice: String) = "⟦INIZIO $codice⟧\n$scritto\n⟦FINE $codice⟧"
