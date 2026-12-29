package red.filo.app.aree.voce

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import java.util.Locale
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import org.json.JSONObject
import red.filo.app.comune.Schermata
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.VoceDiPagina.Posto
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Impostazioni
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.VoceDiMenu

internal const val MICROFONO = "microfono"
internal const val SILENZIO_DEL_MICROFONO = "microfono_silenzio"
internal const val ATTESA_DEL_MICROFONO = "microfono_attesa"

private const val DA_SOLA = "Parte da sola"
private const val DA_CORREGGERE = "Resta da correggere"
private const val SPIEGA_PARTE = "Cosa succede quando hai finito di parlare. Se parte da sola hai comunque un attimo per fermarla. Se resta da correggere aspetta nella barra finché non tocchi l'invio."
private const val SPIEGA_SILENZIO = "Quanto silenzio serve perché Filo capisca che hai finito. Se ti fermi spesso a pensare, alzalo."
private const val SPIEGA_ATTESA = "Quanto tempo hai per leggere ciò che Filo ha capito, e fermarlo, prima che la richiesta parta."

internal fun secondi(quanti: Int) = when (quanti) { 0 -> "Niente"; 1 -> "1 secondo"; else -> "$quanti secondi" }

private fun dollari(micro: Long) = String.format(Locale.ITALY, if (micro in 1..9_999) "%.4f $" else "%.2f $", micro / 1_000_000.0)

/** La pressione lunga sul microfono e sull'invio (6.15): ciò che si cambia mentre si detta. */
internal fun AllaBarra.menuDelMicrofono(): Flow<Menu> = combine(
    impostazioni.flusso(PARTE_DA_SOLA), impostazioni.flusso(SILENZIO), impostazioni.flusso(ATTESA), impostazioni.flusso(CHI_TRASCRIVE),
) { sola, silenzio, attesa, _ ->
    fun scelta(testo: String, vale: Boolean) = VoceDiMenu(if (sola == vale) "✓ $testo" else testo) { impostazioni.scrivi(PARTE_DA_SOLA, vale) }
    Menu(
        "Parla a Filo", "Trascrive ${chiTrascrive()}, e l'audio si cancella subito dopo.",
        listOf(
            scelta(DA_SOLA, true), scelta(DA_CORREGGERE, false),
            VoceDiMenu("Quando mi fermo, aspetta · ${secondi(silenzio)}") { servizi.navigazione.apri(SILENZIO_DEL_MICROFONO) },
            VoceDiMenu("Prima di partire, aspetta · ${secondi(attesa)}") { servizi.navigazione.apri(ATTESA_DEL_MICROFONO) },
        ),
    )
}

private val AllaBarra.spiegaLaChiave get() = "Con la sua chiave compare il microfono nella barra: parli e Filo scrive. È una chiave di OpenRouter, diversa da quella di Filo. " +
    "L'audio va a ${chiTrascrive()} e si cancella appena diventa testo. Un'ora di parlato costa pochi centesimi."

internal fun AllaBarra.vociDiPagina(): List<VoceDiPagina> = listOf(
    VoceDiPagina(
        Posto.MODELLO, "Chiave della voce, facoltativa", spiegaLaChiave,
        valore = combine(chiave.stato, impostazioni.flusso(SPESO)) { s, speso ->
            if (s.coda == null) "Incolla" else listOf("…${s.coda}", if (s.rifiutata) "non va" else trascrittore.spesi(speso)?.let(::dollari) ?: "—").joinToString(" · ")
        },
        stato = { "Accanto alla chiave c'è quanto hai speso questo mese per la voce.".takeIf { chiave.leggi() != null } },
        menu = {
            if (chiave.leggi() == null) emptyList()
            else listOf(VoceDiMenu("Cambia") { servizi.ambito.launch { incollaLaChiave() } }, VoceDiMenu("Togli") { chiave.togli() })
        },
    ) { incollaLaChiave() },
    VoceDiPagina(
        Posto.MODELLO, "Microfono", SPIEGA_PARTE,
        valore = impostazioni.flusso(PARTE_DA_SOLA).map { if (it) DA_SOLA else DA_CORREGGERE },
    ) { servizi.navigazione.apri(MICROFONO) },
)

internal suspend fun AllaBarra.incollaLaChiave() {
    val copiato = attrezzi.telefono.copiato().orEmpty()
    val cera = chiave.leggi() != null
    val esito = chiave.metti(copiato)
    if (esito == Chiave.Esito.BUONA) trascrittore.prepara()
    attrezzi.telefono.dici(
        when (esito) {
            Chiave.Esito.BUONA -> "La chiave va bene: il microfono è nella barra"
            Chiave.Esito.NON_BUONA -> if (cera) "Questa chiave non va. Resta quella di prima" else "Questa chiave non va: controlla di averla copiata intera"
            Chiave.Esito.LA_PROVO_DOPO -> if (cera) "Senza rete non posso provarla. Resta quella di prima" else "Senza rete non posso provarla: la provo al primo uso"
            Chiave.Esito.NON_E_UNA_CHIAVE -> "Copia prima la chiave di OpenRouter, poi tocca di nuovo qui"
        },
    )
}

internal fun AllaBarra.schermate(): List<Schermata> = listOf(
    Schermata(MICROFONO) {
        val sola by impostazioni.flusso(PARTE_DA_SOLA).collectAsStateWithLifecycle(impostazioni.leggi(PARTE_DA_SOLA))
        val silenzio by impostazioni.flusso(SILENZIO).collectAsStateWithLifecycle(impostazioni.leggi(SILENZIO))
        val attesa by impostazioni.flusso(ATTESA).collectAsStateWithLifecycle(impostazioni.leggi(ATTESA))
        SceltaDelMicrofono(sola, silenzio, attesa, { impostazioni.scrivi(PARTE_DA_SOLA, it) }, servizi.navigazione::apri)
    },
    inSecondi(SILENZIO_DEL_MICROFONO, SILENZIO, 1..8, SPIEGA_SILENZIO),
    inSecondi(ATTESA_DEL_MICROFONO, ATTESA, 0..10, SPIEGA_ATTESA),
)

private fun AllaBarra.inSecondi(nome: String, quale: Impostazione<Int>, fra: IntRange, spiega: String) = Schermata(nome) {
    val adesso by impostazioni.flusso(quale).collectAsStateWithLifecycle(impostazioni.leggi(quale))
    SceltaDeiSecondi(fra, adesso, spiega) {
        impostazioni.scrivi(quale, it)
        servizi.navigazione.indietro()
    }
}

@Composable
internal fun SceltaDelMicrofono(sola: Boolean, silenzio: Int, attesa: Int, allaScelta: (Boolean) -> Unit, apri: (String) -> Unit) = Elenco {
    RigaDiTesto(DA_SOLA, accesa = sola, menu = Menu(DA_SOLA, SPIEGA_PARTE)) { allaScelta(true) }
    RigaDiTesto(DA_CORREGGERE, accesa = !sola, menu = Menu(DA_CORREGGERE, SPIEGA_PARTE)) { allaScelta(false) }
    RigaDiTesto("Quando mi fermo, aspetta", valore = secondi(silenzio), menu = Menu("Quando mi fermo, aspetta", SPIEGA_SILENZIO)) { apri(SILENZIO_DEL_MICROFONO) }
    RigaDiTesto("Prima di partire, aspetta", valore = secondi(attesa), menu = Menu("Prima di partire, aspetta", SPIEGA_ATTESA)) { apri(ATTESA_DEL_MICROFONO) }
}

@Composable
internal fun SceltaDeiSecondi(fra: IntRange, adesso: Int, spiega: String, alTocco: (Int) -> Unit) = Elenco {
    fra.forEach { s -> RigaDiTesto(secondi(s), accesa = s == adesso, menu = Menu(secondi(s), spiega)) { alTocco(s) } }
}

/** Dal basso, dove arriva il pollice. */
@Composable
private fun Elenco(righe: @Composable () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.Bottom) { righe() }
}

/** Le stesse scelte, a parole: «quando parlo lascia il testo da correggere». */
internal class CambiaMicrofono(private val impostazioni: Impostazioni) : Azione {
    // Resta scritto nel filo: non si cambia.
    override val nome = "cambia_microfono"
    override val descrizione = "Cambia come si comporta il microfono nella barra di Filo, e la voce che legge le risposte. Dai solo ciò che l'utente vuole cambiare"
    override val parametri = listOf(
        Parametro("parte_da_sola", "true: finito di parlare la richiesta parte da sola dopo un attimo; false: resta nella barra da correggere", Parametro.Tipo.SI_NO, false),
        Parametro("silenzio", "Secondi di silenzio dopo cui l'ascolto si chiude, da 1 a 8", Parametro.Tipo.INTERO, false),
        Parametro("attesa", "Secondi per fermare la richiesta prima che parta, da 0 a 10", Parametro.Tipo.INTERO, false),
        Parametro("velocita", "Velocità della voce che legge, in percentuale: 100 è quella normale, da 50 a 200", Parametro.Tipo.INTERO, false),
    )
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    private val numeri = mapOf("silenzio" to SILENZIO, "attesa" to ATTESA, "velocita" to VELOCITA)

    private fun frase(o: JSONObject): String = listOfNotNull(
        if (o.isNull("parte_da_sola")) null else if (o.optBoolean("parte_da_sola")) "Quando parli, la richiesta parte da sola" else "Quando parli, il testo resta nella barra da correggere",
        o.numero("silenzio")?.let { "L'ascolto si chiude dopo ${secondi(it)} di silenzio" },
        o.numero("attesa")?.let { if (it == 0) "La richiesta parte subito" else "La richiesta parte dopo ${secondi(it)}" },
        o.numero("velocita")?.let { "La voce legge al $it%" },
    ).joinToString("\n")

    private fun JSONObject.numero(nome: String) = if (isNull(nome)) null else optInt(nome)

    /** Com'è [quali] adesso: è anche la ricevuta con cui si annulla. */
    private fun com(quali: JSONObject) = JSONObject().apply {
        if (!quali.isNull("parte_da_sola")) put("parte_da_sola", impostazioni.leggi(PARTE_DA_SOLA))
        numeri.forEach { (nome, quale) -> if (!quali.isNull(nome)) put(nome, impostazioni.leggi(quale)) }
    }

    private fun scrivi(o: JSONObject) {
        if (!o.isNull("parte_da_sola")) impostazioni.scrivi(PARTE_DA_SOLA, o.optBoolean("parte_da_sola"))
        numeri.forEach { (nome, quale) -> o.numero(nome)?.let { impostazioni.scrivi(quale, it) } }
    }

    override fun cosaSuccede(argomenti: JSONObject) = frase(argomenti)

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val prima = com(argomenti)
        if (prima.length() == 0) return EsitoAzione.NonRiuscita("Non so cosa cambiare del microfono")
        scrivi(argomenti)
        // Oltre i limiti resta il limite: si dice ciò che vale davvero.
        return EsitoAzione.Fatta(frase(com(argomenti)), ricevuta = prima.toString())
    }

    override suspend fun annulla(ricevuta: String): Boolean = true.also { scrivi(JSONObject(ricevuta)) }
}
