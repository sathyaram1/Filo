package red.filo.app.aree.browser

import android.annotation.SuppressLint
import android.content.Context
import android.content.MutableContextWrapper
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.ActionMode
import android.view.KeyEvent
import android.view.Menu
import android.view.MenuItem
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.view.inputmethod.InputConnectionWrapper
import android.webkit.WebView
import kotlin.math.hypot
import red.filo.app.comune.contratti.CHIEDI_A_FILO

/** Ciò che il dito ha sotto: un link, un'immagine, o tutti e due. */
data class SottoIlDito(val link: String?, val immagine: String?, val testo: String?)

/** Chi ascolta i gesti sulla pagina: le coordinate sono quelle della vista. */
interface Dita {
    fun toccata() {}
    fun tira(quanto: Float) {}
    fun ricarica() {}
    fun qualcosaECambiato() {}
    fun premutoALungo(cosa: SottoIlDito, x: Float, y: Float) {}
    fun trascina(x: Float, y: Float) {}
    fun lascia(riuscito: Boolean) {}
    fun chiediDelTesto(testo: String) {}
}

/** Chi disegna la pagina davanti: oltre ai gesti, ciò che il suo menu gli chiede. */
interface Schermo : Dita {
    fun cercaQui() {}
    fun apriMenu(menu: red.filo.app.comune.contratti.Menu) {}
    fun chiudiLIncognito() {}
}

/**
 * La pagina del sito. In più di una `WebView`: tirata giù dalla cima ricarica, la pressione lunga e il trascinamento sono quelli
 * di Filo, e si sa cosa ha toccato il dito per ultimo.
 */
@SuppressLint("ViewConstructor")
class Vista(private val attorno: MutableContextWrapper, private val incognito: Boolean) : WebView(attorno) {
    var dita: Dita = object : Dita {}

    /** L'ultimo tocco: dove portava, e se ha già aperto qualcosa. Vale per una cosa sola. */
    class Tocco(val quando: Long, var link: String?) {
        var speso = false
        var finestre = 0
    }

    var tocco: Tocco? = null
        private set

    /** Chi va altrove dalla barra o con «Indietro» non l'ha fatto toccando la pagina. */
    internal fun scordaIlTocco() { tocco = null }

    private val soglia = ViewConfiguration.get(context).scaledTouchSlop
    private val strada = 96 * resources.displayMetrics.density
    private var giuX = 0f
    private var giuY = 0f
    private var inCima = false
    private var tirata = false
    private var presa: SottoIlDito? = null
    private var trascina = false

    /** Con l'attività davanti la pagina può aprire le sue finestre di scelta; nascosta non deve tenerla in vita. */
    fun sta(contesto: Context) {
        attorno.baseContext = contesto
    }

    init {
        setOnLongClickListener {
            val sotto = hitTestResult
            when (sotto.type) {
                HitTestResult.SRC_ANCHOR_TYPE, HitTestResult.SRC_IMAGE_ANCHOR_TYPE, HitTestResult.IMAGE_TYPE,
                HitTestResult.PHONE_TYPE, HitTestResult.EMAIL_TYPE, HitTestResult.GEO_TYPE,
                -> { guarda(sotto); true }
                // Il testo: la selezione del telefono.
                else -> false
            }
        }
    }

    private fun guarda(sotto: HitTestResult) {
        val immagine = sotto.extra.takeIf { sotto.type == HitTestResult.IMAGE_TYPE || sotto.type == HitTestResult.SRC_IMAGE_ANCHOR_TYPE }
        nodo { link, testo ->
            val vero = link ?: sotto.extra?.takeIf { immagine == null }
            if (vero == null && immagine == null) return@nodo
            SottoIlDito(vero, immagine, testo).let { presa = it; dita.premutoALungo(it, giuX, giuY) }
        }
    }

    /** L'indirizzo del link sotto il dito com'è nella pagina: la vista da sola, di una foto con un link, dà solo la foto. */
    private fun nodo(poi: (link: String?, testo: String?) -> Unit) {
        val messaggio = Handler(Looper.getMainLooper()) { m ->
            poi(m.data.getString("url")?.takeIf { it.isNotBlank() }, m.data.getString("title")?.trim()?.takeIf { it.isNotBlank() })
            true
        }.obtainMessage()
        requestFocusNodeHref(messaggio)
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(evento: MotionEvent): Boolean {
        when (evento.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                giuX = evento.x; giuY = evento.y
                inCima = scrollY == 0
                tirata = false; trascina = false; presa = null
                dita.toccata()
            }
            MotionEvent.ACTION_POINTER_DOWN -> smettiDiTirare()
            MotionEvent.ACTION_MOVE -> {
                if (presa != null) {
                    if (!trascina && hypot(evento.x - giuX, evento.y - giuY) > soglia) trascina = true
                    if (trascina) dita.trascina(evento.x, evento.y)
                    return true
                }
                if (tirata) dita.tira(((evento.y - giuY - soglia) / strada).coerceIn(0f, 1f))
            }
            MotionEvent.ACTION_UP -> {
                if (presa != null) return finito(evento, riuscito = true)
                val quanto = (evento.y - giuY - soglia) / strada
                if (tirata && quanto >= 1f) dita.ricarica() else if (!tirata) toccato()
                smettiDiTirare()
                dita.qualcosaECambiato()
            }
            MotionEvent.ACTION_CANCEL -> { if (presa != null) return finito(evento, riuscito = false); smettiDiTirare() }
        }
        return super.onTouchEvent(evento)
    }

    private fun finito(evento: MotionEvent, riuscito: Boolean): Boolean {
        if (trascina) dita.lascia(riuscito)
        presa = null
        trascina = false
        val annulla = MotionEvent.obtain(evento).apply { action = MotionEvent.ACTION_CANCEL }
        super.onTouchEvent(annulla)
        annulla.recycle()
        return true
    }

    private fun toccato() {
        val sotto = hitTestResult
        val link = sotto.extra?.takeIf {
            sotto.type == HitTestResult.SRC_ANCHOR_TYPE || sotto.type == HitTestResult.PHONE_TYPE || sotto.type == HitTestResult.EMAIL_TYPE || sotto.type == HitTestResult.GEO_TYPE
        }
        val questo = Tocco(SystemClock.elapsedRealtime(), link)
        tocco = questo
        if (sotto.type == HitTestResult.SRC_IMAGE_ANCHOR_TYPE) nodo { vero, _ -> questo.link = vero }
    }

    /** Invio in un campo manda il modulo come il suo tasto: vale quanto toccarlo. */
    private fun invio() {
        tocco = Tocco(SystemClock.elapsedRealtime(), null)
        dita.qualcosaECambiato()
    }

    private fun tasto(evento: KeyEvent) {
        if (evento.action == KeyEvent.ACTION_DOWN && (evento.keyCode == KeyEvent.KEYCODE_ENTER || evento.keyCode == KeyEvent.KEYCODE_NUMPAD_ENTER) && onCheckIsTextEditor()) invio()
    }

    override fun dispatchKeyEvent(evento: KeyEvent): Boolean { tasto(evento); return super.dispatchKeyEvent(evento) }

    private fun smettiDiTirare() {
        if (tirata) dita.tira(0f)
        tirata = false
    }

    /** Solo se la pagina non ha niente da scorrere lì sotto il dito: una mappa o un elenco dentro la pagina restano suoi. */
    override fun onOverScrolled(x: Int, y: Int, fermoX: Boolean, fermoY: Boolean) {
        super.onOverScrolled(x, y, fermoX, fermoY)
        if (fermoY && y == 0 && inCima && presa == null) tirata = true
    }

    override fun onCreateInputConnection(info: EditorInfo): InputConnection? {
        val sua = super.onCreateInputConnection(info) ?: return null
        if (incognito) info.imeOptions = info.imeOptions or EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
        return object : InputConnectionWrapper(sua, true) {
            override fun commitText(testo: CharSequence?, dove: Int): Boolean {
                if (testo.toString() == "\n") invio()
                return super.commitText(testo, dove).also { dita.qualcosaECambiato() }
            }
            override fun performEditorAction(azione: Int): Boolean { invio(); return super.performEditorAction(azione) }
            override fun sendKeyEvent(evento: KeyEvent): Boolean { tasto(evento); return super.sendKeyEvent(evento) }
            override fun finishComposingText() = super.finishComposingText().also { dita.qualcosaECambiato() }
            override fun deleteSurroundingText(prima: Int, dopo: Int) = super.deleteSurroundingText(prima, dopo).also { dita.qualcosaECambiato() }
        }
    }

    override fun startActionMode(callback: ActionMode.Callback?, type: Int): ActionMode? = super.startActionMode(callback?.let(::ConChiediAFilo), type)

    /** Il menu del testo scelto è quello del telefono. «Chiedi a Filo» non esce e rientra: il testo va nella barra che è già qui. */
    private inner class ConChiediAFilo(private val suo: ActionMode.Callback) : ActionMode.Callback2() {
        override fun onCreateActionMode(modo: ActionMode, menu: Menu) = suo.onCreateActionMode(modo, menu)
        override fun onPrepareActionMode(modo: ActionMode, menu: Menu): Boolean {
            val cambiato = suo.onPrepareActionMode(modo, menu)
            for (i in menu.size() - 1 downTo 0) if (menu.getItem(i).title == CHIEDI_A_FILO) menu.removeItem(menu.getItem(i).itemId)
            menu.add(Menu.NONE, CHIEDI, 3, CHIEDI_A_FILO)
            return cambiato
        }

        override fun onActionItemClicked(modo: ActionMode, voce: MenuItem): Boolean {
            if (voce.itemId != CHIEDI) return suo.onActionItemClicked(modo, voce)
            evaluateJavascript(Sonda.SELEZIONE) { risposta ->
                testoDa(risposta)?.trim()?.take(TESTO_MASSIMO)?.takeIf { it.isNotEmpty() }?.let { dita.chiediDelTesto(it) }
                modo.finish()
            }
            return true
        }

        override fun onDestroyActionMode(modo: ActionMode) = suo.onDestroyActionMode(modo)
        override fun onGetContentRect(modo: ActionMode, vista: View, dove: android.graphics.Rect) =
            (suo as? ActionMode.Callback2)?.onGetContentRect(modo, vista, dove) ?: super.onGetContentRect(modo, vista, dove)
    }

    private companion object {
        const val CHIEDI = 0x0F110
    }
}
