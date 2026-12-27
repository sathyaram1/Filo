package red.filo.app.aree.qr

import android.Manifest
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore.Images.Media
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.core.net.toUri
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.launch
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaCodice.Da
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.chi

/** I QR che sono già nel telefono: nelle schermate appena fatte e nelle foto condivise con Filo. Le altre immagini non si aprono. */
internal class Schermate(private val servizi: Servizi, private val sguardo: Sguardo, private val codici: Codici, private val adesso: () -> Long = System::currentTimeMillis) {
    private val contesto get() = servizi.contesto
    private val memoria by lazy { contesto.getSharedPreferences("qr", Context.MODE_PRIVATE) }
    private val chieste = MutableSharedFlow<Unit>(extraBufferCapacity = 1)

    fun guardaOra() { chieste.tryEmit(Unit) }

    /** Chi riaccende vuole le prossime: quelle fatte a funzione spenta restano fuori. */
    fun daAdesso() = segna(adesso() / 1000, 0)

    @OptIn(FlowPreview::class, ExperimentalCoroutinesApi::class)
    suspend fun veglia() = servizi.impostazioni.flusso(Qr.SCHERMATE).collectLatest { acceso ->
        if (!acceso) return@collectLatest
        coroutineScope {
            // Tornando in casa si riguarda: alcuni telefoni in sottofondo non avvisano.
            launch { merge(sguardo.davanti.filter { it }.map { }, chieste, cambiate()).debounce(CALMA).conflate().collect { senzaFermarsi { nuove() } } }
            launch { condivise() }
        }
    }

    private fun cambiate(): Flow<Unit> = callbackFlow {
        val occhio = object : ContentObserver(Handler(Looper.getMainLooper())) {
            override fun onChange(selfChange: Boolean) { trySend(Unit) }
        }
        contesto.contentResolver.registerContentObserver(Media.EXTERNAL_CONTENT_URI, true, occhio)
        awaitClose { contesto.contentResolver.unregisterContentObserver(occhio) }
    }

    private suspend fun nuove() {
        if (servizi.permessi.stato(Permesso.FOTO) != StatoPermesso.DATO) return
        for (s in daGuardare()) {
            segna(s.quando, s.id)
            val testi = letti(ContentUris.withAppendedId(Media.EXTERNAL_CONTENT_URI, s.id), listOf(SCHERMO)).first
            if (testi.isNotEmpty()) codici.arrivano(testi, Da.SCHERMATA)
        }
    }

    private class Scatto(val id: Long, val quando: Long)

    /** Dell'ultima ora e dopo l'ultima guardata, dalla più vecchia. */
    private fun daGuardare(): List<Scatto> {
        val dove = if (Build.VERSION.SDK_INT >= 29) Media.RELATIVE_PATH else @Suppress("DEPRECATION") Media.DATA
        val quando = maxOf(memoria.getLong(QUANDO, 0), adesso() / 1000 - UN_ORA)
        return contesto.contentResolver.query(
            Media.EXTERNAL_CONTENT_URI, arrayOf(Media._ID, Media.DATE_ADDED, Media.DISPLAY_NAME, dove), "${Media.DATE_ADDED} >= ?", arrayOf("$quando"), "${Media.DATE_ADDED}, ${Media._ID}",
        )?.use { c ->
            buildList {
                while (c.moveToNext()) {
                    val nuova = c.getLong(1) > memoria.getLong(QUANDO, 0) || c.getLong(0) > memoria.getLong(QUALE, 0)
                    if (nuova && unaSchermata("${c.getString(3)}/${c.getString(2)}")) add(Scatto(c.getLong(0), c.getLong(1)))
                }
            }
        }.orEmpty()
    }

    private fun segna(quando: Long, quale: Long) = memoria.edit { putLong(QUANDO, quando); putLong(QUALE, quale) }

    /** Una foto messa nella barra: qui qualcuno ha chiesto, e se il codice c'è ma non si legge si dice. */
    private suspend fun condivise() {
        var guardate = emptySet<String>()
        val foto = servizi.bozza.contenuto.map { tutto -> tutto.allegati.filterIsInstance<Allegato.Immagine>().map { it.chi } }.distinctUntilChanged()
        // Il posto nella barra arriva prima della foto: finché la copia non è finita non c'è niente da aprire, e poi si riprova.
        combine(foto, servizi.argomenti.copieFinite) { tutte, _ -> tutte }.conflate().collect { tutte ->
            guardate = guardate intersect tutte.toSet()
            for (chi in tutte - guardate) {
                senzaFermarsi {
                    val (testi, cEra) = letti(chi.toUri(), listOf(SCHERMO, FOTO))
                    guardate = guardate + chi
                    if (testi.isNotEmpty()) codici.arrivano(testi, Da.FOTO, chi) else if (cEra) codici.nonSiLegge(chi)
                }
            }
        }
    }

    /** → i codici, e se ce n'è uno che non si lascia leggere. [grandezze]: prima la più svelta. */
    private fun letti(dove: Uri, grandezze: List<Int>): Pair<List<String>, Boolean> {
        var cEra = false
        var prima = 0
        for (quanti in grandezze) {
            val luce = apri(dove, quanti) ?: break
            if (luce.larga == prima) break // Era già intera.
            prima = luce.larga
            val trovati = Lettore.aFondo(luce)
            if (trovati.isNotEmpty()) return trovati.map { it.testo } to false
            cEra = cEra || Lettore.ceMaNonSiLegge(luce)
        }
        return emptyList<String>() to cEra
    }

    private fun apri(dove: Uri, quanti: Int): Luce? {
        fun <T> con(fai: (java.io.InputStream) -> T): T? = contesto.contentResolver.openInputStream(dove)?.use(fai)
        val misure = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        con { BitmapFactory.decodeStream(it, null, misure) }
        if (misure.outWidth <= 0 || misure.outHeight <= 0) return null
        val come = BitmapFactory.Options().apply {
            inSampleSize = 1
            while (misure.outWidth.toLong() / inSampleSize * (misure.outHeight / inSampleSize) > quanti) inSampleSize *= 2
            inPreferredConfig = Bitmap.Config.RGB_565
        }
        val immagine = con { BitmapFactory.decodeStream(it, null, come) } ?: return null
        return try { luceDi(immagine) } finally { immagine.recycle() }
    }

    private suspend fun senzaFermarsi(fai: suspend () -> Unit) = try {
        fai()
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) { // Cancellata nel frattempo, o l'app che l'ha condivisa non la lascia più aprire.
        Log.w("Filo", "Un'immagine non si guarda: ${e.javaClass.simpleName}")
    } catch (_: OutOfMemoryError) {
        Log.w("Filo", "Un'immagine non sta in memoria")
    }

    companion object {
        private const val QUANDO = "schermata_quando"
        private const val QUALE = "schermata_quale"
        private const val CALMA = 500L
        private const val UN_ORA = 3600L

        /** Quanti punti si guardano: una schermata intera al primo giro, una foto da dodici milioni al secondo. */
        private const val SCHERMO = 6_000_000
        private const val FOTO = 16_000_000

        /** Dal nome della cartella o del file, che è tutto ciò che le distingue: Android e i produttori scrivono sempre uno di questi. */
        fun unaSchermata(percorso: String): Boolean = Regex("screen.?shot|schermat|screen.?cap", RegexOption.IGNORE_CASE).containsMatchIn(percorso)

        /** Da Android 14 si possono dare solo alcune foto: quelle nuove restano fuori, e chi l'ha fatto deve saperlo. */
        fun soloAlcune(contesto: Context): Boolean = Build.VERSION.SDK_INT >= 34 &&
            ContextCompat.checkSelfPermission(contesto, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) == PackageManager.PERMISSION_GRANTED &&
            ContextCompat.checkSelfPermission(contesto, Manifest.permission.READ_MEDIA_IMAGES) != PackageManager.PERMISSION_GRANTED
    }
}

internal fun luceDi(immagine: Bitmap): Luce {
    val larga = immagine.width
    val alta = immagine.height
    val punti = ByteArray(larga * alta)
    val riga = IntArray(larga)
    for (y in 0 until alta) {
        immagine.getPixels(riga, 0, larga, 0, y, larga, 1)
        for (x in 0 until larga) {
            val c = riga[x]
            punti[y * larga + x] = (((c shr 16 and 255) * 77 + (c shr 8 and 255) * 150 + (c and 255) * 29) shr 8).toByte()
        }
    }
    return Luce(punti, larga, alta)
}
