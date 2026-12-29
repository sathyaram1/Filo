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
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import red.filo.app.comune.Schermata
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.VoceDiPagina.Posto
import red.filo.app.comune.archivio.UsoDelModello
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.USA_UNA_CHIAVE
import red.filo.app.comune.contratti.VoceDiMenu

internal const val TETTO_DI_SPESA = "tetto_di_spesa"
internal const val MODELLO_DI_FILO = "modello_di_filo"

private const val SPIEGA_IL_TETTO = "Quanto può spendere Filo in un mese. Arrivato lì si ferma, anche per le domande che aspettavano, finché non lo alzi o il mese non finisce."
private const val SPIEGA_IL_MODELLO = "Chi risponde quando chiedi qualcosa a Filo. Per una domanda sola lo scegli tenendo premuto «Chiedi a Filo»."

/** Chi non ha una chiave sua vede solo il modello, e in fondo dove metterne una: chiave, speso e tetto non sono affar suo. */
internal fun DomandeAFilo.vociDiPagina(): List<VoceDiPagina> {
    val ceNeUna = chiave.stato.map { it.coda != null || it.daProvare }
    val pagaLui = chiave.stato.map { it.tua || accesso == null }
    return listOf(
        VoceDiPagina(
            Posto.MODELLO, "La tua chiave", SPIEGA_LA_CHIAVE,
            valore = chiave.stato.map { s ->
                val come = when {
                    s.daProvare -> "la provo appena c'è rete"
                    !s.tua -> "non la uso"
                    s.rifiutata -> "non va"
                    else -> null
                }
                listOfNotNull(s.coda?.let { "…$it" }, come).joinToString(" · ")
            },
            menu = {
                listOfNotNull(
                    VoceDiMenu("Cambia") { inDisparte { incollaChiave() } },
                    VoceDiMenu(SENZA_CHIAVE) { senzaChiave() }.takeIf { chiave.tua && accesso != null },
                    VoceDiMenu("Togli la chiave") { chiave.togli() },
                )
            },
            visibile = ceNeUna,
        ) { if (chiave.tua) incollaChiave() else chiave.mettiDaParte(false) },
        VoceDiPagina(
            Posto.MODELLO, "Speso questo mese",
            "Lo conta il telefono, risposta per risposta. «Circa» vuol dire che una si è interrotta e il suo costo è stimato. Il conto ufficiale è quello di Anthropic.",
            valore = cassa.speso().map { it.scritto }, visibile = pagaLui,
        ) {},
        VoceDiPagina(
            Posto.MODELLO, "Tetto", SPIEGA_IL_TETTO, valore = servizi.impostazioni.flusso(TETTO).map { "${dollari(it)} al mese" }, visibile = pagaLui,
        ) { servizi.navigazione.apri(TETTO_DI_SPESA) },
        VoceDiPagina(Posto.MODELLO, "Modello", SPIEGA_IL_MODELLO, valore = modelloDiSempre()) { servizi.navigazione.apri(MODELLO_DI_FILO) },
        VoceDiPagina(Posto.MODELLO, USA_UNA_CHIAVE, SPIEGA_LA_CHIAVE, visibile = ceNeUna.map { !it }) { incollaChiave() },
    )
}

private fun DomandeAFilo.modelloDiSempre(): Flow<String> {
    val scritti = servizi.impostazioni.run { combine(flusso(MODELLO), flusso(MODELLO_DEL_POSTO), ::Pair) }
    return combine(scritti, chiave.stato, accesso?.regia ?: flowOf(null)) { (suo, delPosto), chiave, regia -> if (chiave.tua || regia == null) suo.nome else regia.scelto(delPosto).nome }
}

internal fun DomandeAFilo.schermate(): List<Schermata> = listOf(
    Schermata(TETTO_DI_SPESA) {
        val tetto by servizi.impostazioni.flusso(TETTO).collectAsStateWithLifecycle(servizi.impostazioni.leggi(TETTO))
        SceltaDelTetto(tetto) {
            servizi.impostazioni.scrivi(TETTO, it)
            servizi.navigazione.indietro()
        }
    },
    Schermata(MODELLO_DI_FILO) {
        val posto = accesso.takeIf { !rispondeLaChiave }
        if (posto != null) {
            val scelto by servizi.impostazioni.flusso(MODELLO_DEL_POSTO).collectAsStateWithLifecycle(servizi.impostazioni.leggi(MODELLO_DEL_POSTO))
            val regia by posto.regia.collectAsStateWithLifecycle()
            SceltaDelModello(regia.modelli.map { RigaModello(it.id, it.nome, ModelloClaude.di(it.id)?.adatto, it.consumo, tempi.scritto(it.id)) }, regia.scelto(scelto).id, SPIEGA_COL_POSTO) {
                // Scegliere quello dell'owner vuol dire seguirlo, anche quando lo cambia.
                servizi.impostazioni.scrivi(MODELLO_DEL_POSTO, if (it == regia.predefinito.id) "" else it)
                servizi.navigazione.indietro()
            }
            return@Schermata
        }
        val scelto by servizi.impostazioni.flusso(MODELLO).collectAsStateWithLifecycle(servizi.impostazioni.leggi(MODELLO))
        val usati by remember { cassa.ultimiGiorni() }.collectAsStateWithLifecycle(emptyList<UsoDelModello>())
        SceltaDelModello(ModelloClaude.entries.map { m -> m.riga(tempi.scritto(m.name), cassa.alMese(m, usati)) }, scelto.name, SPIEGA_CHI_PAGA) {
            servizi.impostazioni.scrivi(MODELLO, ModelloClaude.valueOf(it))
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

internal const val SPIEGA_CHI_PAGA = "La stima al mese viene da quanto hai usato Filo negli ultimi trenta giorni, il tempo dalle risposte arrivate su questo telefono."
internal const val SPIEGA_COL_POSTO = "Quelli che consumano poco fanno durare di più la tua settimana. Il tempo viene dalle risposte arrivate su questo telefono."

/** [id]: ciò che si salva scegliendola. */
internal class RigaModello(val id: String, val nome: String, val adatto: String?, val costo: String, val tempo: String)

internal fun ModelloClaude.riga(tempo: String, alMese: Long?) = RigaModello(name, nome, adatto, alMese?.let { "${circa(it)} al mese" } ?: "—", tempo)

@Composable
internal fun SceltaDelModello(righe: List<RigaModello>, scelto: String, spiega: String, alTocco: (String) -> Unit) = Elenco {
    righe.forEach { r ->
        // Costo e tempo stanno nel valore, che va a capo: sotto il nome, col carattere grande, si taglierebbero.
        val menu = Menu(listOfNotNull(r.nome, r.adatto).joinToString(" · "), "$SPIEGA_IL_MODELLO $spiega")
        RigaDiTesto(r.nome, sotto = r.adatto, valore = "${r.costo}\n${r.tempo}", accesa = r.id == scelto, menu = menu) { alTocco(r.id) }
    }
}

/** Dal basso, dove arriva il pollice. */
@Composable
private fun Elenco(righe: @Composable () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.Bottom) { righe() }
}
