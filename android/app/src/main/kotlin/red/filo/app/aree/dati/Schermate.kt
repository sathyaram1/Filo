package red.filo.app.aree.dati

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.changedToDown
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu

// Come si vedono le schermate, senza sapere chi fa il lavoro: le stesse per il telefono e per le immagini.

/** Finché il conto non è pronto: uno zero direbbe che non c'è niente. */
private const val NON_SI_SA = "—"

private const val COSA_SONO_LE_NOTIFICHE = "Chi le ha mandate, il testo, quando sono arrivate, se le hai aperte e le tue etichette. Codici di accesso e banche sono coperti."

private fun quando(istante: Long) = "${giorno(istante)} alle ${ora(istante)}"

/** In coda alla data dell'ultima copia. */
internal fun UltimaCopia.seNonSiTrova() = if (trovata == false) ", ma non la trovo più" else ""

@Composable
internal fun PaginaSalva(contenuto: Contenuto?, stato: Salvataggio, scegli: () -> Unit, ferma: () -> Unit, apri: (() -> Unit)?, condividi: () -> Unit, copiaNome: () -> Unit, chiaveTua: Boolean = true) = Pagina(
    cosa = {
        val notifiche = contenuto?.notifiche
        Riga(
            notifiche?.run { tabella.quante(righe) } ?: "$NON_SI_SA notifiche",
            notifiche?.let { n -> n.dal?.let { fraGiorni(it, n.al ?: it) } },
            spiega("Notifiche", COSA_SONO_LE_NOTIFICHE),
        )
        Riga(
            "Il resto di Filo",
            contenuto?.let { c -> c.ilResto().ifEmpty { listOf("ancora niente") }.let(::elenco) } ?: NON_SI_SA,
            spiega("Il resto di Filo", "Le domande e le risposte del filo, le parole che Filo ha imparato, le tue scelte, quali app usi e quando, quanto hai speso, le impostazioni che hai cambiato."),
        )
        Riga("Chi ha il file può leggerlo", "Anche i messaggi che ti hanno scritto", spiega("Chi ha il file può leggerlo", "Il file non ha una password. Così lo apri anche sul computer, e una password dimenticata non ti fa perdere la copia."))
        if (chiaveTua) Riga("La tua chiave non c'è", "Tienila da parte: su un telefono nuovo va incollata di nuovo")
        Riga("Circa ${contenuto?.let { misura(it.byte) } ?: NON_SI_SA}")
    },
    azione = {
        when (stato) {
            is Salvataggio.Fermo -> Riga("Scegli dove salvarlo", menu = MENU_SCEGLI, comando = true, alTocco = scegli)
            is Salvataggio.InCorso -> Riga(stato.a.frase, stato.nota, quanto = stato.a.quanto)
            is Salvataggio.NonRiuscito -> Riga("Scegli dove salvarlo", stato.frase, MENU_SCEGLI, comando = true, alTocco = scegli)
            is Salvataggio.Fatto -> Riga(
                stato.frase, stato.nome,
                Menu(stato.nome, voci = listOf(VoceDiMenu("Condividi", condividi), VoceDiMenu("Copia il nome", copiaNome))),
                alTocco = apri,
            )
        }
    },
    seconda = if (stato is Salvataggio.InCorso) ({ Riga("Ferma", comando = true, alTocco = ferma) }) else null,
)

private val MENU_SCEGLI = spiega("Scegli dove salvarlo", "Nella memoria del telefono, su una scheda o su una chiavetta il file resta tuo. Su un disco in rete lo riceve anche chi lo gestisce.")

@Composable
internal fun PaginaRimetti(stato: Rimessa, scegli: () -> Unit, aggiungi: () -> Unit, ferma: () -> Unit, nonAnnullata: Boolean, annulla: () -> Unit) {
    // Mentre aggiunge restano le righe di prima: si vede ancora cosa sta entrando.
    var anteprima by remember { mutableStateOf<Anteprima?>(null) }
    if (stato is Rimessa.DaConfermare) anteprima = stato.anteprima
    if (stato is Rimessa.Rifiutata) anteprima = null
    Pagina(
        cosa = { anteprima?.let { CosaAggiunge(it) } },
        azione = {
            when (stato) {
                is Rimessa.Ferma -> Riga("Scegli un file", comando = true, alTocco = scegli)
                is Rimessa.InCorso -> Riga(stato.a.frase, quanto = stato.a.quanto)
                is Rimessa.Rifiutata -> Riga("Scegli un altro file", stato.frase, comando = true, alTocco = scegli)
                is Rimessa.NonRiuscita -> Riga("Riprova", stato.frase, comando = true, alTocco = aggiungi)
                is Rimessa.Fatta -> Riga(
                    stato.frase,
                    when { stato.evento == null -> "Questa volta non si può annullare"; nonAnnullata -> "Non sono riuscito ad annullare. Riprova"; else -> null },
                )
                is Rimessa.DaConfermare -> if (stato.anteprima.niente) Riga("Hai già tutto") else Riga("Aggiungi", "Quello che c'è già resta com'è", comando = true, alTocco = aggiungi)
            }
        },
        seconda = when (stato) {
            is Rimessa.InCorso -> ({ Riga("Ferma", comando = true, alTocco = ferma) })
            is Rimessa.Fatta -> if (stato.evento == null) null else ({ Riga("Annulla", comando = true, alTocco = annulla) })
            else -> null
        },
    )
}

@Composable
private fun CosaAggiunge(a: Anteprima) {
    Riga("Copia ${del(giorno(a.scritta))} alle ${ora(a.scritta)}", if (a.piuNuova) "Viene da un Filo più recente: ciò che questo non conosce resta fuori" else null)
    val notifiche = a.novita.notifiche
    val gia = when (notifiche.gia) { 0L -> null; 1L -> "1 la hai già"; else -> "${notifiche.gia.scritto()} le hai già" }
    val periodo = a.novita.dal?.let { fraGiorni(it, a.novita.al ?: it) }
    Riga(
        when (notifiche.nuove) { 0L -> "Nessuna notifica nuova"; 1L -> "1 notifica nuova"; else -> "${notifiche.nuove.scritto()} notifiche nuove" },
        listOfNotNull(periodo, gia).joinToString(" · ").ifEmpty { null },
        spiega("Notifiche", COSA_SONO_LE_NOTIFICHE),
    )
    val resto = a.novita.ilResto() + ilRestoFuori(a.frasi.size, a.impostazioni.cambi.size)
    if (resto.isNotEmpty()) Riga("E poi", elenco(resto), spiega("Il resto", "Un'impostazione che hai cambiato su questo telefono resta come l'hai messa. Le frasi in attesa partono solo se le tocchi."))
    if (a.novita.completate > 0) Riga(if (a.novita.completate == 1L) "Si completa 1 voce che hai già" else "Si completano ${a.novita.completate.scritto()} voci che hai già", "Con le etichette e gli orari che qui mancano")
    if (a.impostazioni.tettoPiuBasso) Riga("Il tetto di spesa resta il più basso dei due")
    if (a.cEraGia && a.novita.nuove > 0) Riga("Se avevi tolto qualcosa dopo questa copia, torna")
    if (a.impostazioni.sconosciute > 0) Riga("${quanteImpostazioni(a.impostazioni.sconosciute)} di una parte di Filo che qui non c'è", if (a.impostazioni.sconosciute == 1) "Resta fuori" else "Restano fuori")
    val daRiaccendere = when (a.impostazioni.daRiaccendere) { 0 -> ""; 1 -> " e una voce che manda dati fuori dal telefono"; else -> " e ${a.impostazioni.daRiaccendere} voci che mandano dati fuori dal telefono" }
    Riga("Da rimettere a mano", "I permessi del telefono, la chiave se ne usavi una tua$daRiaccendere")
}

@Composable
internal fun PaginaCancella(contenuto: Contenuto?, ultima: UltimaCopia?, salva: () -> Unit, cancella: () -> Unit, chiaveTua: Boolean = true, colPosto: Boolean = false) {
    var chiede by remember { mutableStateOf(false) }
    var pronta by remember { mutableStateOf(false) }
    var dove by remember { mutableStateOf(Rect.Zero) }
    LaunchedEffect(chiede) {
        pronta = false
        if (!chiede) return@LaunchedEffect
        delay(UN_ATTIMO)
        pronta = true
        delay(RIPENSARCI)
        chiede = false
    }
    val altrove = Modifier.pointerInput(Unit) {
        awaitPointerEventScope {
            while (true) awaitPointerEvent(PointerEventPass.Initial).changes.forEach { if (it.changedToDown() && it.position !in dove) chiede = false }
        }
    }
    Box(altrove.fillMaxSize()) {
        Pagina(
            cosa = {
                val completa = contenuto != null && ultima?.trovata == true && ultima.impronta == contenuto.impronta
                val quando = ultima?.let { "Ultima copia: ${quando(it.quando)}${it.seNonSiTrova()}" } ?: "Ultima copia: mai"
                if (completa) {
                    Riga("I dati sono già salvati", "$quando, in «${ultima.nome}»")
                } else if (contenuto == null || contenuto.righe > 0) {
                    val dopo = contenuto?.let { it.notifiche.righe - (ultima?.takeIf { u -> u.trovata == true }?.notifiche ?: return@let null) }?.takeIf { it > 0 }
                    Riga("Prima salva i dati", quando + dopo?.let { ", poi ${if (it == 1L) "1 notifica" else "${it.scritto()} notifiche"}" }.orEmpty(), comando = true, alTocco = salva)
                }
                Riga(
                    "Sparisce",
                    contenuto?.let { c ->
                        elenco(listOfNotNull(c.notifiche.run { tabella.quante(righe) }.takeIf { c.notifiche.righe > 0 }) + c.ilResto() + listOfNotNull("la tua chiave".takeIf { chiaveTua })).ifEmpty { "ancora niente" }
                    } ?: NON_SI_SA,
                    spiega("Sparisce", "Tutto ciò che Filo tiene su questo telefono, comprese le frasi non ancora partite e i permessi che Android gli lascia togliere. Poi Filo riparte come appena installato."),
                )
                if (colPosto) Riga("Anche il tuo posto in Filo", "Per rispondere Filo ne chiede un altro. Se sono finiti, torni in lista d'attesa")
                Riga(
                    "Resta",
                    "Sveglie, eventi, messaggi già mandati, i file che hai salvato",
                    spiega("Resta", "Le sveglie sono nell'orologio, gli eventi nel calendario, i messaggi nelle loro app. Filo non li tocca."),
                )
            },
            azione = {
                Box(Modifier.onGloballyPositioned { dove = it.boundsInRoot() }) {
                    Riga(
                        if (chiede) "Tocca ancora per cancellare" else "Cancella tutto",
                        "Non si annulla",
                        spiega("Cancella tutto", "Toglie tutti i dati di Filo da questo telefono. Chiede un secondo tocco, e non si torna indietro."),
                        comando = true,
                    ) { if (!chiede) chiede = true else if (pronta) { chiede = false; cancella() } }
                }
            },
        )
    }
}

/** Più di un doppio tocco fatto per sbaglio. */
internal const val UN_ATTIMO = 600L
private const val RIPENSARCI = 5_000L

@Composable
internal fun PaginaVuoto(esito: Cancellazione.Esito, permessi: Boolean, orologio: () -> Unit, calendario: () -> Unit, permessiDiAndroid: () -> Unit, riprova: () -> Unit, avanti: () -> Unit) = Pagina(
    cosa = {
        if (esito.intera) Riga("Filo è vuoto") else Riga("Qualcosa non si è cancellato", "Il resto dei dati non c'è più")
        Riga("Le sveglie sono nell'orologio", alTocco = orologio)
        Riga("Gli eventi sono nel calendario", alTocco = calendario)
        esito.copia?.let { Riga("La tua copia è ancora su questo telefono", it) }
        if (permessi) Riga("Alcuni permessi restano accesi", "Si tolgono dalla pagina di Android", alTocco = permessiDiAndroid)
    },
    azione = { if (esito.intera) Riga("Ricomincia", comando = true, alTocco = avanti) else Riga("Riprova", comando = true, alTocco = riprova) },
)
