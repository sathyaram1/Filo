package red.filo.app.aree.chiedi

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.flow.map
import red.filo.app.comune.Schermata
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.VoceDiPagina.Posto
import red.filo.app.comune.archivio.UsoDelModello
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.PassoDiAvvio
import red.filo.app.comune.contratti.VoceDiMenu

internal const val TETTO_DI_SPESA = "tetto_di_spesa"
internal const val MODELLO_DI_FILO = "modello_di_filo"

private const val SPIEGA_IL_TETTO = "Quanto può spendere Filo in un mese. Arrivato lì si ferma, anche per le domande che aspettavano, finché non lo alzi o il mese non finisce."
private const val SPIEGA_IL_MODELLO = "Chi risponde quando chiedi qualcosa a Filo. Per una domanda sola lo scegli tenendo premuto «Chiedi a Filo»."

/** Le quattro righe nella pagina di Filo. */
internal fun DomandeAFilo.vociDiPagina(): List<VoceDiPagina> = listOf(
    VoceDiPagina(
        Posto.MODELLO, "Chiave", SPIEGA_LA_CHIAVE,
        valore = chiave.stato.map { s ->
            val buona = s.coda?.let { "…$it" }
            when {
                s.daProvare -> listOfNotNull(buona, "la provo appena c'è rete").joinToString(" · ")
                s.rifiutata -> listOfNotNull(buona, "non va").joinToString(" · ")
                else -> buona ?: "Incolla"
            }
        },
        menu = {
            if (chiave.leggi() == null && !chiave.daProvare()) emptyList()
            else listOf(VoceDiMenu("Cambia") { inDisparte { incollaChiave() } }, VoceDiMenu("Togli la chiave") { chiave.togli() })
        },
        passo = PassoDiAvvio(
            PassoDiAvvio.Quale.CHIAVE, chiave.stato.map { if (it.daProvare) "Chiave incollata: la provo appena c'è rete" else "Incolla la chiave di Filo" },
            fatto = chiave.stato.map { it.coda != null }, conferma = "Fatto: la chiave va",
        ) { incollaChiave() },
    ) { incollaChiave() },
    VoceDiPagina(
        Posto.MODELLO, "Speso questo mese",
        "Lo conta il telefono, risposta per risposta. «Circa» vuol dire che una si è interrotta e il suo costo è stimato. Il conto ufficiale è quello di Anthropic.",
        valore = cassa.speso().map { it.scritto },
    ) {},
    VoceDiPagina(Posto.MODELLO, "Tetto", SPIEGA_IL_TETTO, valore = servizi.impostazioni.flusso(TETTO).map { "${dollari(it)} al mese" }) { servizi.navigazione.apri(TETTO_DI_SPESA) },
    VoceDiPagina(Posto.MODELLO, "Modello", SPIEGA_IL_MODELLO, valore = servizi.impostazioni.flusso(MODELLO).map { it.nome }) { servizi.navigazione.apri(MODELLO_DI_FILO) },
)

internal fun DomandeAFilo.schermate(): List<Schermata> = listOf(
    Schermata(TETTO_DI_SPESA) {
        val tetto by servizi.impostazioni.flusso(TETTO).collectAsStateWithLifecycle(servizi.impostazioni.leggi(TETTO))
        SceltaDelTetto(tetto) {
            servizi.impostazioni.scrivi(TETTO, it)
            servizi.navigazione.indietro()
        }
    },
    Schermata(MODELLO_DI_FILO) {
        val scelto by servizi.impostazioni.flusso(MODELLO).collectAsStateWithLifecycle(servizi.impostazioni.leggi(MODELLO))
        val usati by remember { cassa.ultimiGiorni() }.collectAsStateWithLifecycle(emptyList<UsoDelModello>())
        SceltaDelModello(ModelloClaude.entries.map { m -> RigaModello(m, tempi.scritto(m), cassa.alMese(m, usati)) }, scelto) {
            servizi.impostazioni.scrivi(MODELLO, it)
            servizi.navigazione.indietro()
        }
    },
)

private val TETTI = listOf(5, 10, 20, 30, 50, 100, 200)

@Composable
internal fun SceltaDelTetto(adesso: Int, alTocco: (Int) -> Unit) = Elenco {
    // Un valore scritto altrove che non è nell'elenco si vede lo stesso.
    (TETTI + adesso).distinct().sorted().forEach { t ->
        val scritto = "${dollari(t)} al mese"
        RigaDiTesto(scritto, accesa = t == adesso, menu = Menu(scritto, SPIEGA_IL_TETTO)) { alTocco(t) }
    }
}

internal class RigaModello(val modello: ModelloClaude, val tempo: String, val alMese: Long?)

@Composable
internal fun SceltaDelModello(righe: List<RigaModello>, scelto: ModelloClaude, alTocco: (ModelloClaude) -> Unit) = Elenco {
    righe.forEach { r ->
        val costo = r.alMese?.let { "${circa(it)} al mese" } ?: "—"
        val spiega = "$SPIEGA_IL_MODELLO La stima al mese viene da quanto hai usato Filo negli ultimi trenta giorni, il tempo dalle risposte arrivate su questo telefono."
        // Costo e tempo stanno nel valore, che va a capo: sotto il nome, col carattere grande, si taglierebbero.
        val menu = Menu("${r.modello.nome} · ${r.modello.adatto}", spiega)
        RigaDiTesto(r.modello.nome, sotto = r.modello.adatto, valore = "$costo\n${r.tempo}", accesa = r.modello == scelto, menu = menu) { alTocco(r.modello) }
    }
}

/** Dal basso, dove arriva il pollice. */
@Composable
private fun Elenco(righe: @Composable () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.Bottom) { righe() }
}
