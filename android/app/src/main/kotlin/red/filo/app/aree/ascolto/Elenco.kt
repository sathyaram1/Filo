package red.filo.app.aree.ascolto

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaBuco
import red.filo.app.comune.archivio.RigaBuco.Causa
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.archivio.RigaNotifica.Giudizio
import red.filo.app.comune.archivio.RigaNotifica.Riservata
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.RispostaAllaCorrezione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.parola
import red.filo.app.comune.inTesta

/** Un pezzo dell'elenco del giorno: chi ha scritto, con le sue notifiche dalla più vecchia, o un'interruzione. */
sealed interface PezzoDelGiorno {
    data class Di(val chiave: String, val righe: List<RigaNotifica>) : PezzoDelGiorno
    data class Buco(val buco: RigaBuco) : PezzoDelGiorno
}

/** Prima le persone, poi le altre app; in ognuno la più recente in alto. L'interruzione sta accanto alla sua ora. */
fun elencoDelGiorno(righe: List<RigaNotifica>, buchi: List<RigaBuco>): List<PezzoDelGiorno> {
    val gruppi = righe.groupBy { if (it.riservata != null) "${it.id}" else if (it.daUnaPersona) "${it.pacchetto} ${it.chi}" else it.pacchetto }
        .map { (chiave, sue) -> PezzoDelGiorno.Di(chiave, sue) }
        .sortedWith(compareByDescending<PezzoDelGiorno.Di> { it.righe.last().daUnaPersona }.thenByDescending { it.righe.last().quando })
    val elenco = gruppi.toMutableList<PezzoDelGiorno>()
    for (b in buchi.sortedBy { it.da }) {
        val dove = elenco.indexOfFirst { it is PezzoDelGiorno.Di && it.righe.last().quando < b.da }
        elenco.add(if (dove < 0) elenco.size else dove, PezzoDelGiorno.Buco(b))
    }
    return elenco
}

@Composable
fun ElencoDelGiorno(servizi: Servizi, giorno: String) {
    val data = remember(giorno) { runCatching { LocalDate.parse(giorno) }.getOrNull() } ?: return
    val adesso by produceState<Pair<List<RigaNotifica>, List<RigaBuco>>?>(null, giorno) {
        combine(servizi.archivio.notifiche().delGiorno(giorno), servizi.archivio.ascolto().buchiFra(data.inizio(), data.plusDays(1).inizio()), ::Pair).collect { value = it }
    }
    DisposableEffect(servizi) { onDispose { Ascolto.registro(servizi).elencoChiuso() } }
    adesso?.let { (righe, buchi) -> Elenco(servizi, data, righe, buchi) }
}

/** [aperti]: le righe già srotolate, per vederle in un'immagine. */
@Composable
internal fun Elenco(servizi: Servizi, data: LocalDate, righe: List<RigaNotifica>, buchi: List<RigaBuco>, aperti: List<String> = emptyList()) {
    val registro = remember(servizi) { Ascolto.registro(servizi) }
    // La forma è quella di quando si è aperto: ciò che arriva intanto va in fondo, e niente si sposta sotto il dito.
    val forma = remember(data) { elencoDelGiorno(righe, buchi) }
    val viste = remember(forma) { forma.flatMapTo(mutableSetOf()) { p -> if (p is PezzoDelGiorno.Di) p.righe.map { it.id } else emptyList() } }
    val bucoVisto = remember(forma) { forma.mapNotNullTo(mutableSetOf()) { (it as? PezzoDelGiorno.Buco)?.buco?.id } }
    val stato = remember(forma) { StatoElenco().also { it.aperti += aperti } }
    val vive = remember(righe) { righe.associateBy { it.id } }
    val nuove = remember(righe) { righe.filter { it.id !in viste } }
    // Una nuova tolta non è più fra le righe vive: resta la sua traccia, con «Annulla».
    val nuoveViste = remember(forma) { mutableStateListOf<Long>() }
    nuove.forEach { if (it.id !in nuoveViste) nuoveViste += it.id }

    Column(Modifier.fillMaxSize()) {
        MessaggioDelFilo(CosaNelFilo.Nota("${data.inTesta()} · " +quanteNotifiche(righe.size)))
        LazyColumn(Modifier.weight(1f)) {
            forma.forEach { pezzo ->
                when (pezzo) {
                    is PezzoDelGiorno.Buco -> buchi.find { it.id == pezzo.buco.id }?.let { buco -> item("buco ${buco.id}") { RigaDelBuco(servizi, buco) } }
                    is PezzoDelGiorno.Di -> {
                        val sue = pezzo.righe.mapNotNull { vive[it.id] }
                        val una = pezzo.righe.singleOrNull()
                        val chiave = "di ${pezzo.chiave}"
                        when {
                            una != null -> if (sue.isNotEmpty() || "${una.id}" in stato.tolte) item("${una.id}") { Una(servizi, registro, stato, "${una.id}", vive[una.id]) }
                            chiave in stato.tolte -> item(chiave) { Tolta(registro, stato, chiave) }
                            else -> {
                                if (sue.isNotEmpty()) item(chiave) { Insieme(servizi, registro, stato, chiave, sue) }
                                if (chiave in stato.aperti) {
                                    items(pezzo.righe.filter { it.id in vive || "${it.id}" in stato.tolte }, key = { "${it.id}" }) {
                                        Una(servizi, registro, stato, "${it.id}", vive[it.id], dentro = true)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            items(nuoveViste.filter { it in vive || "$it" in stato.tolte }, key = { "$it" }) { Una(servizi, registro, stato, "$it", vive[it]) }
            items(buchi.filter { it.id !in bucoVisto }, key = { "buco ${it.id}" }) { RigaDelBuco(servizi, it) }
        }
    }
}

private class StatoElenco {
    val aperti = mutableStateListOf<String>()

    /** Cosa è stato tolto da quando l'elenco è aperto, per rimetterlo. */
    val tolte = mutableStateMapOf<String, List<Long>>()
    val nonAperte = mutableStateMapOf<Long, String>()

    /** Cosa ha capito il filtro da un giudizio, o da una sua voce. */
    val capite = mutableStateMapOf<Long, Evento?>()
}

@Composable
private fun Tolta(registro: Registro, stato: StatoElenco, chiave: String) {
    val ambito = rememberCoroutineScope()
    val quali = stato.tolte[chiave].orEmpty()
    MessaggioDelFilo(CosaNelFilo.Azione(if (quali.size == 1) "Tolta" else "Tolte ${quali.size}", Disfa("", "")), alAnnulla = {
        ambito.launch {
            registro.rimetti(quali)
            stato.tolte -= chiave
        }
    })
}

/** «Non registrare più questa app» e «Togli», uguali su una notifica e su tutte quelle di una riga. */
@Composable
private fun vociPerTogliere(registro: Registro, stato: StatoElenco, chiave: String, righe: List<RigaNotifica>, dove: () -> Rect): List<VoceDiMenu> {
    val ambito = rememberCoroutineScope()
    val ambiente = LocalAmbiente.current
    val app = righe.first()
    return listOf(
        VoceDiMenu("Togli") {
            val quali = righe.map { it.id }
            stato.tolte[chiave] = quali
            ambito.launch { registro.togli(quali) }
        },
        VoceDiMenu(NON_REGISTRARE) {
            ambito.launch {
                val quante = registro.quanteDi(app.pacchetto)
                val quali = if (quante == 1) "Tolgo anche quella già registrata di ${app.nomeDellApp}" else "Tolgo anche le $quante già registrate di ${app.nomeDellApp}"
                ambiente.apri(Menu(quali, "Non tornano. L'app si rimette dalla pagina di Filo, da quel momento in poi.", listOf(VoceDiMenu(NON_REGISTRARE) { ambito.launch { registro.escludi(app.pacchetto) } })), dove())
            }
        },
    )
}

private const val NON_REGISTRARE = "Non registrare più questa app"

@Composable
private fun Insieme(servizi: Servizi, registro: Registro, stato: StatoElenco, chiave: String, righe: List<RigaNotifica>) {
    var dove by remember { mutableStateOf(Rect.Zero) }
    val ultima = righe.last()
    val persona = ultima.daUnaPersona
    val quante = if (persona) (if (righe.size == 1) "1 messaggio" else "${righe.size} messaggi") else quanteNotifiche(righe.size)
    RigaDiTesto(
        ultima.chi,
        Modifier.onGloballyPositioned { dove = it.boundsInRoot() },
        sotto = listOfNotNull(ultima.nomeDellApp.takeIf { persona && it != ultima.chi }, quante, ora(ultima.quando)).joinToString(" · "),
        menu = Menu(ultima.chi, null, vociPerTogliere(registro, stato, chiave, righe) { dove }),
    ) { if (chiave in stato.aperti) stato.aperti -= chiave else stato.aperti += chiave }
}

@Composable
private fun Una(servizi: Servizi, registro: Registro, stato: StatoElenco, chiave: String, riga: RigaNotifica?, dentro: Boolean = false) {
    val rientro = if (dentro) Modifier.padding(start = 16.dp) else Modifier
    if (chiave in stato.tolte) return Column(rientro) { Tolta(registro, stato, chiave) }
    if (riga == null) return
    val ambito = rememberCoroutineScope()
    var dove by remember { mutableStateOf(Rect.Zero) }
    val giudizi = Giudizio.entries.map { g -> VoceDiMenu((if (riga.giudizio == g) "✓ " else "") + g.parola) { ambito.launch { stato.capite[riga.id] = registro.giudica(riga.id, g) } } }
    val altre = servizi.aree.filtro?.voci(riga) { stato.capite[riga.id] = it }.orEmpty()
    // Con i caratteri ingranditi l'esito va sotto: accanto, al testo resterebbe una colonna stretta.
    val grande = LocalDensity.current.fontScale >= CARATTERI_GRANDI
    Column(rientro) {
        RigaDiTesto(
            riga.inUnaRiga(dentro),
            Modifier.onGloballyPositioned { dove = it.boundsInRoot() },
            valore = riga.esito?.parola?.takeIf { !grande },
            sotto = stato.nonAperte[riga.id] ?: listOfNotNull(
                riga.esito?.parola?.takeIf { grande },
                riga.nomeDellApp.takeIf { !dentro && riga.daUnaPersona && it != riga.chi },
                ora(riga.quando).takeIf { riga.riservata == null }, riga.giudizio?.parola, riga.comeFinita(),
            ).joinToString(" · ").ifEmpty { null },
            menu = Menu(riga.inTesta(), riga.perIntero(), giudizi + altre, registro.daChiedere(riga), inFondo = vociPerTogliere(registro, stato, chiave, listOf(riga)) { dove }),
        ) {
            ambito.launch { if (!registro.apri(riga)) stato.nonAperte[riga.id] = "Non riesco ad aprire ${riga.nomeDellApp}: forse non è più installata" }
        }
        stato.capite[riga.id]?.let { RispostaAllaCorrezione(servizi, it) }
    }
}

private const val CARATTERI_GRANDI = 1.5f

private fun RigaNotifica.inTesta() = riservata?.let { coperta(it, quando) } ?: chi

/** Il titolo di una notifica d'app dice cosa è; quello di una persona è già [chi]. */
private fun RigaNotifica.contenuto(): String = listOfNotNull(
    titolo?.takeIf { it != chi && it != conversazione }, mittente?.takeIf { conversazione != null && it != conversazione && it != titolo },
).joinToString(" · ").let { prima -> listOfNotNull(prima.ifBlank { null }, testo?.ifBlank { null }).joinToString(": ") }

fun RigaNotifica.inUnaRiga(dentro: Boolean): String {
    if (riservata != null) return coperta(riservata, quando)
    val cosa = contenuto().ifEmpty { "Senza testo" }
    return if (dentro) cosa else "$chi: $cosa"
}

fun RigaNotifica.perIntero(): String = listOfNotNull(
    esito?.let { "Arrivata alle ${ora(quando)}, ${it.parola}" + perche?.let { p -> ": $p" }.orEmpty() },
    when (riservata) {
        null -> contenuto().ifEmpty { null }
        Riservata.BANCA -> "Delle banche scrivo solo che è arrivata una notifica. Il testo è nell'app."
        Riservata.PAGAMENTI -> "Dei pagamenti scrivo solo che è arrivata una notifica. Il testo è nell'app."
        Riservata.SALUTE -> "Della salute scrivo solo che è arrivata una notifica. Il testo è nell'app."
    },
    listOfNotNull(nomeDellApp.takeIf { riservata == null }, canale).joinToString(" · ").ifEmpty { null },
    when {
        esito != null -> null
        suonata == true -> "Ha suonato"
        suonata == false -> "Non ha suonato"
        else -> "Se ha suonato: $NON_SI_SA"
    },
    comeFinita()?.replaceFirstChar { it.uppercase() } ?: if (fine == null) "È ancora nella tendina" else if (esito == Esito.DA_PARTE) "L'ho tolta io dalla tendina" else "Com'è finita: $NON_SI_SA",
).joinToString("\n")

@Composable
private fun RigaDelBuco(servizi: Servizi, buco: RigaBuco) {
    val ambito = rememberCoroutineScope()
    MessaggioDelFilo(CosaNelFilo.Nota(buco.frase()), menu = Menu(buco.frase(), buco.perche())) {
        when {
            buco.causa == Causa.CHIUSO -> Ascolto.apriPaginaDiFilo(servizi.contesto)
            buco.causa == Causa.PERMESSO && buco.a == null -> ambito.launch { servizi.permessi.chiedi(Permesso.NOTIFICHE) }
        }
    }
}

/** Finché è aperta, un'app rimessa resta al suo posto: un altro tocco la esclude di nuovo. */
@Composable
fun ElencoAppEscluse(servizi: Servizi) {
    val registro = remember(servizi) { Ascolto.registro(servizi) }
    val escluse by servizi.impostazioni.flusso(Ascolto.ESCLUSE).collectAsState(null)
    val app = remember {
        val gestore = servizi.contesto.packageManager
        registro.escluse().map { it to (runCatching { gestore.getApplicationInfo(it, 0).loadLabel(gestore).toString() }.getOrNull() ?: it) }.sortedBy { it.second.lowercase() }
    }
    Column(Modifier.fillMaxSize()) {
        MessaggioDelFilo(CosaNelFilo.Nota("App che non registro"))
        LazyColumn(Modifier.weight(1f)) {
            items(app, key = { it.first }) { (pacchetto, nome) ->
                val fuori = pacchetto in escluse.orEmpty().lines()
                RigaDiTesto(nome, valore = if (fuori) "Non la registro" else "La registro", menu = Menu(nome, "Un tocco la rimette o la esclude. Vale per le notifiche da adesso in poi.")) {
                    registro.segnaEsclusa(pacchetto, !fuori)
                }
            }
        }
    }
}
