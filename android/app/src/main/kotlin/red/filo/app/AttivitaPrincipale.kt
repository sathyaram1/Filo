package red.filo.app

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.sp
import red.filo.app.aree.diventarecasa.ElencoDiRiserva
import red.filo.app.aree.diventarecasa.mostraLaRiserva
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.mettiDaParte

/**
 * La finestra dell'app: mostra la schermata in cima alla pila, di qualunque area sia. Un'area ne fa un'altra uguale solo
 * per stare dentro l'app che l'ha chiamata, dove «Indietro» torna.
 */
open class AttivitaPrincipale : ComponentActivity() {
    private val app get() = application as FiloApp
    private val servizi get() = app.servizi
    private var elencoDiRiserva: ElencoDiRiserva? = null

    /** Dentro l'app che l'ha chiamata «Indietro» ha dove tornare, anche quando Filo è la casa del telefono. */
    open val dentroUnAltraApp get() = false

    override fun onCreate(savedInstanceState: Bundle?) {
        // Senza, le icone della barra di stato non seguono il tema chiaro.
        enableEdgeToEdge()
        if (app.riserva.accesa) {
            super.onCreate(null)
            elencoDiRiserva = mostraLaRiserva(::riprova)
            return
        }
        super.onCreate(savedInstanceState)
        servizi.permessi.collega(this)
        savedInstanceState?.getStringArrayList(PILA)?.let(servizi.navigazione::rimettiDaTesto)
        // Android può aver chiuso la finestra e tenuto l'app: senza, il tasto casa ritroverebbe la schermata di ieri.
        if (savedInstanceState == null && intent.hasCategory(Intent.CATEGORY_HOME)) servizi.navigazione.allaBase()
        // Rifatta, o ripresa dalle app recenti, porta ancora l'avviso toccato la prima volta.
        val giaVisto = savedInstanceState != null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0
        if (!giaVisto) apriDaUnAvviso(intent)
        setContent { AmbienteFilo(servizi.bozza, servizi.argomenti, servizi.navigazione::apri, sfondo = null) { SchermataInCima(servizi) } }
    }

    /** Se si rompe di nuovo il programma si chiude, e il prossimo avvio è di nuovo la riserva. */
    private fun riprova() {
        app.riserva.riprova()
        app.parti()
        recreate()
    }

    /** Il tasto casa, premuto con Filo già davanti, o un avviso di Filo toccato. Nella riserva l'avviso non apre niente. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val casa = intent.hasCategory(Intent.CATEGORY_HOME)
        elencoDiRiserva?.let { return if (casa) it.inCima() else Unit }
        if (!casa) return apriDaUnAvviso(intent)
        servizi.mettiDaParte()
        servizi.navigazione.allaBase()
    }

    /**
     * Un'altra app, una chiamata, lo schermo spento. Il telefono che gira no: lì si sta ancora scrivendo. Chi porta i
     * risultati lo fa da sé: sa quando davanti c'è solo un permesso chiesto da lui, e la frase deve restare.
     */
    override fun onStop() {
        super.onStop()
        if (elencoDiRiserva != null || isChangingConfigurations) return
        if (servizi.aree.risultati == null) servizi.mettiDaParte()
    }

    private fun apriDaUnAvviso(intent: Intent) {
        val schermata = intent.getStringExtra(SCHERMATA) ?: return
        if (servizi.navigazione.pila.value.last().schermata != schermata) servizi.navigazione.apri(schermata, DA_UN_AVVISO)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        if (elencoDiRiserva == null) outState.putStringArrayList(PILA, servizi.navigazione.inTesto())
    }

    companion object {
        private const val PILA = "pila"
        private const val SCHERMATA = "schermata"

        /** L'argomento di una schermata aperta da un avviso. Fisso: a questa porta può bussare ogni app del telefono. */
        const val DA_UN_AVVISO = "da_un_avviso"

        /** Per il tocco su un avviso: apre quella schermata anche se nel frattempo si è tornati in casa. */
        fun su(contesto: Context, schermata: String): Intent = Intent(contesto, AttivitaPrincipale::class.java).putExtra(SCHERMATA, schermata)
    }
}

@Composable
private fun SchermataInCima(servizi: Servizi) {
    val pila by servizi.navigazione.pila.collectAsState()
    val mosse by servizi.navigazione.mosse.collectAsState()
    val ricordate = rememberSaveableStateHolder()
    val cima = pila.last()
    val schermate = servizi.aree.schermate
    val davanti = schermate.find { it.nome == cima.schermata && it.sopraLaCasa }
    val daTirare = schermate.find { it.sopraLaCasa }.takeIf { pila.size == 1 }
    val discesa = ricordaDiscesa()
    val ambiente = LocalAmbiente.current
    val fuoco = LocalFocusManager.current
    LaunchedEffect(mosse) { ambiente.chiudiMenu() }
    LaunchedEffect(davanti, cima) { if (davanti != null) fuoco.clearFocus() }
    BackHandler(enabled = pila.size > 1) { servizi.navigazione.indietro() }

    val sotto = if (davanti == null) cima else pila.first()
    val schermata = schermate.find { it.nome == sotto.schermata }
    val livello = if (davanti == null) pila.size else 1
    Box(Modifier.fillMaxSize().tiraGiu(discesa, attivo = daTirare != null) { daTirare?.let { servizi.navigazione.apri(it.nome) } }) {
        when {
            schermata != null -> ricordate.SaveableStateProvider("$livello $sotto") {
                Box(if (schermata.finoAiBordi) Modifier.fillMaxSize() else Modifier.fillMaxSize().safeDrawingPadding()) { schermata.contenuto(sotto.argomento) }
            }
            // La casa la porta la sua area: finché non c'è, il nome dell'app.
            sotto.schermata == Navigazione.CASA -> SchermataIniziale()
            // Una schermata che non esiste più, in una pila ricordata da una versione di prima.
            else -> LaunchedEffect(sotto) { servizi.navigazione.allaBase() }
        }
    }
    val strato = davanti ?: daTirare.takeIf { discesa.viva }
    val posto = if (davanti != null) cima else Navigazione.Posto(strato?.nome.orEmpty())
    val chiave = "${maxOf(2, pila.size)} $posto"
    if (strato != null) Strato(stringResource(R.string.nome_app), aperto = davanti != null, discesa, servizi.navigazione::indietro) {
        ricordate.SaveableStateProvider(chiave) { strato.contenuto(posto.argomento) }
    }

    // Riaperta, una schermata chiusa riparte da capo: il filo da adesso, non da dove si era arrivati a leggere ieri.
    val aperti = pila.mapIndexedTo(mutableSetOf()) { i, p -> "${i + 1} $p" }.also { if (strato != null) it += chiave }
    val diPrima = remember { mutableSetOf<String>() }
    LaunchedEffect(aperti) {
        (diPrima - aperti).forEach(ricordate::removeState)
        diPrima.clear()
        diPrima += aperti
    }
}

@Composable
private fun SchermataIniziale(servizi: Servizi, alPremutoLungo: () -> Unit) {
    val bozza by servizi.bozza.contenuto.collectAsState()
    val tolti by servizi.bozza.tolti.collectAsState()
    Box(Modifier.fillMaxSize().background(Tema.sfondo).pointerInput(Unit) { detectTapGestures(onLongPress = { alPremutoLungo() }) }.safeDrawingPadding(), contentAlignment = Alignment.Center) {
        BasicText(stringResource(R.string.nome_app), style = Tema.testo.copy(fontSize = 40.sp))
        // Ciò che un'altra app ha condiviso deve vedersi anche prima che ci sia la casa.
        if (bozza.allegati.isNotEmpty() || tolti.isNotEmpty()) Barra(servizi.bozza, {}, Modifier.align(Alignment.BottomCenter).padding(Tema.margine))
    }
}
