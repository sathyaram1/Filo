package red.filo.app.aree.sopraleapp

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.Clipboard
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.LocalTextToolbar
import androidx.compose.ui.platform.TextToolbar
import androidx.compose.ui.platform.TextToolbarStatus
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import red.filo.app.comune.Bozza
import red.filo.app.comune.FrasiAMeta
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.EsitoAnnulla
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.fai
import red.filo.app.comune.nelFilo
import red.filo.app.comune.puliti
import red.filo.app.comune.senzaModello

/** Le sole che partono senza sbloccare: non mostrano dati. È un elenco e non lo decide il modello, perché una frase può essere scritta per ingannarlo. */
private val SENZA_SBLOCCARE = setOf("metti_timer", "metti_sveglia", "torcia")

/** La barra a telefono bloccato. Ha una bozza sua: quella di tutti mostrerebbe a chi passa ciò che si stava scrivendo. */
internal class DaBloccato(private val servizi: Servizi) {
    /** [grande]: la cosa capita, per accorgersi di un 2 al posto di un 12. [disfa]: la parola che la toglie, se si può. */
    data class Fatta(val grande: String, val sotto: String? = null, val disfa: String? = null, val evento: Long? = null)

    val bozza = Bozza()
    var fatta by mutableStateOf<Fatta?>(null)

    /** La frase per cui serve lo sblocco. Cambiata una lettera è un'altra frase, e si riprova. */
    var daSbloccare by mutableStateOf<String?>(null)

    private var lasciata: Bozza.Contenuto? = null
    private var inCorso = false

    fun manda() {
        val frase = bozza.contenuto.value.testo
        if (frase.isBlank() || inCorso) return
        inCorso = true
        fatta = null
        // Continua anche se la finestra si chiude: un timer a metà non si lascia.
        servizi.ambito.launch { try { prova(frase) } finally { inCorso = false } }
    }

    private suspend fun prova(frase: String) {
        val scritta = System.currentTimeMillis()
        val intesa = senzaModello(frase, emptyList(), servizi.aree::capisci)?.takeIf { it.azione.nome in SENZA_SBLOCCARE }
        val anteprima = intesa?.let { it.azione.anteprima(it.azione.puliti(it.argomenti, scritta)) }
        if (intesa == null || anteprima == null) { daSbloccare = frase; return }
        val esito = intesa.azione.fai(intesa.argomenti, scritta)
        if (esito !is EsitoAzione.Fatta) {
            // Non è successo niente: la frase resta, e ciò che c'è da scegliere si sceglie da sbloccato.
            fatta = Fatta(anteprima.frase, esito.frase)
            daSbloccare = frase
            return
        }
        // Una lettera scritta intanto è la frase dopo.
        if (bozza.contenuto.value.testo == frase) bozza.prendiTutto()
        val domanda = servizi.filo.aggiungi(CosaNelFilo.Domanda(frase.trim()), scritta)
        val evento = servizi.filo.aggiungi(esito.nelFilo(intesa.azione.nome, domanda.id))
        fatta = if (intesa.azione.soloSubito) Fatta(esito.frase, null, esito.annulla.takeIf { esito.ricevuta != null }, evento.id)
        else Fatta(anteprima.frase, esito.frase, esito.annulla.takeIf { esito.ricevuta != null }, evento.id)
    }

    fun annulla() {
        val cosa = fatta ?: return
        val evento = cosa.evento ?: return
        fatta = cosa.copy(disfa = null)
        servizi.ambito.launch {
            val riuscita = servizi.filo.annulla(evento) == EsitoAnnulla.ANNULLATA
            fatta = cosa.copy(sotto = if (riuscita) "Annullata" else "Non sono riuscito ad annullarla", disfa = null)
        }
    }

    /** Chiusa con una frase a metà: si ritrova fra i risultati, da sbloccato. */
    fun lascia() {
        val com = bozza.contenuto.value.takeIf { !it.vuoto } ?: return
        FrasiAMeta(servizi.contesto).lascia(com, lettere = false)
        lasciata = com
    }

    /** Ancora qui: la frase è nella barra, e non anche fra quelle lasciate. */
    fun riprendi() {
        lasciata?.let(FrasiAMeta(servizi.contesto)::togli)
        lasciata = null
    }
}

@Composable
internal fun BarraDaBloccato(stato: DaBloccato, chiudi: () -> Unit, sblocca: () -> Unit) {
    val scritto by stato.bozza.contenuto.collectAsState()
    BackHandler(onBack = chiudi)
    // Ciò che si è copiato è un dato come gli altri: chi passa non lo incolla qui per leggerlo.
    val appunti = LocalClipboard.current
    CompositionLocalProvider(LocalClipboard provides remember(appunti) { NienteDaIncollare(appunti) }, LocalTextToolbar provides NessunMenu) {
        InBasso(chiudi, barra = { modifier -> Barra(stato.bozza, stato::manda, modifier) }) {
            stato.fatta?.let { fatta ->
                BasicText(
                    fatta.grande, Modifier.padding(horizontal = Tema.margine).padding(top = 12.dp, bottom = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
                    style = Tema.testo.copy(fontSize = 28.sp, lineHeight = 34.sp),
                )
                fatta.sotto?.let { BasicText(it, Modifier.padding(horizontal = Tema.margine).padding(bottom = 8.dp), style = Tema.testoTenue) }
                fatta.disfa?.let { RigaDiTesto(it, comando = true, alTocco = stato::annulla) }
            }
            if (stato.daSbloccare == scritto.testo) RigaDiTesto("Sblocca per continuare", comando = true, alTocco = sblocca)
        }
    }
}

private class NienteDaIncollare(vera: Clipboard) : Clipboard {
    @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION") // L'interfaccia lo chiede ancora.
    override val nativeClipboard = vera.nativeClipboard
    override suspend fun getClipEntry(): ClipEntry? = null
    override suspend fun setClipEntry(clipEntry: ClipEntry?) {}
}

private object NessunMenu : TextToolbar {
    override val status = TextToolbarStatus.Hidden
    override fun hide() {}
    override fun showMenu(rect: Rect, onCopyRequested: (() -> Unit)?, onPasteRequested: (() -> Unit)?, onCutRequested: (() -> Unit)?, onSelectAllRequested: (() -> Unit)?) {}
}
