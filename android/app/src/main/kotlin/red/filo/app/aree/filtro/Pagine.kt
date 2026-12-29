package red.filo.app.aree.filtro

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaFonte
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.archivio.RigaNotifica.Giudizio
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.RispostaAllaCorrezione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.PassoDiAvvio.Quale
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.parola
import red.filo.app.comune.nelFilo

private val ORA = DateTimeFormatter.ofPattern("H:mm")
private fun ora(quando: Long) = ORA.format(Instant.ofEpochMilli(quando).atZone(ZoneId.systemDefault()))

/** Ciò che manca per lavorare: la chiave, o il permesso di leggere le notifiche. Porta la strada che c'è già per quel passo. */
@Composable
private fun passoCheManca(servizi: Servizi) = remember(servizi) {
    val passi = servizi.aree.vociDiPagina.mapNotNull { it.passo }.filter { it.quale == Quale.CHIAVE || it.quale == Quale.NOTIFICHE }
    combine(passi.map { it.fatto }) { fatti -> passi.filterIndexed { i, _ -> !fatti[i] } }
}.let { flusso -> produceState<List<red.filo.app.comune.contratti.PassoDiAvvio>?>(if (servizi.aree.vociDiPagina.none { it.passo != null }) emptyList() else null, flusso) { flusso.collect { value = it } } }

@Composable
fun Consenso(servizi: Servizi) {
    val manca by passoCheManca(servizi)
    val alGiorno by produceState<Int?>(null) { servizi.aree.registroNotifiche?.alGiorno?.collect { value = it } }
    val modello = servizi.modello.offerti.find { it.id == servizi.impostazioni.leggi(Filtro.MODELLO) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        val passi = manca ?: return@Column
        RigaDiTesto(Filtro.TITOLO, alTocco = null)
        if (passi.isNotEmpty()) {
            passi.sortedByDescending { it.quale }.forEach { passo ->
                val testo by passo.testo.collectAsState("")
                val ambito = rememberCoroutineScope()
                if (testo.isNotEmpty()) RigaDiTesto(testo, comando = true, intera = true) { ambito.launch { passo.alTocco() } }
            }
        } else FraseDiConsenso(servizi, alGiorno, Filtro.costoDetto(alGiorno, modello))
    }
}

/** Prima cosa esce e verso chi, poi cosa resta, poi il costo e cosa non può promettere. */
fun fraseDiConsenso(alGiorno: Int?, costo: String): String =
    "Per decidere, Filo manda ad Anthropic il nome dell'app, chi scrive e il testo delle notifiche, comprese quelle di chi ti scrive. Banche, salute e codici restano sul telefono.\n\n" +
        (if (alGiorno == null) "Quanto costa lo so dopo un giorno intero di notifiche: $costo." else "Con le tue $alGiorno notifiche al giorno costa $costo.") +
        "\n\nOgni fonte suona ancora la prima volta. Dopo, a volte sentirai l'inizio del suono, e un messaggio che conta può suonare con qualche secondo di ritardo."

@Composable
internal fun FraseDiConsenso(servizi: Servizi, alGiorno: Int?, costo: String) {
    val ambito = rememberCoroutineScope()
    var rifiutato by remember { mutableStateOf(false) }
    MessaggioDelFilo(CosaNelFilo.Risposta(fraseDiConsenso(alGiorno, costo), finita = true))
    RigaDiTesto("Guarda prima", sotto = "Manda solo quelle di ieri, e non toglie il suono a niente", comando = true) {
        Filtro.di(servizi).guarda.comincia()
        servizi.navigazione.apri(Filtro.GUARDA)
    }
    RigaDiTesto("Accendi", sotto = if (rifiutato) "Mi serve poterti mandare avvisi: con quelli faccio suonare ciò che conta" else null, comando = true, intera = true) {
        ambito.launch { if (Filtro.accendi(servizi)) servizi.navigazione.indietro() else rifiutato = true }
    }
}

@Composable
fun CosaAvreiFatto(servizi: Servizi) {
    val guarda = Filtro.di(servizi).guarda
    LaunchedEffect(guarda) { guarda.riprendi() }
    val vista by guarda.vista.collectAsState()
    val v = vista ?: return
    val righe by produceState<List<RigaNotifica>>(emptyList(), v.giorno) { servizi.archivio.notifiche().delGiorno(v.giorno).collect { value = it } }
    ElencoGuardato(servizi, v, righe)
}

/** Prima quelle che avrebbero taciuto, dalla più recente. L'ordine non cambia mentre si legge. */
@Composable
internal fun ElencoGuardato(servizi: Servizi, vista: Guarda.Vista, righe: List<RigaNotifica>) {
    val ambito = rememberCoroutineScope()
    val esiti = vista.esiti
    val acceso by servizi.impostazioni.flusso(Filtro.ACCESO).collectAsState(servizi.impostazioni.leggi(Filtro.ACCESO))
    Column(Modifier.fillMaxSize()) {
        when {
            vista.errore != null -> MessaggioDelFilo(
                CosaNelFilo.Azione("Non sono riuscito a guardarle tutte, sono ${vista.fatte} di ${vista.totale}. ${vista.errore.frase}", seguiti = listOf(Seguito("Riprova", "", ""))),
                alSeguito = { Filtro.di(servizi).guarda.comincia(LocalDate.parse(vista.giorno)) },
            )
            esiti == null -> RigaDiTesto("Guardo le notifiche di ieri", valore = "${vista.fatte} di ${vista.totale}", quanto = if (vista.totale == 0) 0f else vista.fatte.toFloat() / vista.totale, alTocco = null)
            else -> {
                RigaDiTesto(Guarda.frase(righe, esiti), intera = true, alTocco = null)
                if (!acceso) RigaDiTesto("Accendi", comando = true) { ambito.launch { if (!Filtro.accendi(servizi)) servizi.navigazione.apri(Filtro.CONSENSO) } }
            }
        }
        if (esiti != null) {
            val ordinate = remember(righe.size, esiti) { righe.sortedWith(compareBy<RigaNotifica> { esiti[it.id]?.esito == null || esiti[it.id]?.esito == Esito.SUONA }.thenByDescending { it.quando }) }
            LazyColumn(Modifier.weight(1f)) {
                items(ordinate, key = { it.id }) { riga ->
                    val d = esiti[riga.id]
                    val esito = d?.esito ?: Esito.SUONA
                    val come = when (esito) { Esito.SUONA -> "Avrebbe suonato"; Esito.SENZA_SUONO -> "Sarebbe arrivata senza suono"; Esito.DA_PARTE -> "L'avrei messa da parte" }
                    UnaNotifica(servizi, riga, esito, "$come${d?.perche?.let { ": $it" }.orEmpty()}")
                }
            }
        }
    }
}

/** Le stesse voci dell'elenco del giorno. A filtro spento il registro le segna soltanto: qui valgono da quando si accende. */
internal fun giudizi(servizi: Servizi, riga: RigaNotifica, detto: (Evento) -> Unit): List<VoceDiMenu> {
    val registro = servizi.aree.registroNotifiche ?: return emptyList()
    if (riga.riservata != null || riga.coperta) return emptyList()
    return listOf("Doveva suonare" to Giudizio.DOVEVA_SUONARE, "Non doveva suonare" to Giudizio.NON_DOVEVA_SUONARE).map { (testo, giudizio) ->
        VoceDiMenu(testo) {
            servizi.ambito.launch {
                val evento = registro.giudica(riga.id, giudizio)
                    ?: if (servizi.impostazioni.leggi(Filtro.ACCESO)) null else servizi.archivio.notifiche().leggi(riga.id)?.let { Filtro.di(servizi).motore.fonti.corretta(it) }
                evento?.let(detto)
            }
        }
    }
}

/** Una notifica col suo esito. Con i caratteri ingranditi l'esito va sotto, o al testo resterebbe una colonna stretta. */
@Composable
private fun UnaNotifica(servizi: Servizi, riga: RigaNotifica, esito: Esito?, perche: String?) {
    val registro = servizi.aree.registroNotifiche
    val ambito = rememberCoroutineScope()
    var detta by remember(riga.id) { mutableStateOf<Evento?>(null) }
    var nonAperta by remember(riga.id) { mutableStateOf(false) }
    val grande = LocalDensity.current.fontScale >= 1.5f
    val testo = registro?.inUnaRiga(riga) ?: riga.testo.orEmpty()
    Column {
        RigaDiTesto(
            testo, valore = esito?.parola?.takeIf { !grande },
            sotto = if (nonAperta) "Non riesco ad aprirla: forse la sua app non c'è più" else listOfNotNull(esito?.parola?.takeIf { grande }, riga.app?.takeIf { it !in testo }, ora(riga.quando).takeIf { it !in testo }).joinToString(" · ").ifEmpty { null },
            menu = Menu(riga.app ?: riga.pacchetto, listOfNotNull(perche, registro?.perIntero(riga)).joinToString("\n"), giudizi(servizi, riga) { detta = it } + Filtro.di(servizi).motore.correzioni(riga) { detta = it }),
        ) { ambito.launch { nonAperta = registro?.apri(riga) != true } }
        detta?.let { RispostaAllaCorrezione(servizi, it) }
    }
}

/** Le fonti che adesso non suonano da sé; con [giorno], quelle zittite allora. Una rimessa resta al suo posto, con «Annulla». */
@Composable
fun Zittite(servizi: Servizi, giorno: String?) {
    val fonti by produceState<List<RigaFonte>?>(null, giorno) {
        value = servizi.archivio.fonti().tutte().first().filter { f ->
            if (giorno == null) f.muta(System.currentTimeMillis()) else f.zittitaIl?.let { Instant.ofEpochMilli(it).atZone(ZoneId.systemDefault()).toLocalDate().toString() } == giorno
        }.sortedByDescending { it.zittitaIl ?: it.cambiata }
    }
    fonti?.let { ElencoZittite(servizi, it) }
}

@Composable
internal fun ElencoZittite(servizi: Servizi, fonti: List<RigaFonte>) {
    val registro = Filtro.di(servizi).motore.fonti
    val ambito = rememberCoroutineScope()
    Column(Modifier.fillMaxSize()) {
        MessaggioDelFilo(CosaNelFilo.Nota(if (fonti.isEmpty()) "Non ho tolto il suono a nessuno" else "Suonano solo per ciò che conta"))
        LazyColumn(Modifier.weight(1f)) {
            items(fonti, key = { it.id }) { fonte ->
                var detta by remember { mutableStateOf<Evento?>(null) }
                val fatta = detta
                if (fatta != null) return@items RispostaAllaCorrezione(servizi, fatta)
                val riga = remember(fonte) { registro.diUna(fonte, fonte.detta + fonte.parole?.let { ": suona solo se $it" }.orEmpty() + fonte.scade?.let { ", " + Fonti.finoA(it) }.orEmpty()) }
                MessaggioDelFilo(riga, stato = fonte.perche, alSeguito = { seguito ->
                    val azione = servizi.aree.azioni.find { it.nome == seguito.azione }
                    ambito.launch {
                        val esito = azione?.esegui(JSONObject(seguito.argomenti)) ?: return@launch
                        if (!seguito.resta) detta = servizi.filo.aggiungi(esito.nelFilo(azione.nome, null))
                    }
                })
            }
        }
    }
}

/** Le notifiche di una fonte, dalla più recente. */
@Composable
fun DiUnaFonte(servizi: Servizi, id: String?) {
    val viste by produceState<Pair<RigaFonte, List<RigaNotifica>>?>(null, id) {
        val fonte = id?.toLongOrNull()?.let { servizi.archivio.fonti().leggi(it) } ?: return@produceState
        value = fonte to servizi.archivio.notifiche().ultimeDi(fonte.pacchetto, 1_000).filter { r -> r.riservata == null && fonte.chiave in fontiDi(r).map(Fonte::chiave) }
    }
    val (fonte, righe) = viste ?: return
    Column(Modifier.fillMaxSize()) {
        MessaggioDelFilo(CosaNelFilo.Nota(fonte.detta))
        LazyColumn(Modifier.weight(1f)) { items(righe, key = { it.id }) { UnaNotifica(servizi, it, it.esito ?: Esito.SUONA.takeIf { _ -> it.suonata == true }, null) } }
    }
}
