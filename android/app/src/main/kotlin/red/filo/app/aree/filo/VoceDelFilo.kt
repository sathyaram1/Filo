package red.filo.app.aree.filo

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.widget.Toast
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.componenti.premibile
import red.filo.app.comune.componenti.testoDaCopiare
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.testoIntero

/**
 * [attesa]: perché la domanda non è ancora partita. [arrivo]: è la cosa a cui portava una notifica o un risultato. [sotto]: ciò
 * che ne dice chi manda le domande.
 */
@Composable
internal fun VoceDelFilo(
    voce: Voce,
    oggi: LocalDate,
    stato: StatoDelFilo,
    azioni: List<Azione>,
    attesa: ErroreModello?,
    arrivo: Boolean,
    sotto: SottoIlMessaggio? = null,
) = Column {
    if (voce.nuovoGiorno) {
        BasicText(
            nome(giorno(voce.quando), oggi),
            Modifier.padding(start = Tema.margine, end = Tema.margine, top = 20.dp, bottom = 4.dp).semantics { heading() },
            style = Tema.testoTenue,
        )
    }
    when {
        voce.evento != null -> EventoDelFilo(voce.evento, voce.chiesto, oggi, stato, azioni, attesa, arrivo, sotto)
        voce.tolta != null -> RigaConComando(voce.tolta.frase(stato.annulli[voce.id]), "Rimetti") { stato.rimetti(voce.id) }
        else -> BasicText("Questa risposta l'hai tolta", Modifier.padding(horizontal = Tema.margine, vertical = 12.dp), style = Tema.testoTenue)
    }
}

private fun Tolta.frase(annullo: StatoDelFilo.Annullo?): String = when (val cosa = eventi.first().cosa) {
    is CosaNelFilo.Gruppo -> "${cosa.quanti} tolte dal filo"
    // Togliere non è annullare: chi la credesse disfatta se ne accorgerebbe quando suona.
    is CosaNelFilo.Azione -> when {
        cosa.annullata -> "Tolta dal filo"
        annullo == StatoDelFilo.Annullo.IN_CORSO -> "Tolta dal filo, la sto annullando…"
        else -> "Tolta dal filo, ma resta fatta"
    }
    else -> "Tolta dal filo"
}

@Composable
private fun EventoDelFilo(
    evento: Evento,
    chiesto: String?,
    oggi: LocalDate,
    stato: StatoDelFilo,
    azioni: List<Azione>,
    attesa: ErroreModello?,
    arrivo: Boolean,
    sotto: SottoIlMessaggio?,
) {
    val contesto = LocalContext.current
    val cosa = evento.cosa
    val quando = "${nome(giorno(evento.quando), oggi)}, ${ora(evento.quando)}"
    val menu = remember(evento, quando) { menu(contesto, evento, quando) { stato.togli(evento.id) } }
    val menuDi = remember(quando) { { nome: String, pezzo: Allegato -> menuDelPezzo(contesto, nome, pezzo) } }
    if (cosa is CosaNelFilo.Azione) return AzioneDelFilo(evento.id, cosa, ora(evento.quando), chiesto, menu, stato, azioni)
    MessaggioDelFilo(
        cosa,
        stato = when {
            attesa == null -> null
            attesa == ErroreModello.RETE -> "parte appena c'è rete"
            else -> attesa.frase
        },
        menu = menu,
        menuDi = menuDi,
        // Chi ha una schermata sua non ha righe da srotolare qui.
        giaAperto = arrivo && cosa is CosaNelFilo.Gruppo && cosa.schermata == null,
        sotto = sotto,
    )
}

/** Chiusa dice cosa e quando; toccata, cosa si era chiesto e «Annulla», se in quel momento si può davvero. */
@Composable
private fun AzioneDelFilo(id: Long, cosa: CosaNelFilo.Azione, ora: String, chiesto: String?, menu: Menu, stato: StatoDelFilo, azioni: List<Azione>) {
    var aperta by rememberSaveable { mutableStateOf(false) }
    val annullo = stato.annulli[id]
    val disfa = cosa.disfa
    // Se si può ancora lo sa solo l'azione, e cambia mentre si guarda: un timer suona.
    val siPuo by produceState<Boolean?>(null, aperta, annullo, cosa) {
        value = if (!aperta || disfa == null || cosa.annullata) null
        else runCatching { azioni.find { it.nome == disfa.azione }?.siAnnullaAncora(disfa.ricevuta) == true }.getOrDefault(false)
    }
    val righe = if (!aperta) emptyList() else listOfNotNull(
        chiesto?.let { "Avevi chiesto «$it»" },
        when {
            cosa.annullata -> null
            // Coi seguiti è una domanda o una cosa non ancora fatta: non c'è niente da annullare.
            disfa == null -> "Questa non si può annullare".takeIf { cosa.seguiti.isEmpty() }
            annullo == StatoDelFilo.Annullo.IN_CORSO -> "La sto annullando…"
            siPuo == false -> "Non si può più annullare"
            annullo == StatoDelFilo.Annullo.NON_RIUSCITO -> "Non sono riuscito ad annullarla: è rimasta com'era"
            else -> null
        },
    )
    MessaggioDelFilo(
        // Lo spazio che non va a capo: coi caratteri grandi l'ora non resta sola, col punto sulla riga prima.
        // Dove c'è «Annulla» il tocco apre la riga e non la cosa: senza, non lo si vedrebbe mai.
        cosa.copy(testo = "${cosa.testo} ·\u00a0$ora", tocco = cosa.tocco.takeIf { disfa == null }),
        stato = righe.joinToString("\n").ifEmpty { null },
        menu = menu,
        annulla = if (annullo == StatoDelFilo.Annullo.NON_RIUSCITO) "Riprova" else null,
        siAnnulla = siPuo == true && annullo != StatoDelFilo.Annullo.IN_CORSO,
        alAnnulla = { stato.annulla(id) },
        alSeguito = { stato.segui(id, it) },
        alTocco = { aperta = !aperta },
    )
}

/** Una riga di testo col suo comando in coda: si tocca in tutta la larghezza. */
@Composable
internal fun RigaConComando(testo: String?, comando: String, modifier: Modifier = Modifier, alTocco: () -> Unit) = Box(
    modifier.fillMaxWidth().premibile(alTocco = alTocco).heightIn(min = Tema.polpastrello).padding(horizontal = Tema.margine, vertical = 12.dp),
    contentAlignment = Alignment.CenterStart,
) {
    val stile = Tema.testoComando.toSpanStyle()
    BasicText(
        buildAnnotatedString {
            if (testo != null) append("$testo · ")
            withStyle(stile) { append(comando) }
        },
        style = Tema.testoTenue.copy(fontSize = if (testo == null) Tema.testo.fontSize else Tema.testoTenue.fontSize),
    )
}

private fun menu(contesto: Context, evento: Evento, quando: String, togli: () -> Unit): Menu {
    val cosa = evento.cosa
    val testo = when {
        cosa is CosaNelFilo.Risposta -> testoDaCopiare(cosa.testo)
        cosa is CosaNelFilo.Gruppo && cosa.soloQui -> ""
        else -> cosa.testoIntero
    }
    val comeTogliere = if (cosa is CosaNelFilo.Gruppo && cosa.quanti > 1) "Togli dal filo tutte e ${cosa.quanti}" else "Togli dal filo"
    return Menu(
        quando,
        voci = if (testo.isBlank()) emptyList() else copiaECondividi(contesto, testo),
        cosa = testo.ifBlank { null }?.let { CosaTrascinabile(it.lineSequence().first { riga -> riga.isNotBlank() }, Allegato.Testo(it)) },
        inFondo = listOf(VoceDiMenu(comeTogliere, togli)),
    )
}

private fun menuDelPezzo(contesto: Context, nome: String, pezzo: Allegato): Menu {
    val testo = if (pezzo is Allegato.Link) pezzo.indirizzo.removePrefix("mailto:") else (pezzo as Allegato.Testo).testo
    return Menu(nome, voci = copiaECondividi(contesto, testo), cosa = CosaTrascinabile(nome, pezzo))
}

private fun copiaECondividi(contesto: Context, testo: String) = listOf(
    VoceDiMenu("Copia") {
        contesto.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Filo", testo))
        // Da Android 13 lo dice già il telefono.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) Toast.makeText(contesto, "Copiato", Toast.LENGTH_SHORT).show()
    },
    VoceDiMenu("Condividi") {
        val manda = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, testo)
        contesto.startActivity(Intent.createChooser(manda, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    },
)
