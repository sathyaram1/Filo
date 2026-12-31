package red.filo.app.aree.mani

import android.content.ClipData
import android.content.ClipboardManager
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import kotlinx.coroutines.launch
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.Icone
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu

private const val COSA_FA = "Con questo permesso Filo può leggere e toccare le altre app al posto tuo, solo mentre fa una cosa che gli hai chiesto."

@Composable
internal fun SchermataMani(servizi: Servizi) {
    val come by Accesso.come.collectAsState()
    val aiuto by Accesso.aiuto.collectAsState()
    val righe by remember(servizi) { Mani.portineria(servizi).righe }.collectAsState(null)
    val prima by Mani.daCambiare.collectAsState()
    LifecycleResumeEffect(servizi) {
        Accesso.torna(servizi)
        onPauseOrDispose { }
    }
    DisposableEffect(Unit) { onDispose { Mani.daCambiare.value = null } }
    when (come) {
        Accesso.Come.VIETATO -> PaginaVietata()
        Accesso.Come.SPENTO -> PaginaSpenta(aiuto) { Accesso.accendi(servizi) }
        Accesso.Come.ACCESO -> PaginaAccesa(
            righe.orEmpty(), prima, spegni = { Accesso.spegni(servizi) }, scegli = Mani.portineria(servizi)::scegli, guarda = { Mani.guarda(servizi, it) },
        )
    }
}

@Composable
internal fun PaginaVietata() = Column(Modifier.fillMaxSize().padding(8.dp)) {
    RigaDiTesto(INTERRUTTORE, sotto = "La protezione avanzata del telefono non lo permette", intera = true, alTocco = null)
}

/** Ciò che Filo vedrà e non vedrà, prima di uscire verso Android. */
@Composable
internal fun PaginaSpenta(aiuto: String?, vai: () -> Unit) = Column(Modifier.fillMaxSize().padding(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
        RigaDiTesto("Vedrà testi e pulsanti dell'app davanti, solo mentre fa una cosa che gli hai chiesto.", intera = true, alTocco = null)
        RigaDiTesto("Quei testi vanno ad Anthropic, che decide il passo dopo. Mentre Filo lavora il telefono è occupato.", intera = true, alTocco = null)
        RigaDiTesto("Mai banche, password, codici, carte, impostazioni di sicurezza.", intera = true, alTocco = null)
        RigaDiTesto("Ti chiede prima di cambiare, inviare o pagare. Lo fermi toccando lo schermo.", intera = true, alTocco = null)
        RigaDiTesto(
            "Android ti avviserà che Filo può vedere e controllare lo schermo",
            sotto = "Il permesso è davvero così largo: i limiti qui sopra li mette Filo. Nella pagina di Android tocca «Filo: usare le altre app» e accendilo.", intera = true, alTocco = null,
        )
        if (aiuto != null) RigaDiTesto(aiuto, intera = true, alTocco = null)
    }
    RigaDiTesto("Vai alla pagina di Android", comando = true, menu = Menu(INTERRUTTORE, COSA_FA), alTocco = vai)
}

@Composable
internal fun PaginaAccesa(righe: List<Portineria.Riga>, prima: String?, spegni: () -> Unit, scegli: (String, Scelta) -> Unit, guarda: (String) -> Unit, aperte: Boolean = false) {
    var maiAperte by rememberSaveable { mutableStateOf(aperte) }
    val fisse = righe.filter { it.giudizio.fissa }
    val altre = righe.filter { !it.giudizio.fissa }.sortedByDescending { it.app.pacchetto == prima }
    LazyColumn(Modifier.fillMaxSize().padding(8.dp)) {
        item(key = "interruttore") {
            RigaDiTesto(
                INTERRUTTORE, sotto = "Per ora Filo non fa ancora compiti: puoi vedere cosa legge, tenendo premuta un'app", valore = "Acceso", intera = true,
                menu = Menu(INTERRUTTORE, "$COSA_FA Un tocco lo spegne e restituisce il permesso ad Android."), alTocco = spegni,
            )
        }
        items(altre, key = { it.app.pacchetto }) { r -> RigaApp(r, r.app.pacchetto == prima, scegli, guarda) }
        if (fisse.isNotEmpty()) {
            item(key = "mai") {
                RigaDiTesto(
                    "Mai: ${if (fisse.size == 1) "1 app" else "${fisse.size} app"}, fra cui ${fisse.first().app.nome}",
                    menu = Menu("Mai", "Queste app Filo non le apre e non le legge, e nessun sì può sbloccarle."),
                ) { maiAperte = !maiAperte }
            }
            if (maiAperte) items(fisse, key = { it.app.pacchetto }) { r -> RigaDiTesto(r.app.nome, sotto = r.giudizio.motivo, icona = Icone.immagine(r.app.icona, r.app.spenta), valore = Scelta.MAI.parola, intera = true, alTocco = null) }
        }
    }
}

@Composable
private fun RigaApp(r: Portineria.Riga, accesa: Boolean, scegli: (String, Scelta) -> Unit, guarda: (String) -> Unit) {
    val ambiente = LocalAmbiente.current
    var dove by remember { mutableStateOf(Rect.Zero) }
    val g = r.giudizio
    val spiegazione = listOfNotNull(g.motivo?.let { "$it: di partenza Filo non la apre." }, if (g.scelta == null) "La prima volta che serve, Filo chiede." else null).joinToString(" ").ifEmpty { null }
    // Su «mai» non si guarda neanche per prova.
    val vede = if (g.scelta == Scelta.MAI) emptyList() else listOf(VoceDiMenu("Cosa vede qui Filo") { guarda(r.app.pacchetto) })
    RigaDiTesto(
        r.app.nome, Modifier.onGloballyPositioned { dove = it.boundsInRoot() }, sotto = g.motivo, icona = Icone.immagine(r.app.icona, r.app.spenta),
        valore = g.scelta?.parola ?: "Chiede", accesa = accesa, menu = Menu(r.app.nome, spiegazione, vede),
    ) { ambiente.apri(Menu(r.app.nome, spiegazione, Scelta.entries.map { s -> VoceDiMenu(if (s == g.scelta) "${s.parola} ✓" else s.parola) { scegli(r.app.pacchetto, s) } }), dove) }
}

/** [quale]: l'id di un compito finito, o ciò che manda la striscia, che parla di quello di adesso. */
@Composable
internal fun SchermataPassi(servizi: Servizi, quale: String?) {
    val registri by Mani.registri.collectAsState()
    val motore by Mani.collegato.collectAsState()
    val daStriscia = quale == null || quale == AttivitaPrincipale.DA_UN_AVVISO
    val registro = if (daStriscia) registri.lastOrNull() else registri.find { it.id == quale }
    val vivi = motore?.passi?.collectAsState()?.value.orEmpty()
    val passi = if (daStriscia && motore != null) vivi else registro?.passi
    fun copia() {
        val testo = passi.orEmpty().joinToString("\n") { "${Motore.ora(it.quando)} ${it.app}. ${it.cosa}. ${it.comeAndata()}" }
        servizi.contesto.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Filo", testo))
    }
    // Finché il compito è in corso non c'è ancora una riga nel filo da togliere.
    val finito = registro?.takeIf { it.passi == passi }
    val togli: (() -> Unit)? = finito?.let { r -> { servizi.ambito.launch { Mani.togli(servizi, r) }; servizi.navigazione.indietro() } }
    PaginaPassi(passi, ::copia, togli)
}

@Composable
internal fun PaginaPassi(passi: List<Passo>?, copia: () -> Unit, togli: (() -> Unit)?) = LazyColumn(Modifier.fillMaxSize().padding(8.dp)) {
    when {
        passi == null -> item { RigaDiTesto("I dettagli di questo compito non ci sono più", sotto = "Spariscono quando Filo si chiude", intera = true, alTocco = null) }
        passi.isEmpty() -> item { RigaDiTesto("Ancora nessun passo", alTocco = null) }
        else -> {
            items(passi.size) { i ->
                val p = passi[i]
                RigaDiTesto(p.cosa, sotto = "${Motore.ora(p.quando)} · ${p.app} · ${p.comeAndata()}", intera = true, alTocco = null)
            }
            item { RigaDiTesto("I dettagli spariscono quando Filo si chiude", alTocco = null) }
            item { RigaDiTesto("Copia", comando = true, alTocco = copia) }
            if (togli != null) item { RigaDiTesto("Togli dal filo", comando = true, alTocco = togli) }
        }
    }
}

private fun Passo.comeAndata() = nota ?: if (esito == Esito.FATTO) "Fatto" else "Non fatto"

@Composable
internal fun SchermataVisto(servizi: Servizi) {
    val visto by Mani.visto.collectAsState()
    // Uscendo si dimentica; se è solo il telefono che gira, la schermata è ancora aperta.
    DisposableEffect(Unit) { onDispose { if (servizi.navigazione.pila.value.none { it.schermata == SCHERMATA_VISTO }) Mani.visto.value = null } }
    PaginaVisto(visto)
}

@Composable
internal fun PaginaVisto(visto: Visto?) = LazyColumn(Modifier.fillMaxSize().padding(8.dp)) {
    val schermo = visto?.schermo
    when {
        visto == null -> item { RigaDiTesto("Quello che avevo letto non c'è più", sotto = "Non lo tengo: si rilegge dall'elenco delle app", intera = true, alTocco = null) }
        schermo == null -> item { RigaDiTesto("${visto.app}: non l'ho letta", sotto = visto.perche, intera = true, alTocco = null) }
        else -> {
            item {
                val senza = when (schermo.senzaNome) { 0 -> "Tutti hanno un nome"; 1 -> "1 non ha un nome"; else -> "${schermo.senzaNome} non hanno un nome" }
                val quanti = when (schermo.elementi.size) { 0 -> "niente da leggere"; 1 -> "1 elemento"; else -> "${schermo.elementi.size} elementi" }
                RigaDiTesto("In ${visto.app} vedo $quanti", sotto = listOfNotNull(senza.takeIf { schermo.elementi.isNotEmpty() }, "Era troppo grande: non l'ho letta tutta".takeIf { schermo.tagliato }).joinToString(". ").ifEmpty { null }, intera = true, alTocco = null)
            }
            items(schermo.elementi, key = { it.numero }) { e -> RigaDiTesto(e.nome ?: "Senza nome", sotto = e.descritto(), intera = true, alTocco = null) }
        }
    }
}

private fun Elemento.descritto(): String {
    val cosa = when (ruolo) {
        Ruolo.TESTO -> "Testo"
        Ruolo.TITOLO -> "Titolo"
        Ruolo.PULSANTE -> "Pulsante"
        Ruolo.VOCE -> "Riga da toccare"
        Ruolo.CAMPO -> "Campo"
        Ruolo.SPUNTA -> if (acceso == true) "Interruttore, acceso" else "Interruttore, spento"
        Ruolo.ELENCO -> "Elenco che scorre"
    }
    val dentro = segreto?.nonLeggo ?: valore?.let { "C'è scritto «$it»" } ?: "Una parte è coperta".takeIf { coperto }
    return listOfNotNull(cosa, "Adesso non si può toccare".takeIf { !attivo }, dentro).joinToString(". ")
}
