package red.filo.app.aree.mani

import android.accessibilityservice.AccessibilityService
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.media.AudioManager
import android.os.Bundle
import android.os.SystemClock
import android.text.InputType
import android.view.MotionEvent
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import androidx.annotation.RequiresApi
import androidx.core.content.ContextCompat
import java.io.ByteArrayOutputStream
import kotlin.coroutines.resume
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import red.filo.app.comune.contratti.Foto

private const val SISTEMA = "com.android.systemui"

/**
 * Gli occhi e le mani su Android. Fuori da un compito ([collega], [scollega]) non chiede niente e non riceve niente. Tocca
 * solo con le azioni degli elementi, mai a coordinate: per questo ogni tocco sullo schermo è della persona.
 */
@RequiresApi(34)
internal class TelefonoVero(private val servizio: AccessibilityService, private val apriApp: (String) -> Boolean) : Telefono {
    private val audio = servizio.getSystemService(AudioManager::class.java)
    private val blocco = servizio.getSystemService(KeyguardManager::class.java)
    private val aiuti = servizio.getSystemService(AccessibilityManager::class.java)
    @Volatile private var ascolta: ((Interruzione) -> Unit)? = null
    val collegato get() = ascolta != null

    private val schermo = object : BroadcastReceiver() {
        override fun onReceive(contesto: Context, intent: Intent) { ascolta?.invoke(Interruzione.SCHERMO) }
    }
    private val chiamate = AudioManager.OnModeChangedListener(::chiamata)

    private fun chiamata(modo: Int) {
        if (modo != AudioManager.MODE_NORMAL) ascolta?.invoke(Interruzione.CHIAMATA)
    }

    override fun collega(alSuccedere: (Interruzione) -> Unit) {
        ascolta = alSuccedere
        ContextCompat.registerReceiver(servizio, schermo, IntentFilter(Intent.ACTION_SCREEN_OFF), ContextCompat.RECEIVER_NOT_EXPORTED)
        audio.addOnModeChangedListener(servizio.mainExecutor, chiamate)
        chiamata(audio.mode)
        // Con la lettura dello schermo i tocchi arrivano come gesti, e la striscia non li vede: solo quel segnale, senza testo.
        if (aiuti.isTouchExplorationEnabled) eventi(AccessibilityEvent.TYPE_TOUCH_INTERACTION_START)
    }

    override fun scollega() {
        if (ascolta == null) return
        ascolta = null
        runCatching { servizio.unregisterReceiver(schermo) }
        runCatching { audio.removeOnModeChangedListener(chiamate) }
        eventi(0)
        // Android tiene una copia delle ultime schermate lette: finito il compito non deve restare neanche quella.
        servizio.clearCache()
    }

    private fun eventi(quali: Int) {
        servizio.serviceInfo = servizio.serviceInfo?.apply { eventTypes = quali } ?: return
    }

    override fun davanti(): Davanti? {
        if (!collegato) return null
        if (blocco.isKeyguardLocked) return Davanti(SISTEMA, -1)
        val finestra = finestraDavanti() ?: return null
        val pacchetto = finestra.getRoot(0)?.packageName?.toString() ?: if (finestra.type == AccessibilityWindowInfo.TYPE_SYSTEM) SISTEMA else return null
        return Davanti(pacchetto, finestra.id)
    }

    /** Quella che riceve i tasti: con due app sullo schermo è una sola, e una tendina o una domanda di Android la prendono loro. */
    private fun finestraDavanti(): AccessibilityWindowInfo? = servizio.windows
        .filter { it.type == AccessibilityWindowInfo.TYPE_APPLICATION || it.type == AccessibilityWindowInfo.TYPE_SYSTEM }
        .let { f -> f.find { it.isFocused } ?: f.find { it.isActive && it.type == AccessibilityWindowInfo.TYPE_APPLICATION } }

    override suspend fun leggi(davanti: Davanti, vivo: () -> Unit): Contenuto {
        when (protetta(davanti.finestra)) {
            true -> return Contenuto.Protetto
            null -> return Contenuto.NonSiLegge
            false -> vivo()
        }
        // Senza eventi la copia di Android non si aggiorna da sé.
        servizio.clearCache()
        val radice = finestraDavanti()?.takeIf { it.id == davanti.finestra }?.root ?: return Contenuto.NonSiLegge
        if (radice.packageName?.toString() != davanti.pacchetto) return Contenuto.NonSiLegge
        val conta = Conta(vivo)
        return Contenuto.Aperto(conta.albero(radice, 0), conta.tagliato)
    }

    private class Conta(private val vivo: () -> Unit) {
        private var quanti = 0
        var tagliato = false

        fun albero(n: AccessibilityNodeInfo, sotto: Int): Grezzo {
            vivo()
            quanti++
            val figli = ArrayList<Grezzo>(n.childCount)
            for (i in 0 until n.childCount) {
                if (quanti >= TROPPI || sotto >= PROFONDO) { tagliato = true; break }
                val f = n.getChild(i) ?: continue
                if (f.isVisibleToUser) figli += albero(f, sotto + 1)
            }
            return grezzo(n, figli)
        }
    }

    /**
     * Android non dice a un servizio se una finestra è protetta: lo dice solo negandole la fotografia. L'immagine, quando
     * arriva, si butta senza guardarla. → nullo se non lo si riesce a sapere, e allora non si legge.
     */
    private suspend fun protetta(finestra: Int): Boolean? = scatta(finestra) {}

    /** [prende] ha l'immagine solo finché non ritorna: dopo non c'è più. */
    private suspend fun scatta(finestra: Int, prende: (AccessibilityService.ScreenshotResult) -> Unit): Boolean? {
        repeat(PROVE) {
            val esito = suspendCancellableCoroutine { fatto ->
                servizio.takeScreenshotOfWindow(finestra, servizio.mainExecutor, object : AccessibilityService.TakeScreenshotCallback {
                    override fun onSuccess(foto: AccessibilityService.ScreenshotResult) {
                        try { if (fatto.isActive) prende(foto) } finally { foto.hardwareBuffer.close() }
                        if (fatto.isActive) fatto.resume(0)
                    }

                    override fun onFailure(errore: Int) {
                        if (fatto.isActive) fatto.resume(errore)
                    }
                })
            }
            when (esito) {
                0 -> return false
                AccessibilityService.ERROR_TAKE_SCREENSHOT_SECURE_WINDOW -> return true
                // Android ne concede una ogni terzo di secondo.
                AccessibilityService.ERROR_TAKE_SCREENSHOT_INTERVAL_TIME_SHORT -> delay(INTERVALLO)
                else -> return null
            }
        }
        return null
    }

    override suspend fun fotografa(davanti: Davanti, dove: Zona?, coperte: List<Zona>): Foto? {
        val finestra = finestraDavanti()?.takeIf { it.id == davanti.finestra } ?: return null
        val angolo = Rect().also(finestra::getBoundsInScreen)
        var presa: Bitmap? = null
        if (scatta(davanti.finestra) { f -> presa = Bitmap.wrapHardwareBuffer(f.hardwareBuffer, f.colorSpace)?.copy(Bitmap.Config.ARGB_8888, true) } != false) return null
        return presa?.let { withContext(Dispatchers.Default) { coperta(it, dove, coperte, angolo.left, angolo.top)?.let(::daMandare) } }
    }

    @Volatile private var premuto = -ECO

    /** Quando preme Filo, Android dice lo stesso alla striscia che si è toccato fuori: quel segnale non viene da uno schermo, che ha sempre un numero. */
    fun suo(tocco: MotionEvent) = tocco.deviceId == 0 && SystemClock.uptimeMillis() - premuto < ECO

    override fun fai(elemento: Grezzo, gesto: Gesto): Riuscita {
        val n = elemento.nodo as? AccessibilityNodeInfo ?: return Riuscita.NO
        // La conferma è di Filo, e Filo non la può premere.
        if (!collegato || n.packageName?.toString() == servizio.packageName) return Riuscita.NO
        if (!n.refresh() || !n.isVisibleToUser) return Riuscita.CAMBIATO
        val ora = grezzo(n, emptyList())
        if (ora.testo != elemento.testo || ora.descrizione != elemento.descrizione || ora.id != elemento.id || ora.segni != elemento.segni) return Riuscita.CAMBIATO
        if (gesto == Gesto.Tocca || gesto == Gesto.ToccaALungo) premuto = SystemClock.uptimeMillis()
        val fatto = when (gesto) {
            Gesto.Tocca -> n.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            Gesto.ToccaALungo -> n.performAction(AccessibilityNodeInfo.ACTION_LONG_CLICK)
            is Gesto.Scrivi -> n.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, gesto.testo) })
            is Gesto.Scorri -> n.performAction(if (gesto.avanti) AccessibilityNodeInfo.ACTION_SCROLL_FORWARD else AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD)
            Gesto.Indietro -> false
        }
        return if (fatto) Riuscita.SI else Riuscita.NO
    }

    override fun indietro() = collegato && servizio.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK)

    override fun apri(pacchetto: String) = collegato && apriApp(pacchetto)

    companion object {
        private const val TROPPI = 4_000
        private const val PROFONDO = 80
        private const val PROVE = 5
        private const val INTERVALLO = 350L
        private const val ECO = 2_000L

        /** Il lato lungo dell'immagine: oltre costa di più e non si legge meglio. */
        private const val LATO = 1_200

        /** Le zone sono in pixel dello schermo, e la finestra comincia a [x], [y]. Prima si copre, poi si ritaglia. */
        internal fun coperta(foto: Bitmap, dove: Zona?, coperte: List<Zona>, x: Int, y: Int): Bitmap? {
            val tela = Canvas(foto)
            val nero = Paint().apply { color = Color.BLACK }
            for (z in coperte) tela.drawRect((z.sinistra - x).toFloat(), (z.cima - y).toFloat(), (z.destra - x).toFloat(), (z.fondo - y).toFloat(), nero)
            val pezzo = Rect(0, 0, foto.width, foto.height)
            if (dove != null && !pezzo.intersect(dove.sinistra - x, dove.cima - y, dove.destra - x, dove.fondo - y)) return null
            return Bitmap.createBitmap(foto, pezzo.left, pezzo.top, pezzo.width(), pezzo.height())
        }

        private fun daMandare(ritaglio: Bitmap): Foto {
            val scala = minOf(1f, LATO.toFloat() / maxOf(ritaglio.width, ritaglio.height))
            val piccola = if (scala == 1f) ritaglio else Bitmap.createScaledBitmap(ritaglio, maxOf(1, (ritaglio.width * scala).toInt()), maxOf(1, (ritaglio.height * scala).toInt()), true)
            return Foto(ByteArrayOutputStream().also { piccola.compress(Bitmap.CompressFormat.JPEG, 85, it) }.toByteArray(), piccola.width, piccola.height)
        }

        private val PASSWORD = setOf(InputType.TYPE_TEXT_VARIATION_PASSWORD, InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD, InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD)

        private fun password(tipo: Int): Boolean {
            val variante = tipo and InputType.TYPE_MASK_VARIATION
            return when (tipo and InputType.TYPE_MASK_CLASS) {
                InputType.TYPE_CLASS_TEXT -> variante in PASSWORD
                InputType.TYPE_CLASS_NUMBER -> variante == InputType.TYPE_NUMBER_VARIATION_PASSWORD
                else -> false
            }
        }

        /** Di un campo password, o che l'app dichiara riservato, il testo non si chiede nemmeno. */
        @Suppress("DEPRECATION") // isChecked: quello nuovo c'è solo da Android 16.
        fun grezzo(n: AccessibilityNodeInfo, figli: List<Grezzo>): Grezzo {
            val segni = buildSet {
                if (n.isClickable) add(Segno.TOCCA)
                if (n.isLongClickable) add(Segno.LUNGO)
                if (n.isScrollable) add(Segno.SCORRE)
                if (n.isEditable) add(Segno.SCRIVE)
                if (n.isCheckable) add(Segno.SPUNTABILE)
                if (n.isChecked) add(Segno.SPUNTATO)
                if (!n.isEnabled) add(Segno.SPENTO)
                if (n.isPassword || password(n.inputType)) add(Segno.PASSWORD)
                if (n.isAccessibilityDataSensitive) add(Segno.RISERVATO)
                if (n.isHeading) add(Segno.TITOLO)
                if (n.isEditable && !n.isMultiLine) add(Segno.RIGA_SOLA)
                if (n.collectionItemInfo != null) add(Segno.IN_FILA)
            }
            val chiuso = Segno.PASSWORD in segni || Segno.RISERVATO in segni
            val dove = Rect().also(n::getBoundsInScreen)
            val suggerito = n.hintText?.toString() ?: n.text?.toString().takeIf { !chiuso && n.isShowingHintText }
            return Grezzo(
                classe = n.className?.toString(),
                id = n.viewIdResourceName,
                testo = if (chiuso || n.isShowingHintText) null else n.text?.toString(),
                descrizione = if (Segno.RISERVATO in segni) null else n.contentDescription?.toString(),
                suggerimento = suggerito,
                etichetta = if (n.isEditable) n.labeledBy?.text?.toString() else null,
                segni = segni,
                lungo = n.maxTextLength,
                cima = dove.top,
                fondo = dove.bottom,
                figli = figli,
                nodo = n,
                sinistra = dove.left,
                destra = dove.right,
            )
        }
    }
}
