package red.filo.app.aree.diventarecasa

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.widget.Toast
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.coroutines.delay
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.PassoDiAvvio
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.VoceDiMenu

/** Le voci di quest'area: la casa, e ciò che Filo può vedere. */
internal fun vociDiCasa(servizi: Servizi): List<VoceDiPagina> = listOf(voceCasa(servizi), voceUso(servizi), voceNotifiche(servizi), vocePersone(servizi))

private fun voceCasa(servizi: Servizi): VoceDiPagina {
    val case = CaseDelTelefono(servizi.contesto)
    fun accesa() = servizi.permessi.stato(Permesso.CASA) == StatoPermesso.DATO
    suspend fun chiedi() {
        case.ricorda()
        servizi.permessi.chiedi(Permesso.CASA)
        Ritorni.segna()
    }
    return VoceDiPagina(
        VoceDiPagina.Posto.CASA,
        "Filo è la casa",
        "Il tasto casa apre Filo. La casa di prima resta com'era, con icone e cartelle: spegni qui per ritrovarla. Telefonate e sveglie funzionano come sempre.",
        valore = Ritorni.conta.map { if (accesa()) "Acceso" else listOfNotNull("Spento", case.attuale()?.let { "ora è ${it.nome}" }).joinToString(", ") },
        prima = { if (accesa()) case.daScegliere() else null },
        passo = PassoDiAvvio(PassoDiAvvio.Quale.CASA, flowOf(Permesso.CASA.motivo), Ritorni.conta.map { accesa() }, "Fatto: il tasto casa ora porta qui", ::chiedi),
    ) {
        if (!accesa()) return@VoceDiPagina chiedi()
        case.restituisci()
        // Android sposta il ruolo con comodo, e Filo intanto non esce: l'interruttore cambia solo quando è vero.
        withTimeoutOrNull(10_000) { while (accesa()) delay(200) }
        Ritorni.segna()
    }
}

private fun vocePermesso(
    servizi: Servizi, permesso: Permesso, nome: String, spiegazione: String, quale: PassoDiAvvio.Quale? = null, conferma: String = "", menu: () -> List<VoceDiMenu> = { emptyList() },
): VoceDiPagina {
    val passo = PassoPermesso(servizi, permesso)
    return VoceDiPagina(
        VoceDiPagina.Posto.COSA_VEDE_FILO, nome, spiegazione,
        valore = Ritorni.conta.map { if (passo.dato) "Acceso" else "Spento" },
        prima = passo::guida,
        menu = menu,
        passo = quale?.let { PassoDiAvvio(it, passo.testo(permesso.motivo), Ritorni.conta.map { passo.dato }, conferma, passo::avanti) },
        alTocco = passo::cambia,
    )
}

private fun voceUso(servizi: Servizi) = vocePermesso(
    servizi, Permesso.USO_DELLE_APP, "Vede quali app usi",
    "Con l'uso dei giorni passati Filo ti mette sotto il dito le quattro app giuste. Esce solo, di notte, quale app hai aperto dopo una ricerca a vuoto: si spegne da «Impara di notte». Senza, si basa su ciò che apri da Filo.",
    PassoDiAvvio.Quale.USO_DELLE_APP, "Fatto: ora vedo quali app usi",
)

private fun voceNotifiche(servizi: Servizi): VoceDiPagina {
    val attivo = RestareAttivo(servizi.contesto)
    return vocePermesso(
        servizi, Permesso.NOTIFICHE, "Legge le notifiche",
        "Da solo questo permesso le fa ritrovare nel filo, una riga al giorno: il testo non esce dal telefono, che suona come sempre. Per toglierne il rumore c'è una riga a parte. " +
            "Codici e link di accesso sono coperti, e di banche, pagamenti e salute resta scritto solo che è arrivata una notifica. " +
            "Un messaggio cancellato da chi l'ha mandato sparisce anche da qui, se la sua notifica era ancora nella tendina.",
        PassoDiAvvio.Quale.NOTIFICHE, "Fatto: ora vedo le notifiche",
    ) {
        listOf(VoceDiMenu(if (attivo.senzaLimiti) "Posso restare attivo in sottofondo · Controlla" else "Il telefono può chiudermi in sottofondo · Evita") {
            attivo.guida?.let { Toast.makeText(servizi.contesto, it, Toast.LENGTH_LONG).show() }
            attivo.apri()
        })
    }
}

private fun vocePersone(servizi: Servizi) = vocePermesso(
    servizi, Permesso.PERSONE, "Cerca fra le persone",
    "Scrivi un nome e Filo trova la persona nella rubrica. La rubrica resta sul telefono. Escono il nome e il numero di chi chiami, o a cui scrivi, con Filo: vanno ad Anthropic con le domande dei tre giorni dopo. Di notte esce il nome di chi hai aperto, o contattato con Filo, dopo una ricerca a vuoto, e si spegne da «Impara di notte». Senza, la ricerca trova app e impostazioni.",
)

/**
 * Le impostazioni: le voci di tutte le aree, e in fondo perché Filo si è chiuso l'ultima volta, se è successo. [arrivo]: il
 * testo della voce che si cercava, da portare in vista.
 */
@Composable
internal fun PaginaDiFilo(servizi: Servizi, arrivo: String? = null) {
    val riserva = remember { Riserva(servizi.contesto) }
    var chiusura by remember { mutableStateOf(riserva.chiusura()) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        servizi.aree.vociDiPagina.forEach { Voce(servizi, it, arrivo == it.testo) }
        chiusura?.let {
            val testo = "Filo si è chiuso ${momento(it.quando, System.currentTimeMillis())}"
            RigaDiTesto(testo, menu = menuDellaChiusura(servizi.contesto, testo, it) { riserva.dimenticaChiusura(); chiusura = null }) { servizi.navigazione.apri(Avvisi.CHIUSURA) }
        }
    }
}

@Composable
private fun Voce(servizi: Servizi, voce: VoceDiPagina, arrivo: Boolean) {
    val ambiente = LocalAmbiente.current
    val siVede by remember(voce) { voce.siVede?.catch { emit(false) } ?: flowOf(true) }.collectAsState(voce.siVede == null)
    if (!siVede) return
    // Una voce rotta non porta via le altre: il suo valore è sconosciuto.
    val valore by remember(voce) { voce.valore.catch { emit("—") } }.collectAsState(null)
    val sotto by remember(voce) { voce.sotto?.catch { emit(null) } ?: flowOf(null) }.collectAsState(null)
    var dove by remember { mutableStateOf(Rect.Zero) }
    val inVista = remember { BringIntoViewRequester() }
    if (arrivo) LaunchedEffect(sotto != null || voce.sotto == null) { inVista.bringIntoView() }
    fun fai() { servizi.ambito.launch { voce.alTocco() } }
    RigaDiTesto(voce.testo, Modifier.bringIntoViewRequester(inVista).onGloballyPositioned { dove = it.boundsInRoot() }, sotto = sotto, intera = voce.sotto != null, valore = valore, menu = Menu(voce.testo, listOfNotNull(voce.spiegazione, voce.stato()).joinToString(" "), voce.menu())) {
        when (val prima = voce.prima()) {
            null -> fai()
            else -> ambiente.apri(Menu(voce.testo, prima, listOf(VoceDiMenu("Apri", ::fai))), dove)
        }
    }
}

@Composable
internal fun UltimaChiusura(servizi: Servizi) {
    val riserva = remember { Riserva(servizi.contesto) }
    val chiusura = remember { riserva.chiusura() } ?: return
    val testo = "Filo si è chiuso ${momento(chiusura.quando, System.currentTimeMillis())}"
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        MessaggioDelFilo(
            CosaNelFilo.Nota("$testo. I tuoi dati sono rimasti com'erano.\n\nQui sotto c'è ciò che serve a chi costruisce Filo per capire il perché:\n\n${chiusura.testo}"),
            menu = menuDellaChiusura(servizi.contesto, testo, chiusura) { riserva.dimenticaChiusura(); servizi.navigazione.indietro() },
        )
    }
}

private fun menuDellaChiusura(contesto: Context, titolo: String, chiusura: Riserva.Chiusura, togli: () -> Unit): Menu {
    val testo = "$titolo\n${chiusura.testo}"
    return Menu(
        titolo,
        "Non contiene niente di tuo: solo il punto del programma che si è fermato, la versione e il modello del telefono",
        listOf(
            VoceDiMenu("Copia") { contesto.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(titolo, testo)) },
            VoceDiMenu("Condividi") { apriLaPrima(contesto, listOf(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, testo), null))) },
            VoceDiMenu("Togli", togli),
        ),
    )
}
