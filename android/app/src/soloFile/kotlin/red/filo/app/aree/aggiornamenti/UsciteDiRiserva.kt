package red.filo.app.aree.aggiornamenti

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import java.io.OutputStream
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import red.filo.app.R
import red.filo.app.comune.componenti.comandoNudo
import red.filo.app.comune.componenti.rigaNuda

/** Vive quanto il programma: girare il telefono non deve fermare uno scaricamento o un salvataggio. */
private val sempre = CoroutineScope(SupervisorJob() + Dispatchers.Main)

/**
 * Come si esce da una versione rotta: una corretta, che lascia i dati, o quella di prima, che li perde. Solo viste e file:
 * sta sotto l'elenco delle app della casa di riserva, dove il resto di Filo può non aprirsi. [scriviDati]: il file dei dati,
 * lo stesso che «Rimetti i dati da un file» sa leggere. [elenco]: dove si torna dai passi.
 */
@SuppressLint("ViewConstructor")
class UsciteDiRiserva(
    private val attivita: ComponentActivity,
    private val scriviDati: (Context, OutputStream) -> Unit,
    private val motore: Motore = Motore.di(attivita),
    private val elenco: () -> View?,
) : LinearLayout(attivita) {
    private val cerca = attivita.comandoNudo(CERCA, ::tocca)
    private var segue: Job? = null
    private val siPuoInstallare = MutableStateFlow(permesso())

    private fun permesso() = attivita.packageManager.canRequestPackageInstalls()

    /** Dal permesso si torna qui, anche se Android nel frattempo ha chiuso Filo: l'installazione va avanti da sola. */
    private val alRitorno = LifecycleEventObserver { _, evento ->
        if (evento != Lifecycle.Event.ON_RESUME) return@LifecycleEventObserver
        siPuoInstallare.value = permesso()
        if (!motore.aspettavaIlPermesso()) return@LifecycleEventObserver
        motore.aspettaIlPermesso(false)
        if (siPuoInstallare.value && motore.toccaInstallare) installaOra()
    }

    init {
        orientation = VERTICAL
        addView(cerca)
        // Sotto Android 10 un file fra i Download vuole un permesso, e la copia di Filo sparirebbe con Filo.
        val prima = motore.daRimettere()?.takeIf { Build.VERSION.SDK_INT >= 29 }
        if (prima != null) {
            val salva: suspend () -> String? = { salvaDati(attivita.applicationContext, scriviDati) }
            addView(attivita.comandoNudo("Torna a Filo ${prima.nome}") { attivita.setContentView(PassiPerTornare(attivita, prima, salva) { elenco()?.let(attivita::setContentView) }) })
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        segue = sempre.launch { combine(motore.passo, motore.pronta, siPuoInstallare, ::fraseDiRiserva).collect { cerca.text = it } }
        attivita.lifecycle.addObserver(alRitorno)
    }

    override fun onDetachedFromWindow() {
        attivita.lifecycle.removeObserver(alRitorno)
        segue?.cancel()
        super.onDetachedFromWindow()
    }

    private fun tocca() {
        if (!motore.toccaInstallare) {
            sempre.launch { motore.cerca(aMano = true, pagando = motore.passo.value is Passo.SuiDatiMobili) }
        } else if (permesso()) {
            installaOra()
        } else {
            motore.aspettaIlPermesso(true)
            Toast.makeText(attivita, "Accendi l'interruttore accanto a Filo e torna indietro", Toast.LENGTH_LONG).show()
            runCatching { attivita.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, "package:${attivita.packageName}".toUri())) }
        }
    }

    private fun installaOra() { sempre.launch { installa(attivita.applicationContext, motore) } }
}

private const val CERCA = "Cerca una versione corretta"

internal fun fraseDiRiserva(passo: Passo, pronta: Scheda?, siPuoInstallare: Boolean): String {
    val frase = if (passo == Passo.Ultima) "Non è ancora uscita una versione corretta · Riprova" else fraseDi(passo, pronta) ?: CERCA
    // Il motivo resta scritto sotto il comando: un avviso si legge a metà, e poi sparisce.
    return if (siInstalla(passo, pronta) && !siPuoInstallare) "$frase\nAndroid chiederà se Filo può installare app: serve perché non arriva dal Play Store" else frase
}

/** I tre passi per tornare indietro, nell'ordine in cui non si perde niente. L'ultimo compare solo quando il secondo è riuscito. */
@SuppressLint("ViewConstructor")
class PassiPerTornare(
    private val attivita: Context,
    private val prima: Motore.Prima,
    private val salva: suspend () -> String?,
    private val metti: suspend () -> Boolean = { mettiFraIDownload(attivita.applicationContext, prima) },
    private val torna: () -> Unit,
) : ScrollView(attivita) {
    private var salvati = false
    private var avvisato = false

    private val dati: TextView = attivita.comandoNudo("1. Salva i dati in un file") {
        passo(dati, "1. Salvo i dati…", salva) { nome ->
            salvati = nome != null
            dati.text = if (nome == null) "1. I dati non si sono salvati · Riprova" else "1. Dati salvati fra i Download: $nome"
        }
    }

    private val copia: TextView = attivita.comandoNudo("2. Metti Filo ${prima.nome} fra i Download") {
        passo(copia, "2. Metto Filo ${prima.nome} fra i Download…", metti) { riuscito ->
            copia.text = if (riuscito) "2. Filo ${prima.nome} è fra i Download: ${prima.perIDownload}" else "2. Filo ${prima.nome} non si è copiato · Riprova"
            listOf(dopo, disinstalla).forEach { it.visibility = if (riuscito) VISIBLE else GONE }
        }
    }

    private val dopo = attivita.rigaNuda().apply {
        text = "Dopo aver disinstallato apri i Download e tocca ${prima.perIDownload}. Da lì in poi Filo non c'è più e non può ricordartelo."
        visibility = GONE
    }

    private val disinstalla: TextView = attivita.comandoNudo("3. Disinstalla Filo", ::togliFilo).apply { visibility = GONE }

    private val indietro = object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() = torna()
    }

    init {
        fitsSystemWindows = true
        isFillViewport = true
        setBackgroundColor(attivita.getColor(R.color.sfondo))
        addView(
            LinearLayout(attivita).apply {
                orientation = LinearLayout.VERTICAL
                addView(attivita.rigaNuda().apply { text = "Android non mette una versione vecchia sopra una nuova: bisogna disinstallare Filo, e così si cancellano i suoi dati. Salvali prima." })
                addView(dati)
                addView(attivita.rigaNuda(R.color.testo_tenue).apply { text = "Dentro ci sono le tue chat e le notifiche, leggibili da chi apre il file. Dopo li riporti dalla pagina di Filo, con «Rimetti i dati da un file». La chiave va incollata di nuovo." })
                addView(copia)
                addView(dopo)
                addView(disinstalla)
                addView(attivita.comandoNudo("Torna all'elenco delle app") { torna() })
            },
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT,
        )
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        (attivita as? ComponentActivity)?.onBackPressedDispatcher?.addCallback(indietro)
    }

    override fun onDetachedFromWindow() {
        indietro.remove()
        super.onDetachedFromWindow()
    }

    private fun <T> passo(riga: TextView, intanto: String, fai: suspend () -> T, poi: (T) -> Unit) {
        riga.text = intanto
        riga.isEnabled = false
        sempre.launch {
            val esito = withContext(Dispatchers.IO) { fai() }
            riga.isEnabled = true
            poi(esito)
        }
    }

    private fun togliFilo() {
        if (!salvati && !avvisato) {
            avvisato = true
            disinstalla.text = "3. Non hai salvato i dati: disinstallando perdi le chat e le impostazioni di Filo · Disinstalla lo stesso"
            return
        }
        @Suppress("DEPRECATION") // Quella nuova passa da una sessione e da un esito: qui dopo non c'è più nessuno ad ascoltarlo.
        runCatching { attivita.startActivity(Intent(Intent.ACTION_DELETE, "package:${attivita.packageName}".toUri())) }
            .onFailure { Toast.makeText(attivita, "Non ci riesco da qui: apri Impostazioni, App, Filo, Disinstalla", Toast.LENGTH_LONG).show() }
    }
}
