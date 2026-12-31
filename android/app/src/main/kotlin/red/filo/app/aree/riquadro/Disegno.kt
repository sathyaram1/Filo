package red.filo.app.aree.riquadro

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.layout.SubcomposeLayout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import java.time.Instant
import java.time.ZoneId
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import red.filo.app.comune.InCalendario
import red.filo.app.comune.componenti.LocalSfondoScuro
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.componenti.premibile
import red.filo.app.comune.componenti.sulloSfondo
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.RiquadroInCasa.Dove
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.tornaLaRete

/** In casa: si tocca, si tiene premuto e si trascina. */
@Composable
internal fun RiquadroVivo(riquadri: Riquadri, modifier: Modifier) {
    val stato by riquadri.stato.collectAsState()
    val d = stato.descrizione ?: return
    val dove by riquadri.dove.collectAsState()
    val i = istante(riquadri, d)
    val scritto = d.parti.flatMap { p -> scrittoDi(p.cosa, i) }.joinToString("\n")
    val ambito = riquadri.servizi.ambito
    val navigazione = riquadri.servizi.navigazione
    fun menu(cosa: Cosa?) = Menu(
        d.nome, cosa?.let(::daDove),
        listOf(VoceDiMenu("Cambia") { navigazione.apri(MettiRiquadro.SCHERMATA, d.inJson().toString()) }),
        cosa = riquadri.trascinabile(d, scritto),
        inFondo = listOf(VoceDiMenu("Togli") { ambito.launch { riquadri.togli() } }),
    )
    val sposta = if (dove == Dove.SOTTO) CustomAccessibilityAction("Sposta sopra la riga") { riquadri.sposta(Dove.SOPRA); true } else CustomAccessibilityAction("Sposta sotto la riga") { riquadri.sposta(Dove.SOTTO); true }
    DisegnoRiquadro(d, i, modifier.semantics { customActions = listOf(sposta) }, ::menu, { r, p, x -> riquadri.segna(r, p, x) }) { cosa, evento ->
        if (cosa is Cosa.Impegno && !i.calendario) ambito.launch { riquadri.servizi.permessi.chiedi(Permesso.CALENDARIO) } else riquadri.apri(cosa, evento)
    }
}

private fun scrittoDi(cosa: Cosa, i: Istante): List<String> =
    if (cosa is Cosa.Passi) cosa.passi.map { (if (it.fatto) "✓ " else "○ ") + it.testo } else parole(cosa, i).map { listOfNotNull(it.testo, it.sotto).joinToString(", ") }

/** Chi dà il numero: lo dice la pressione lunga, e la licenza del meteo vuole che si dica. */
private fun daDove(cosa: Cosa): String? = when (cosa) {
    is Cosa.Meteo -> "Meteo di MET Norway. Riceve solo la zona di ${cosa.citta}."
    is Cosa.Quotazione -> if (cosa.di in CRIPTO) "Prezzo di Coinbase, ogni dieci minuti." else "Cambio della Banca centrale europea, uno al giorno nei giorni di lavoro."
    is Cosa.Impegno -> "Viene dal calendario del telefono."
    else -> null
}

/** Ciò che cambia da solo, e solo finché si vede. */
@Composable
internal fun istante(riquadri: Riquadri, d: Descrizione): Istante {
    val cose = remember(d) { d.parti.map { it.cosa } }
    val fuori = remember(cose) { cose.filter { Fonti.chiave(it) != null } }
    val ciclo = LocalLifecycleOwner.current.lifecycle
    val contesto = LocalContext.current
    val finta = LocalInspectionMode.current
    val passo = if (cose.any { it is Cosa.Ora && it.secondi }) 1_000L else 60_000L
    val adesso by produceState(riquadri.adesso(), passo) {
        if (!finta) ciclo.repeatOnLifecycle(Lifecycle.State.STARTED) { while (true) { value = riquadri.adesso(); delay(passo - riquadri.adesso() % passo) } }
    }
    val dati by (if (fuori.isEmpty()) remember { mutableStateOf(emptyMap()) } else riquadri.fonti.dati.collectAsState())
    if (fuori.isNotEmpty() && !finta) LaunchedEffect(fuori) {
        ciclo.repeatOnLifecycle(Lifecycle.State.STARTED) {
            val rete = Channel<Unit>(Channel.CONFLATED)
            launch { tornaLaRete(contesto).collect(rete::send) }
            var tornata = false
            while (true) {
                riquadri.fonti.aggiorna(fuori, tornata)
                tornata = withTimeoutOrNull(riquadri.fonti.fraQuanto(fuori)) { rete.receive() } != null
            }
        }
    }
    var batteria by remember { mutableStateOf<Intent?>(null) }
    if (Cosa.Batteria in cose) LifecycleStartEffect(contesto) {
        val ascolto = object : BroadcastReceiver() { override fun onReceive(c: Context, i: Intent) { batteria = i } }
        batteria = contesto.registerReceiver(ascolto, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        onStopOrDispose { contesto.unregisterReceiver(ascolto) }
    }
    val calendario = cose.any { it is Cosa.Impegno }
    var siLegge by remember { mutableStateOf(!calendario || riquadri.calendario.siLegge()) }
    var eventi by remember { mutableStateOf<List<InCalendario>?>(null) }
    if (calendario) LaunchedEffect(d) {
        // Riletto ogni pochi minuti: un impegno aggiunto altrove arriva senza dover uscire dalla casa. Il permesso si dà in una finestra sopra la casa.
        ciclo.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                siLegge = riquadri.calendario.siLegge()
                val oggi = Instant.ofEpochMilli(riquadri.adesso()).atZone(ZoneId.systemDefault()).toLocalDate()
                if (siLegge) eventi = runCatching { riquadri.calendario.eventi(oggi, oggi.plusDays(GIORNI_GUARDATI)) }.getOrDefault(emptyList())
                delay(3 * Fonti.UN_MINUTO)
            }
        }
    }
    return Istante(
        adesso, dati, eventi, siLegge,
        batteria?.let { b -> b.getIntExtra(BatteryManager.EXTRA_LEVEL, -1).takeIf { it >= 0 }?.let { it * 100 / b.getIntExtra(BatteryManager.EXTRA_SCALE, 100).coerceAtLeast(1) } },
        batteria?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0).let { it != null && it != 0 },
    )
}

/** Quanto si rimpiccioliscono i caratteri, un gradino per volta, prima di cedere il posto. */
private val GRADINI = listOf(1f, 0.8f, 0.6f)

/**
 * Il riquadro nello spazio che ha: se è troppo alto rimpicciolisce, e se non ci sta nemmeno così non c'è. [menu], [segna] e
 * [tocca] nulli: si guarda soltanto.
 */
@Composable
internal fun DisegnoRiquadro(d: Descrizione, i: Istante, modifier: Modifier = Modifier, menu: ((Cosa?) -> Menu)? = null, segna: ((Int, Int, Int) -> Unit)? = null, tocca: ((Cosa, Long?) -> Unit)? = null) {
    SubcomposeLayout(modifier) { spazio ->
        for (scala in GRADINI) {
            val cosa = subcompose(scala) { Corpo(d, i, scala, menu, segna, tocca) }.single().measure(Constraints(minWidth = spazio.minWidth, maxWidth = spazio.maxWidth))
            if (cosa.height <= spazio.maxHeight) return@SubcomposeLayout layout(cosa.width, cosa.height) { cosa.place(0, 0) }
        }
        layout(spazio.minWidth, 0) {}
    }
}

@Composable
private fun Corpo(d: Descrizione, i: Istante, scala: Float, menu: ((Cosa?) -> Menu)?, segna: ((Int, Int, Int) -> Unit)?, tocca: ((Cosa, Long?) -> Unit)?) {
    val forma = RoundedCornerShape(Tema.raggio)
    val chiaro = LocalSfondoScuro.current?.not() ?: !androidx.compose.foundation.isSystemInDarkTheme()
    val fondo = when (d.fondo) {
        Fondo.NESSUNO -> Modifier
        Fondo.VELO -> Modifier.background((if (chiaro) Color.White else Color.Black).copy(alpha = 0.35f), forma)
        Fondo.BORDO -> Modifier.border(1.dp, Tema.testo.sulloSfondo().color.copy(alpha = 0.5f), forma)
    }
    val tutto = if (menu == null) Modifier else Modifier.premibile(menu(null), alTocco = null)
    Column(
        Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp).clip(forma).then(fondo).then(tutto).padding(vertical = 4.dp),
        horizontalAlignment = when (d.lato) { Lato.CENTRO -> Alignment.CenterHorizontally; Lato.DESTRA -> Alignment.End; else -> Alignment.Start },
    ) {
        d.righe.forEachIndexed { r, riga ->
            FlowRow(
                Modifier.fillMaxWidth(),
                horizontalArrangement = when (d.lato) { Lato.SINISTRA -> Arrangement.Start; Lato.CENTRO -> Arrangement.Center; Lato.DESTRA -> Arrangement.End; Lato.SPARSO -> Arrangement.SpaceBetween },
                itemVerticalAlignment = Alignment.CenterVertically,
            ) {
                riga.forEachIndexed { p, parte ->
                    val cosa = parte.cosa
                    if (cosa is Cosa.Passi) cosa.passi.forEachIndexed { x, passo ->
                        Pezzo(Detto((if (passo.fatto) "✓  " else "○  ") + passo.testo), parte, scala, d.lato, menu?.invoke(cosa), fatto = passo.fatto, intero = true, alTocco = segna?.let { { it(r, p, x) } })
                    } else parole(cosa, i).forEach { detto ->
                        val fermo = cosa is Cosa.Testo || cosa is Cosa.Conto
                        Pezzo(detto, parte, scala, d.lato, menu?.invoke(cosa), intero = cosa is Cosa.Impegno && cosa.quanti > 1, alTocco = tocca?.takeIf { !fermo }?.let { { it(cosa, detto.evento) } })
                    }
                }
            }
        }
    }
}

/** Una parte, o una delle righe di una parte. [intero]: prende la riga tutta per sé. [fatto] nullo: non è un passo. */
@Composable
private fun Pezzo(detto: Detto, parte: Parte, scala: Float, lato: Lato, menu: Menu?, fatto: Boolean? = null, intero: Boolean = false, alTocco: (() -> Unit)?) {
    val stile = Tema.testo.sulloSfondo().let { s ->
        val accento = Tema.accento
        // L'accento di Filo su una foto si perde: si avvicina al colore che lì si legge.
        val colore = when (parte.colore) { Colore.TESTO -> s.color; Colore.TENUE -> s.color.copy(alpha = 0.75f); Colore.ACCENTO -> if (LocalSfondoScuro.current == null) accento else lerp(accento, s.color, 0.4f) }
        val misura = parte.misura.sp * scala
        s.copy(color = if (fatto == true) colore.copy(alpha = 0.6f) else colore, fontSize = misura.sp, lineHeight = (misura * 1.25f).sp, fontWeight = if (parte.misura == Misura.ENORME) FontWeight.Light else null, textDecoration = if (fatto == true) TextDecoration.LineThrough else null, textAlign = allineato(lato))
    }
    // La pressione lunga dice chi dà il dato: se il testo è tagliato, prima lo dice intero.
    var tagliato by remember(detto) { mutableStateOf(false) }
    val suo = if (menu != null && tagliato) menu.copy(spiegazione = listOfNotNull(detto.testo, detto.sotto, menu.spiegazione).joinToString("\n")) else menu
    Column(
        (if (intero) Modifier.fillMaxWidth() else Modifier)
            .then(if (suo == null && alTocco == null) Modifier else Modifier.clip(RoundedCornerShape(Tema.raggio)).premibile(suo, alTocco))
            .then(if (fatto == null) Modifier else Modifier.semantics { stateDescription = if (fatto) "Fatto" else "Da fare" })
            .heightIn(min = Tema.polpastrello).widthIn(min = Tema.polpastrello).padding(horizontal = 8.dp, vertical = 2.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = when (lato) { Lato.CENTRO -> Alignment.CenterHorizontally; Lato.DESTRA -> Alignment.End; else -> Alignment.Start },
    ) {
        if (parte.cosa is Cosa.Testo || parte.cosa is Cosa.Passi || parte.cosa is Cosa.Impegno) {
            BasicText(detto.testo, style = stile, maxLines = if (parte.cosa is Cosa.Testo) RIGHE_DI_UN_TESTO else 2, overflow = TextOverflow.Ellipsis, onTextLayout = { tagliato = it.hasVisualOverflow })
        } else Numero(detto.testo, stile)
        if (detto.sotto != null) {
            BasicText(detto.sotto, style = stile.copy(color = stile.color.copy(alpha = 0.8f), fontSize = (SOTTO * scala).sp, lineHeight = (SOTTO * 1.3f * scala).sp, fontWeight = null), maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

private const val SOTTO = 14
private const val RIGHE_DI_UN_TESTO = 6

private fun allineato(lato: Lato) = when (lato) { Lato.CENTRO -> TextAlign.Center; Lato.DESTRA -> TextAlign.End; else -> TextAlign.Start }

/** Un'ora o un prezzo a capo non si leggono: coi caratteri del telefono al massimo si stringono quanto basta alla riga. */
@Composable
private fun Numero(testo: String, stile: TextStyle) {
    val misuratore = rememberTextMeasurer()
    SubcomposeLayout { spazio ->
        val largo = misuratore.measure(testo, stile, softWrap = false, maxLines = 1).size.width
        val adatto = if (largo <= spazio.maxWidth) stile else (spazio.maxWidth.toFloat() / largo * 0.98f).let { stile.copy(fontSize = stile.fontSize * it, lineHeight = stile.lineHeight * it) }
        val cosa = subcompose(Unit) { BasicText(testo, style = adatto, softWrap = false, maxLines = 1) }.single().measure(spazio.copy(minWidth = 0, minHeight = 0))
        layout(cosa.width, cosa.height) { cosa.place(0, 0) }
    }
}
