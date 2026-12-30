package red.filo.app.aree.riflessione

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaImparata
import red.filo.app.comune.archivio.RigaImparata.Con
import red.filo.app.comune.archivio.RigaNotte
import red.filo.app.comune.archivio.Spesa
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.RIMETTI
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.inTesta
import red.filo.app.comune.scritta

internal const val SCHERMATA_COSE = "riflessione.cose"
internal const val SCHERMATA_PERCHE = "riflessione.perche"

/** Ciò che si legge su una riga dell'elenco: una cosa sola, o tutte le parole preparate per un'app. */
internal class Insieme(val righe: List<RigaImparata>) {
    val chiave = righe.first().quale.joinToString("\n")
    val app = righe.first().run { cercata == null && suona == null }
    val annullato = righe.all { it.annullata }
    val frase = if (!app || righe.size == 1) righe.first().frase else "${righe.first().nome}: ${righe.filter { it.annullata == annullato }.joinToString { it.testo }}"
}

/** Prima le parole che si erano cercate, poi le preferenze, e una riga per app. */
internal fun List<RigaImparata>.insiemi(): List<Insieme> {
    val (app, altre) = partition { it.cercata == null && it.suona == null }
    return altre.sortedBy { it.suona != null }.map { Insieme(listOf(it)) } + app.groupBy { it.fonte to it.chiave }.values.map(::Insieme)
}

/** Le cose imparate in una notte, o tutte se [giorno] è nullo. */
@Composable
internal fun CoseImparate(servizi: Servizi, giorno: String?) {
    val righe by remember(giorno) { servizi.archivio.riflessione().run { if (giorno == null) imparate() else diNotte(giorno) } }.collectAsState(null)
    righe?.let { Elenco(servizi, giorno, it.insiemi()) }
}

@Composable
internal fun Elenco(servizi: Servizi, giorno: String?, insiemi: List<Insieme>) {
    // In fondo quelle già annullate quando si è entrati: annullarne una adesso non la sposta da sotto il dito.
    val inFondo = remember { insiemi.filter { giorno == null && it.annullato }.mapTo(HashSet()) { it.chiave } }
    val argomenti = remember { Argomento.tutti(servizi.contesto) }
    val spenti = remember { mutableStateListOf<String>() }
    val accesi by remember { servizi.argomentiAccesi(argomenti).map { a -> a.map { it.nome } } }.collectAsState(argomenti.map { it.nome })
    Column(Modifier.fillMaxSize()) {
        val vuoto = if (giorno == null) "Ciò che imparo di notte lo trovi qui" else "Quello che avevo imparato quella notte l'ho rivisto dopo"
        MessaggioDelFilo(CosaNelFilo.Nota(when { insiemi.isEmpty() -> vuoto; giorno == null -> "Cose imparate di notte"; else -> "${giornoInTesta(giorno)} ho imparato" }))
        LazyColumn(Modifier.weight(1f)) {
            items(insiemi.sortedBy { it.chiave in inFondo }, key = { it.chiave }) { insieme ->
                val suo = argomenti.find { it.nome == insieme.righe.first().argomento }
                Column {
                    Imparata(servizi, insieme, suo) { suo?.let { servizi.accendi(false, it.nome); spenti += insieme.chiave } }
                    if (insieme.chiave in spenti && suo != null && suo.nome !in accesi) {
                        MessaggioDelFilo(CosaNelFilo.Azione(suo.spento, Disfa("", "", RIMETTI)), alAnnulla = { servizi.accendi(true, suo.nome); spenti -= insieme.chiave })
                    }
                }
            }
        }
    }
}

@Composable
private fun Imparata(servizi: Servizi, insieme: Insieme, argomento: Argomento?, smetti: () -> Unit) {
    var aperto by rememberSaveable { mutableStateOf(false) }
    val siApre = insieme.righe.size > 1
    Riga(servizi, insieme.righe, insieme.frase, insieme.annullato, argomento, smetti, if (siApre) ({ aperto = !aperto }) else null)
    if (siApre && aperto) insieme.righe.forEach { r -> Riga(servizi, listOf(r), r.frase, r.annullata, argomento, smetti, null, Modifier.padding(start = 16.dp)) }
}

@Composable
private fun Riga(
    servizi: Servizi, righe: List<RigaImparata>, frase: String, annullata: Boolean, argomento: Argomento?, smetti: () -> Unit, alTocco: (() -> Unit)?, modifier: Modifier = Modifier,
) {
    val ambiente = LocalAmbiente.current
    var dove by remember { mutableStateOf(Rect.Zero) }
    // Non con la schermata: uscendo subito dopo il tocco, la parola resterebbe a metà fra i due stati.
    // Una lambda, non `::cambia`: due riferimenti a una funzione locale sono uguali anche se vedono righe diverse, e «Rimetti» annullerebbe di nuovo.
    val con = if (righe.size == 1) Con.DA_SOLA else Con.LA_SUA_APP
    val cambia = { servizi.ambito.launch { servizi.annulla(if (annullata) righe.daRimettere(con) else righe, !annullata, con) }; Unit }
    val primaTrovava = righe.singleOrNull()?.takeIf { it.annullata && it.pesoPrima != null }
    MessaggioDelFilo(
        CosaNelFilo.Azione(frase, Disfa("", ""), annullata),
        modifier.onGloballyPositioned { dove = it.boundsInRoot() },
        annulla = if (annullata) RIMETTI else null,
        menu = Menu(
            frase,
            voci = listOfNotNull(
                VoceDiMenu(if (annullata) RIMETTI else Disfa.ANNULLA, cambia),
                primaTrovava?.let { VoceDiMenu("Togli la parola") { servizi.ambito.launch { servizi.dimentica(it) } } },
                VoceDiMenu("Perché") { ambiente.apri(Menu(frase, righe.perche()), dove) },
                argomento?.let { VoceDiMenu(NON_FARLO_PIU, smetti) },
            ),
            cosa = CosaTrascinabile(frase, Allegato.Testo(frase)),
        ),
        alAnnulla = cambia,
        alTocco = alTocco,
    )
}

private fun List<RigaImparata>.perche(): String {
    val prima = first()
    val dove = when {
        prima.suona != null -> "Viene da una notifica che hai corretto: ${prima.nome}."
        prima.cercata != null -> "Avevi cercato «${prima.cercata}» senza arrivare a niente."
        else -> "Sono le parole con cui la cercherebbe chi non ne ricorda il nome."
    }
    return listOfNotNull(dove, prima.perche).joinToString(" ")
}

private fun giornoInTesta(giorno: String): String = runCatching { LocalDate.parse(giorno) }.getOrNull().let {
    when {
        it == null -> "Di notte"
        it == LocalDate.now() -> "Stanotte"
        else -> "${it.inTesta()}, di notte,"
    }
}

/** Cosa ho letto quella notte, come ho deciso e quanto è costata. */
@Composable
internal fun PercheDiNotte(servizi: Servizi, giorno: String) {
    val notte by produceState<RigaNotte?>(null) { value = servizi.archivio.riflessione().notte(giorno) }
    val costo by produceState<Spesa?>(null) { value = servizi.spesaDellaNotte(giorno).first() }
    notte?.let { Perche(it, costo) }
}

@Composable
internal fun Perche(notte: RigaNotte, costo: Spesa?) = Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
    fun conta(quante: Int, una: String, tante: String) = when (quante) { 0 -> null; 1 -> una; else -> "$quante $tante" }
    val lette = listOfNotNull(
        conta(notte.ricerche, "una ricerca che non aveva portato a niente", "ricerche che non avevano portato a niente"),
        conta(notte.app, "il nome di un'app", "nomi di app"),
        conta(notte.correzioni, "una notifica che avevi corretto", "notifiche che avevi corretto"),
    )
    listOfNotNull(
        "${giornoInTesta(notte.giorno)} ho riletto ${lette.joinToString(" e ")}.",
        "Delle ricerche ho guardato cosa hai aperto subito dopo.".takeIf { notte.ricerche > 0 },
        "Il nome vero e ciò che scegli tu vengono sempre prima di una parola imparata così.".takeIf { notte.ricerche + notte.app > 0 },
        "Dove una tua correzione dice altro, vale la tua.".takeIf { notte.correzioni > 0 },
        // Una notte che ha letto qualcosa costa sempre: zero vuol dire che non l'ha pagata lui.
        "Quella notte è costata ${costo?.scritta ?: "–"}.".takeIf { costo?.microdollari != 0L },
    ).forEach { MessaggioDelFilo(CosaNelFilo.Nota(it)) }
}
