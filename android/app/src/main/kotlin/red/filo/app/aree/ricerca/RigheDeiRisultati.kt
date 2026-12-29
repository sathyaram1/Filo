package red.filo.app.aree.ricerca

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.componenti.sulloSfondo
import red.filo.app.comune.contratti.CHIEDI_A_FILO
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.RigaInPiu
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.Trovatore
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.comune.contratti.nomeBreve
import red.filo.app.comune.piena

private const val TUTTE_LE_APP = "Tutte le app"
private const val FRASI_VICINE = 3

/** Cosa succede toccando le righe. */
class Comandi(
    val apri: (VoceDiRicerca) -> Unit = {},
    val chiedi: () -> Unit = {},
    val menuDiChiedi: Flow<Menu?> = flowOf(null),
    val tutteLeApp: () -> Unit = {},
    val riprendi: (Bozza.Contenuto) -> Unit = {},
    val togliFrase: (Bozza.Contenuto) -> Unit = {},
    val cercaFraLePersone: () -> Unit = {},
    val nonCercareFraLePersone: () -> Unit = {},
    /** Il menu di una voce; con [apriAltro] ne apre un secondo nello stesso posto. */
    val menu: (voce: VoceDiRicerca, nascosta: Boolean, apriAltro: (Menu) -> Unit) -> Menu = { voce, _, _ -> Menu(voce.nome) },
    val icona: @Composable (VoceDiRicerca) -> Painter = { immagine(it) },
    val segui: (RigaInPiu) -> Unit = {},
    /** Chi ha trovato la voce, se non viene dalla tabella: il menu e l'icona li sa lui. */
    val delTrovatore: (VoceDiRicerca) -> Trovatore? = { null },
)

@Composable
fun RigheDeiRisultati(cercatore: Cercatore, modifier: Modifier = Modifier) {
    val righe by cercatore.righe.collectAsState()
    val chiuse by cercatore.chiuse.collectAsState()
    val fuoco = LocalFocusManager.current
    val alPrimo = remember { cercatore.chiuse.value }
    LaunchedEffect(chiuse) { if (chiuse != alPrimo) fuoco.clearFocus() }
    // Con la tastiera aperta il primo «indietro» chiude lei: qui arriva il secondo.
    BackHandler { cercatore.mettiDaParte(); fuoco.clearFocus() }
    val contesto = LocalContext.current
    Elenco(righe, remember(cercatore) { cercatore.comandi(contesto) }, modifier)
}

/** Dal basso: prima ciò che sta fermo («Chiedi a Filo», «Tutte le app»), poi il resto, che scorre. */
@Composable
fun Elenco(righe: Righe, comandi: Comandi, modifier: Modifier = Modifier) {
    val lista = rememberLazyListState()
    // Con le chiavi la lista terrebbe ferma la riga di prima, e la migliore resterebbe nascosta in fondo.
    val visto = remember { arrayOf<Any?>(null) }
    SideEffect { if (visto[0] != righe.contenuto) { visto[0] = righe.contenuto; lista.requestScrollToItem(0) } }
    val scritto = righe.contenuto.piena
    val accesa = righe.accesa

    Column(modifier) {
        LazyColumn(Modifier.weight(1f, fill = false), lista, reverseLayout = true) {
            items(righe.mosse) { RigaDelTrovatore(comandi, it.riga, accesa = it === righe.mossa) }
            if (scritto) {
                items(righe.sotto) { RigaDelTrovatore(comandi, it) }
                if (righe.proponiPersone) item("persone") { CercaFraLePersone(comandi) }
                items(righe.prima, { it.voce.id }) { RigaDiUnaVoce(comandi, it.voce, accesa = it.voce === accesa, nascosta = it.nascosta) }
                items(righe.trovate.voci, { it.id }) { RigaDiUnaVoce(comandi, it, accesa = it === accesa) }
                items(righe.sopra) { RigaDelTrovatore(comandi, it) }
                items(righe.dopo, { it.voce.id }) { RigaDiUnaVoce(comandi, it.voce, nascosta = it.nascosta) }
            } else {
                // Le frasi più vecchie dopo le ultime cose usate, o a forza di lasciarne le spingerebbero via.
                items(righe.frasi.take(FRASI_VICINE)) { FraseLasciata(comandi, it) }
                items(righe.ultime, { it.id }) { RigaDiUnaVoce(comandi, it) }
                items(righe.frasi.drop(FRASI_VICINE)) { FraseLasciata(comandi, it) }
            }
        }
        if (scritto) {
            // Il costo che dice è quello della frase di adesso: cambia mentre si scrive.
            val menu by comandi.menuDiChiedi.collectAsState(null)
            RigaDiTesto(righe.luogo?.chiedi ?: CHIEDI_A_FILO, icona = segno(Segno.FILO), accesa = accesa == null && righe.mossa == null, menu = menu.takeIf { righe.luogo == null }, alTocco = comandi.chiedi)
        } else if (comandi.tutteLeApp != null && righe.luogo == null) {
            RigaDiTesto(TUTTE_LE_APP, icona = segno(Segno.GRIGLIA), alTocco = comandi.tutteLeApp)
        }
    }
}

@Composable
private fun CercaFraLePersone(comandi: Comandi) = RigaDiTesto(
    Permesso.PERSONE.motivo, icona = segno(Segno.PERSONA),
    menu = Menu(Permesso.PERSONE.motivo, "Per trovare le persone della tua rubrica serve il permesso di Android. La rubrica resta in questo telefono, e prima di chiederlo Filo dice cosa può uscire."),
    alVia = comandi.nonCercareFraLePersone, alTocco = comandi.cercaFraLePersone,
)

@Composable
private fun RigaDelTrovatore(comandi: Comandi, riga: RigaInPiu, accesa: Boolean = false) {
    if (riga.alTocco == null) {
        BasicText(riga.testo, Modifier.fillMaxWidth().padding(horizontal = Tema.margine, vertical = 8.dp), style = Tema.testoTenue.sulloSfondo())
    } else {
        // Dice cosa succede a chi la tocca: tagliata, un sì sarebbe al buio.
        RigaDiTesto(riga.testo, sotto = riga.dettaglio, icona = riga.icona?.invoke(), accesa = accesa, intera = true,menu = riga.menu, alVia = riga.alVia) { comandi.segui(riga) }
    }
}

@Composable
private fun FraseLasciata(comandi: Comandi, frase: Bozza.Contenuto) {
    val contesto = LocalContext.current
    val testo = frase.testo.trim().ifEmpty { frase.allegati.joinToString { it.nomeBreve } }
    val menu = Menu(testo, voci = listOf(VoceDiMenu("Copia") { contesto.copia(testo) }, VoceDiMenu("Togli") { comandi.togliFrase(frase) }))
    RigaDiTesto(testo, icona = segno(Segno.MATITA), menu = menu) { comandi.riprendi(frase) }
}

@Composable
private fun RigaDiUnaVoce(comandi: Comandi, voce: VoceDiRicerca, accesa: Boolean = false, nascosta: Boolean = false) {
    val ambiente = LocalAmbiente.current
    val dove = remember { arrayOf(Rect.Zero) }
    val trovatore = comandi.delTrovatore(voce)
    val menu = remember(voce, nascosta) { trovatore?.menu(voce) ?: comandi.menu(voce, nascosta) { ambiente.apri(it, dove[0]) } }
    RigaDiTesto(
        voce.nome, Modifier.onGloballyPositioned { dove[0] = it.boundsInRoot() },
        sotto = if (nascosta) listOfNotNull(voce.sottotitolo, "nascosto").joinToString(" · ") else voce.sottotitolo,
        icona = trovatore?.icona(voce) ?: comandi.icona(voce), accesa = accesa, menu = menu, nomeDiFile = voce.tipo == TipoDiVoce.FILE,
    ) { comandi.apri(voce) }
}
