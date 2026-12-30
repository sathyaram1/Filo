package red.filo.app.aree.perte

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.launch
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaRisposta
import red.filo.app.comune.archivio.RigaRisposta.Stato
import red.filo.app.comune.archivio.RigaRisposta.Tipo
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.RispostaAllaCorrezione
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.componenti.TestoToccato
import red.filo.app.comune.componenti.copia
import red.filo.app.comune.componenti.menuDellaBarra
import red.filo.app.comune.componenti.premibile
import red.filo.app.comune.componenti.siMandaVia
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Porta
import red.filo.app.comune.contratti.RIMETTI
import red.filo.app.comune.contratti.Strada
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.esegui
import red.filo.app.comune.pulito

/** L'elenco di chi aspetta. [argomento]: niente per adesso, un giorno, o [PerTe.DI] e una chat a cui portare. */
@Composable
fun ElencoPerTe(servizi: Servizi, argomento: String?) {
    val motore = remember(servizi) { PerTe.motore(servizi) }
    val giorno = remember(argomento) { argomento?.let { runCatching { LocalDate.parse(it) }.getOrNull() }?.toString() }
    val quadri: Flow<Quadro> = remember(giorno) { giorno?.let(motore::delGiorno) ?: motore.quadro.filterNotNull() }
    val vivo by quadri.collectAsState(if (giorno == null) motore.quadro.value else null)
    DisposableEffect(motore) { onDispose(motore::chiude) }
    // Si disegna quando si sa dove porta ogni tasto: comparsi dopo, sposterebbero le righe sotto il dito.
    val viste = remember(giorno) { mutableMapOf<Long, RigaNotifica>() }
    val strade = vivo?.let { v -> strade(servizi, remember(v) { v.conversazioni.forEach { viste[it.ultima.id] = it.ultima }; viste.values.toList() }, v) }
    ConLaBarra(servizi) {
        if (strade != null) vivo?.let { Elenco(servizi, motore, it, strade, diAdesso = giorno == null, porta = argomento?.takeIf { a -> a.startsWith(PerTe.DI) }?.removePrefix(PerTe.DI)) }
    }
}

/** Con la barra in fondo, dove si lascia un messaggio per dire cosa farne. Ciò che trova chi scrive copre l'elenco senza toglierlo: dopo, è dov'era. */
@Composable
internal fun ConLaBarra(servizi: Servizi, sopra: @Composable () -> Unit) {
    val risultati = servizi.aree.risultati
    val scritto by servizi.bozza.contenuto.collectAsState()
    val cerca = scritto.testo.isNotBlank()
    val fuoco = remember { FocusRequester() }
    var allegati by remember { mutableStateOf(scritto.allegati.size) }
    LaunchedEffect(scritto.allegati.size) {
        if (scritto.allegati.size > allegati) runCatching { fuoco.requestFocus() }
        allegati = scritto.allegati.size
    }
    var avviso by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(scritto) { if (!scritto.vuoto) avviso = null }
    Column(Modifier.fillMaxSize()) {
        Box(Modifier.weight(1f).fillMaxWidth()) {
            Box(if (cerca) Modifier.clearAndSetSemantics {} else Modifier) { sopra() }
            if (cerca) Box(Modifier.fillMaxSize().background(Tema.sfondo).pointerInput(Unit) {}, contentAlignment = Alignment.BottomStart) { risultati?.Righe(Modifier) }
        }
        avviso?.let { RigaDiTesto(it, alTocco = null) }
        Barra(
            servizi.bozza,
            alInvio = { risultati?.invio() },
            modifier = Modifier.padding(horizontal = 12.dp).padding(top = 4.dp, bottom = 8.dp),
            menu = menuDellaBarra(servizi, 0, { runCatching { fuoco.requestFocus() } }, { avviso = "Ciò che hai copiato non si apre" }),
            alFuoco = { risultati?.fuoco(it) },
            fuoco = fuoco,
            microfono = servizi.aree.microfono,
        )
    }
}

/** Cosa si è visto aprendo, e cosa si è fatto da allora. Ciò che arriva intanto non sposta niente: si aggiunge toccando «1 nuova». */
private class Vista(val quadro: Quadro, val daParte: List<RigaNotifica>) {
    val risposte = quadro.conversazioni.flatMapTo(mutableSetOf()) { c -> c.daVedere.map { it.id } }
    val righe = quadro.conversazioni.flatMapTo(mutableSetOf()) { c -> c.righe.map { it.id } }
    val messe = mutableStateMapOf<String, suspend () -> Unit>()
    val rifiutate = mutableStateListOf<Long>()
    val aperti = mutableStateListOf<String>()
    val capite = mutableStateMapOf<String, Evento>()
    val nonAperte = mutableStateListOf<String>()

    /** Il «Rispondi» appena toccato: nasce con la tastiera. */
    var siScrive by mutableStateOf<Long?>(null)
}

@Composable
internal fun Elenco(servizi: Servizi, motore: Motore, vivo: Quadro, strade: Map<Long, Strada>, diAdesso: Boolean, porta: String? = null, aperti: List<String> = emptyList()) {
    var giro by remember { mutableStateOf(0) }
    // Aprendo, il conto riparte da zero: le notifiche da parte già in vista vanno portate nel giro dopo.
    val viste = remember { mutableSetOf<RigaNotifica>() }
    val vista = remember(giro) {
        viste += vivo.daParte
        if (viste.isEmpty() && diAdesso) viste += motore.daParteDiOggi()
        Vista(vivo, viste.filter { it.id in vivo.ci }).also { it.aperti += aperti }
    }
    LaunchedEffect(vista) {
        motore.vede(vista.quadro.conversazioni.mapTo(mutableSetOf()) { it.base })
        if (diAdesso) motore.guarda()
    }
    val chat = vista.quadro.conversazioni
    val mucchi = remember(vista) { mucchi(vista.daParte) }
    val stato = rememberLazyListState(remember { chat.indexOfFirst { it.chiave == porta }.coerceAtLeast(0) })
    val nuove = vivo.conversazioni.count { c -> c.righe.none { it.id in vista.righe } && c.base !in chat.map { it.base } || c.daVedere.any { !it.sua && it.aperta && it.id !in vista.risposte } }

    LazyColumn(Modifier.fillMaxSize(), stato) {
        if (chat.isEmpty() && mucchi.isEmpty() && vista.quadro.cancellate.isEmpty() && nuove == 0) item("niente") { MessaggioDelFilo(CosaNelFilo.Nota("Non ti aspetta nessuno")) }
        items(chat, key = { it.chiave }) { UnaChat(servizi, motore, vista, it, vivo, strade[it.ultima.id]) }
        items(vista.quadro.cancellate, key = { "senza ${it.id}" }) { r ->
            Column(Modifier.padding(bottom = 16.dp)) {
                Testata(r.nome, r.app ?: r.pacchetto, null)
                BasicText("Messaggio cancellato", Modifier.padding(horizontal = Tema.margine), style = Tema.testoTenue)
                vivo.risposte.find { it.id == r.id }?.let { UnaRisposta(servizi, motore, vista, it, null, Strada(Porta.APP, siRisponde = false)) {} }
            }
        }
        if (mucchi.isNotEmpty()) item("da parte") { BasicText("Da parte", Modifier.padding(horizontal = Tema.margine, vertical = 8.dp), style = Tema.testoTenue) }
        mucchi.forEach { m ->
            item("mucchio ${m.chiave}") { RigaDiTesto(m.titolo, menu = menuDi(servizi, motore, vista, "mucchio ${m.chiave}", comeChat(m.righe.map { vivo.ci[it.id] ?: it }), rispondi = false)) { if (m.chiave in vista.aperti) vista.aperti -= m.chiave else vista.aperti += m.chiave } }
            vista.capite["mucchio ${m.chiave}"]?.let { item("capita ${m.chiave}") { RispostaAllaCorrezione(servizi, it) } }
            if (m.chiave in vista.aperti) items(m.righe, key = { "messa ${it.id}" }) { Messa(servizi, motore, vista, it, vivo) }
        }
        if (nuove > 0) item("nuove") { RigaDiTesto(if (nuove == 1) "1 nuova" else "$nuove nuove", comando = true) { giro++ } }
    }
}

/** Dove porta ognuna, riletto a ogni cambio: una notifica che sparisce cambia ciò che dicono i tasti. Nullo finché non si sa. */
@Composable
private fun strade(servizi: Servizi, righe: List<RigaNotifica>, vivo: Quadro): Map<Long, Strada>? {
    var strade by remember { mutableStateOf<Map<Long, Strada>?>(null) }
    LaunchedEffect(righe, vivo) { strade = servizi.aree.registroNotifiche?.strade(righe)?.let { s -> righe.map { it.id }.zip(s).toMap() }.orEmpty() }
    return strade
}

@Composable
private fun UnaChat(servizi: Servizi, motore: Motore, vista: Vista, chat: Conversazione, vivo: Quadro, strada: Strada?) {
    val ambito = rememberCoroutineScope()
    vista.messe[chat.chiave]?.let { rimetti ->
        return Rimessa("${chat.nome} è fra quelle da parte") { ambito.launch { rimetti(); vista.messe -= chat.chiave } }
    }
    val righe = chat.righe.mapNotNull { vivo.ci[it.id] }
    val adesso = vivo.conversazioni.find { c -> c.righe.any { r -> chat.righe.any { it.id == r.id } } } ?: vivo.conversazioni.find { it.base == chat.base }
    val arrivate = adesso?.righe.orEmpty().filter { r -> r.id > chat.ultima.id && r.id !in vista.righe }
    // Un messaggio corretto dice un'altra cosa: vale come uno nuovo.
    val corrette = righe.filter { r -> chat.righe.none { it.id == r.id && it.testo == r.testo } }.mapTo(mutableSetOf()) { it.id }
    val dopo = righe.filter { it.id in corrette } + arrivate
    val intera = (adesso ?: chat).let { if (righe.isEmpty() || it.righe.isEmpty()) chat else it }
    // Chi scrive o cancella intanto non sposta i tasti: sotto il dito ci sarebbe un altro «Manda».
    var alto by remember { mutableStateOf(0) }
    var altaTutta by remember { mutableStateOf(0) }
    val densita = LocalDensity.current
    Column(Modifier.padding(bottom = 16.dp).heightIn(min = with(densita) { (if (righe.isEmpty()) altaTutta else 0).toDp() }).onSizeChanged { if (righe.isNotEmpty()) altaTutta = it.height }) {
        Column(
            Modifier.siMandaVia(chat.chiave, "Metti da parte") { ambito.launch { vista.messe[chat.chiave] = motore.mettiDaParte(intera) } }
                .fillMaxWidth().heightIn(min = with(densita) { alto.toDp() }).onSizeChanged { alto = maxOf(alto, it.height) }.clip(RoundedCornerShape(Tema.raggio))
                .premibile(menuDi(servizi, motore, vista, chat.chiave, chat.copy(righe = righe.ifEmpty { chat.righe } + arrivate), rispondi = strada != null && strada.porta != Porta.NIENTE), alTocco = if (strada == null || strada.porta == Porta.NIENTE) null else ({ apri(servizi, vista, ambito, chat.chiave, chat.ultima) }))
                .padding(horizontal = Tema.margine, vertical = 8.dp),
        ) {
            val chi = if (chat.gruppo) nomi(chat.righe.mapNotNull { it.mittente?.pulito() }.distinct()).ifEmpty { chat.nome } else chat.nome
            Testata(chi, if (chat.gruppo && chi != chat.nome) "${chat.nome} · ${chat.app}" else chat.app, strada?.porta?.parola(chat.app), dentro = true)
            if (righe.isEmpty()) BasicText("Messaggio cancellato", style = Tema.testoTenue)
            else {
                val frase = (if (righe.size == chat.righe.size) chat else intera).frase?.pulito()
                AlSuoPosto(if (dopo.isEmpty()) frase ?: righe.first().parole(chat, chat.app) else "Ha scritto ancora: " + dopo.joinToString(" ") { it.parole(chat, chat.app) }, Tema.testo, cambiato = dopo.isNotEmpty())
                (if (frase == null) righe.drop(1) else righe).forEach { key(it.id) { AlSuoPosto(it.parole(chat, chat.app), if (frase == null) Tema.testo else Tema.testoTenue, cambiato = it.id in corrette) } }
            }
            if (chat.chiave in vista.nonAperte) BasicText("Non riesco ad aprire ${chat.app}", style = Tema.testoTenue)
        }
        vista.capite[chat.chiave]?.let { RispostaAllaCorrezione(servizi, it) }
        // Anche quelli arrivati dopo a cui si è già risposto: com'è finita si legge qui.
        val ids = chat.righe.mapTo(mutableSetOf()) { it.id } + arrivate.map { it.id } +
            vivo.ci.values.filter { r -> r.id > chat.ultima.id && r.chiave == chat.ultima.chiave && r.stessaChat(chat.ultima) }.map { it.id }
        vivo.risposte.filter { it.fino in ids && it.stato != Stato.NIENTE && (it.id in vista.risposte || it.sua) && (it.stato != Stato.RIFIUTATA || it.id in vista.rifiutate) }
            .sortedBy { it.id }.forEach { r -> UnaRisposta(servizi, motore, vista, r, intera, strada) { apri(servizi, vista, ambito, chat.chiave, chat.ultima) } }
    }
}

/** Un testo [cambiato] mentre si guarda prende le righe di quello che non vale più; intero, con gli altri, è nella pressione lunga. */
@Composable
private fun AlSuoPosto(testo: String, stile: TextStyle, cambiato: Boolean) {
    var linee by remember { mutableStateOf(1) }
    BasicText(testo, style = stile, minLines = if (cambiato) linee else 1, maxLines = if (cambiato) linee else RIGHE, overflow = TextOverflow.Ellipsis, onTextLayout = { if (!cambiato) linee = it.lineCount })
}

/** Chi, dove, e dove porta il tocco. Coi caratteri ingranditi l'ultima va sotto: accanto, al nome resterebbe una colonna stretta. */
@Composable
private fun Testata(chi: String, dove: String, porta: String?, dentro: Boolean = false) {
    val grande = LocalDensity.current.fontScale >= CARATTERI_GRANDI
    val tenue = Tema.testoTenue
    val nome = buildAnnotatedString {
        append(chi)
        addStyle(SpanStyle(fontWeight = FontWeight.Bold), 0, chi.length)
        append(" · $dove")
        addStyle(SpanStyle(color = tenue.color, fontSize = tenue.fontSize), chi.length, length)
    }
    val modo = if (dentro) Modifier else Modifier.padding(horizontal = Tema.margine)
    if (grande) Column(modo) { BasicText(nome, style = Tema.testo); if (porta != null) BasicText(porta, style = Tema.testoComando) }
    else Row(modo, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        BasicText(nome, Modifier.weight(1f), style = Tema.testo)
        if (porta != null) BasicText(porta, style = Tema.testoComando.copy(fontSize = tenue.fontSize))
    }
}

private fun Porta.parola(app: String) = when (this) { Porta.CHAT -> "Apri la chat"; Porta.APP -> "Apri $app"; Porta.NIENTE -> null }

/** Le parole vere, col nome di chi le ha scritte dove sono in tanti. Se l'app le ha tagliate lo si dice. */
private fun RigaNotifica.parole(chat: Conversazione, app: String): String {
    val detto = testo?.pulito().orEmpty().ifEmpty { titolo?.pulito()?.takeIf { it != chat.nome } ?: return "Senza testo" }
    val tagliato = detto.endsWith("…") || detto.endsWith("...")
    val chi = mittente?.pulito()?.takeIf { chat.gruppo && chat.righe.distinctBy { it.mittente }.size > 1 }
    return chi?.let { "$it: " }.orEmpty() + "«$detto»" + if (tagliato) " continua in $app" else ""
}

/** Una risposta, e com'è finita. Il tasto che la manda sta attaccato al testo, dentro [TestoToccato.Campo]. */
@Composable
private fun UnaRisposta(servizi: Servizi, motore: Motore, vista: Vista, r: RigaRisposta, chat: Conversazione?, strada: Strada?, controlla: () -> Unit) {
    val ambito = rememberCoroutineScope()
    val app = r.app ?: r.pacchetto
    if (r.stato == Stato.RIFIUTATA) return Rimessa("Risposta tolta") { ambito.launch { motore.rimettiRisposta(r); vista.rifiutate -= r.id } }
    if (!r.aperta) return Column(Modifier.fillMaxWidth().padding(start = 32.dp)) {
        BasicText(r.testo, Modifier.padding(horizontal = Tema.margine, vertical = 12.dp), style = Tema.testo.copy(fontWeight = FontWeight.SemiBold))
        val detto = when (r.stato) {
            Stato.IN_MANO -> "Lo sta mandando $app"
            Stato.MANDATA -> "Mandato alle ${ora(r.cambiata)}"
            Stato.AFFIDATA -> "Affidato a $app, non so se è partito · Controlla"
            Stato.COPIATA -> "preparato, il testo è copiato: incollalo"
            else -> "preparato"
        }
        if (r.stato == Stato.AFFIDATA) RigaDiTesto(detto, evidenza = "Controlla", intera = true, alTocco = controlla)
        else BasicText(detto, Modifier.padding(horizontal = Tema.margine, vertical = 4.dp), style = Tema.testoTenue)
    }
    val riscrive by motore.riscrive.collectAsState()
    val fallita = r.stato == Stato.NON_PARTITA
    val porta = if (strada == null || strada.porta == Porta.NIENTE && !strada.siRisponde) null else if (strada.siRisponde) "Manda a ${r.nome}" else "Apri $app col testo"
    val tasto = porta?.let { if (fallita) "Non è partito · Riprova" else it }
    val voci = if (chat == null || !motore.accese || !motore.siPuo(chat) || r.testo.isBlank()) emptyList() else Modo.entries.map { modo -> VoceDiMenu(modo.voce) { motore.riscrivi(chat, r, modo) } }
    val prima = listOfNotNull(r.prima?.let { VoceDiMenu("Torna a prima") { ambito.launch { motore.tornaAPrima(r) } } })
    val chi = r.modello?.let { m -> "Scritta da ${servizi.modello.offerti.find { it.id == m }?.nome ?: m}" } ?: "Scritta da te"
    TestoToccato.Campo(
        r.testo, versione = r.id to r.scritta, invito = "Scrivi a ${r.nome}",
        manda = tasto?.takeIf { strada?.siRisponde == true }, altrimenti = tasto?.takeIf { strada?.siRisponde == false },
        manca = { testo -> "Riempi i puntini, poi compare «Manda»".takeIf { r.manca && DA_RIEMPIRE in testo } },
        siScrive = vista.siScrive == r.id,
        menu = Menu(chi, voci = voci + prima),
        alVia = if (r.tipo == Tipo.TUA || fallita) null else ({ vista.rifiutate += r.id; ambito.launch { motore.rifiuta(r) } }),
        alCambio = { motore.scrive(r.id, it) },
        alAltrimenti = { motore.invio.prepara(r, it) },
        alManda = { motore.invio.manda(r, it) },
    )
    if (r.id in riscrive) BasicText(riscrive[r.id]?.frase ?: "La riscrivo", Modifier.padding(start = 32.dp + Tema.margine, end = Tema.margine, bottom = 4.dp), style = Tema.testoTenue)
}

@Composable
private fun Rimessa(detto: String, alRimetti: () -> Unit) = MessaggioDelFilo(CosaNelFilo.Azione(detto, Disfa("", "", RIMETTI)), alAnnulla = alRimetti)

/** Una messa da parte, dentro il suo mucchio aperto. */
@Composable
private fun Messa(servizi: Servizi, motore: Motore, vista: Vista, quale: RigaNotifica, vivo: Quadro) {
    val riga = vivo.ci[quale.id] ?: return
    val ambito = rememberCoroutineScope()
    val chiave = "messa ${riga.id}"
    val chat = remember(riga) { comeChat(listOf(riga)) }
    val strada = strade(servizi, remember(riga) { listOf(riga) }, vivo)?.get(riga.id)
    val porta = strada?.porta?.parola(chat.app)
    Column(Modifier.padding(start = 16.dp)) {
        RigaDiTesto(
            servizi.aree.registroNotifiche?.inUnaRiga(riga)?.pulito().orEmpty().removePrefix("${chat.nome}: "),
            sotto = listOfNotNull(ora(riga.quando), porta, "non riesco ad aprirla".takeIf { chiave in vista.nonAperte }).joinToString(" · "),
            menu = menuDi(servizi, motore, vista, chiave, chat, rispondi = porta != null && riga.nomeDellaChat != chat.app),
            alTocco = porta?.let { { apri(servizi, vista, ambito, chiave, riga) } },
        )
        vista.capite[chiave]?.let { RispostaAllaCorrezione(servizi, it) }
        vivo.risposte.filter { it.fino == riga.id && it.sua && it.stato != Stato.NIENTE }.forEach { UnaRisposta(servizi, motore, vista, it, chat, strada) { apri(servizi, vista, ambito, chiave, riga) } }
    }
}

private fun apri(servizi: Servizi, vista: Vista, ambito: CoroutineScope, chiave: String, riga: RigaNotifica) {
    ambito.launch { if (servizi.aree.registroNotifiche?.apri(riga) != true) vista.nonAperte += chiave }
}

private fun comeChat(righe: List<RigaNotifica>): Conversazione = righe.last().let { Conversazione(it.baseDellaChat(), it.baseDellaChat(), it.nomeDellaChat, it.inGruppo, righe, emptyList(), conta = false) }

/** La pressione lunga su un messaggio, uguale per chi aspetta e per quelle da parte. */
@Composable
private fun menuDi(servizi: Servizi, motore: Motore, vista: Vista, chiave: String, chat: Conversazione, rispondi: Boolean): Menu {
    val ambito = rememberCoroutineScope()
    val suoni = servizi.aree.azioni.find { it.nome == "filtro_fonte" }
    val persona = chat.ultima.daUnaPersona
    fun suono(testo: String, come: String) = suoni?.let { azione ->
        VoceDiMenu(testo) {
            val argomenti = JSONObject().put("fonte", if (persona) chat.nome else chat.app).put("come", come).put("app", chat.app).put("tipo", if (!persona) "app" else if (chat.ultima.conversazione != null) "chat" else "persona")
            ambito.launch { vista.capite[chiave] = servizi.esegui(azione, argomenti, daFuori = false).evento }
        }
    }
    val registro = servizi.aree.registroNotifiche
    val testo = chat.righe.joinToString("\n") { it.parole(chat, chat.app) }
    val daChiedere = chat.righe.mapNotNull { registro?.daChiedere(it)?.allegato as? Allegato.Testo }
    return Menu(
        chat.nome, testo,
        voci = listOfNotNull(
            suono("La prossima volta suona", "suona_sempre"), suono("Mai", "zitta"),
            VoceDiMenu("Rispondi") { ambito.launch { vista.siScrive = motore.rispondi(chat) } }.takeIf { rispondi },
            VoceDiMenu("Copia") { copia(servizi.contesto, chat.righe.joinToString("\n") { it.testo.orEmpty() }) },
        ),
        cosa = daChiedere.takeIf { it.size == chat.righe.size }?.let { CosaTrascinabile(chat.nome, Allegato.Testo(it.joinToString("\n") { t -> t.testo })) },
    )
}

private const val CARATTERI_GRANDI = 1.5f

/** Un messaggio lunghissimo si legge intero nella pressione lunga. */
private const val RIGHE = 12
