package red.filo.app.aree.diventarecasa

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Drawable
import android.os.Handler
import android.os.Looper
import android.provider.Telephony
import android.telecom.TelecomManager
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.BaseAdapter
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.TextView
import android.widget.Toast
import java.text.Collator
import java.util.concurrent.Executors
import red.filo.app.R

/** Un'app nell'elenco di riserva. [icona] nulla: non si legge, e resta il nome. */
class AppNuda(val nome: String, val cosa: ComponentName, val icona: Drawable? = null)

/**
 * La casa quando quella di Filo si rompe: un elenco di app e due uscite. Solo viste di Android, niente Compose, archivio,
 * servizi o componenti dell'app: di quelli, uno è rotto e non si sa quale. Per questo non ha nemmeno la pressione lunga.
 */
@SuppressLint("ViewConstructor")
class ElencoDiRiserva(contesto: Context, private val riprova: () -> Unit, private val leggi: (Context) -> List<AppNuda> = ::leggiApp) : LinearLayout(contesto) {
    private var app = emptyList<AppNuda>()
    private val elenco = ListView(contesto)
    private val lettore = Executors.newSingleThreadExecutor()
    private val principale = Handler(Looper.getMainLooper())

    private val righe = object : BaseAdapter() {
        override fun getCount() = app.size
        override fun getItem(posto: Int) = app[posto]
        override fun getItemId(posto: Int) = posto.toLong()
        override fun getView(posto: Int, vecchia: View?, padre: ViewGroup): View = (vecchia as? TextView ?: riga(R.color.testo)).apply {
            text = app[posto].nome
            compoundDrawablePadding = dp(12)
            app[posto].icona?.setBounds(0, 0, dp(32), dp(32))
            setCompoundDrawablesRelative(app[posto].icona, null, null, null)
        }
    }

    init {
        orientation = VERTICAL
        fitsSystemWindows = true
        setBackgroundColor(contesto.getColor(R.color.sfondo))
        addView(riga(R.color.testo_tenue).apply { text = AVVISO })
        elenco.adapter = righe
        elenco.divider = null
        elenco.setOnItemClickListener { _, _, posto, _ -> apri(app[posto]) }
        addView(elenco, LayoutParams(LayoutParams.MATCH_PARENT, 0, 1f))
        addView(View(contesto).apply { setBackgroundColor(contesto.getColor(R.color.bordo)) }, LayoutParams(LayoutParams.MATCH_PARENT, dp(1)))
        addView(comando("Torna alla casa di prima", ::tornaIndietro))
        addView(comando("Riprova Filo") { riprova() })
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        // Leggere i nomi di duecento app dura: la schermata compare prima, con le due uscite già lì.
        if (!lettore.isShutdown) lettore.execute { runCatching { leggi(context) }.getOrDefault(emptyList()).let { principale.post { mostra(it) } } }
    }

    override fun onDetachedFromWindow() {
        lettore.shutdown()
        super.onDetachedFromWindow()
    }

    fun mostra(app: List<AppNuda>) {
        this.app = app
        righe.notifyDataSetChanged()
    }

    /** Il tasto casa. */
    fun inCima() = elenco.setSelection(0)

    private fun apri(app: AppNuda) {
        val intento = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setComponent(app.cosa)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        runCatching { context.startActivity(intento) }.onFailure { dici("${app.nome} non si apre") }
    }

    private fun tornaIndietro() {
        val case = CaseDelTelefono(context)
        runCatching {
            val mia = case.attuale().let { it == null || it.pacchetto == context.packageName }
            val guida = if (mia) case.daScegliere() else null
            if (mia) case.restituisci()
            if (guida == null) case.vaiAllaCasa() else dici(guida)
        }.onFailure { dici("Non ci riesco da qui: apri Impostazioni e cerca «app iniziale»") }
    }

    private fun dici(testo: String) = Toast.makeText(context, testo, Toast.LENGTH_LONG).show()

    private fun riga(colore: Int) = TextView(context).apply {
        setTextColor(context.getColor(colore))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(56)
        setPadding(dp(16), dp(8), dp(16), dp(8))
    }

    private fun comando(testo: String, alTocco: () -> Unit) = riga(R.color.accento).apply {
        text = testo
        isClickable = true
        isFocusable = true
        TypedValue().let { if (context.theme.resolveAttribute(android.R.attr.selectableItemBackground, it, true)) setBackgroundResource(it.resourceId) }
        setOnClickListener { alTocco() }
    }

    private fun dp(quanti: Int) = (quanti * resources.displayMetrics.density).toInt()

    companion object {
        const val AVVISO = "Filo ha avuto un problema. Il telefono funziona."

        /** Telefono e messaggi in cima: chi arriva qui può avere fretta. Una voce che non si legge manca da sola. */
        fun leggiApp(contesto: Context): List<AppNuda> {
            val gestore = contesto.packageManager
            val prime = listOf(
                runCatching { contesto.getSystemService(TelecomManager::class.java).defaultDialerPackage }.getOrNull(),
                runCatching { Telephony.Sms.getDefaultSmsPackage(contesto) }.getOrNull(),
            )
            val icone = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            return gestore.queryIntentActivities(icone, 0).filter { it.activityInfo.packageName != contesto.packageName }.mapNotNull { app ->
                runCatching {
                    val cosa = ComponentName(app.activityInfo.packageName, app.activityInfo.name)
                    AppNuda(app.loadLabel(gestore).toString(), cosa, runCatching { app.loadIcon(gestore) }.getOrNull())
                }.getOrNull()
            }.sortedWith(compareBy<AppNuda> { prime.indexOf(it.cosa.packageName).let { posto -> if (posto < 0) prime.size else posto } }.thenBy(Collator.getInstance()) { it.nome })
        }
    }
}

/** Al posto di tutto il resto, dentro la finestra dell'app: così il tasto casa ritrova lei, e il ruolo non si tocca. */
fun Activity.mostraLaRiserva(riprova: () -> Unit): ElencoDiRiserva = ElencoDiRiserva(this, riprova).also(::setContentView)
