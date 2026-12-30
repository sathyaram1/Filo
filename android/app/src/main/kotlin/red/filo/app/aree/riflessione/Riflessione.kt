package red.filo.app.aree.riflessione

import android.util.Log
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.VoceDiPagina.Posto
import red.filo.app.comune.circa
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Offerto
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.comune.mesi
import red.filo.app.comune.scritta

/** Di notte, in carica: le ricerche andate a vuoto e le parole delle app (5.12). */
object Riflessione : Area {
    override val nome = "riflessione"
    override val impostazioni = listOf(ACCESA, SPENTI, MODELLO)

    override fun azioni(servizi: Servizi): List<Azione> = listOf(ApriLeCoseImparate(servizi), AnnullaLeCoseImparate(servizi), ImparaDiNotte(servizi))
    override fun fonti(servizi: Servizi): List<FonteDiRicerca> = listOf(FraIRisultati)
    override fun schermate(servizi: Servizi) = listOf(
        Schermata(SCHERMATA_COSE) { CoseImparate(servizi, it) },
        Schermata(SCHERMATA_PERCHE) { giorno -> giorno?.let { PercheDiNotte(servizi, it) } },
    )

    override fun vociDiPagina(servizi: Servizi): List<VoceDiPagina> {
        val argomenti = Argomento.tutti(servizi.contesto)
        val spenti = servizi.impostazioni.flusso(SPENTI)
        val accesa = servizi.impostazioni.flusso(ACCESA)
        val generale = VoceDiPagina(
            Posto.COSA_VEDE_FILO, IN_GENERALE,
            "Una volta per notte, col telefono in carica e fermo, rileggo la giornata e imparo. Se riprendi in mano il telefono mi fermo. La mattina nel filo c'è cosa ho imparato, e ogni cosa si annulla.",
            valore = combine(accesa, spesoQuestoMese(servizi)) { si, spesa -> if (spesa.microdollari == 0L && !siPaga(servizi)) seAcceso(si) else "${seAcceso(si)} · ${spesa.scritta} questo mese" },
            sotto = combine(servizi.argomentiPossibili(argomenti), spenti) { possibili, no ->
                possibili.filter { it.nome !in no.nomi() }.ifEmpty { null }?.let { quali -> "Manda ad Anthropic ${quali.joinToString(", e ") { it.esce }}" }
            },
            stato = { "Rientra nel tetto di spesa del telefono. La prima notte guarda tutte le app, e costa di più.".takeIf { siPaga(servizi) } },
            menu = { modelli(servizi) },
        ) { if (servizi.impostazioni.leggi(ACCESA)) servizi.accendi(false) else servizi.accendiSeAccetta() }
        val uno = argomenti.map { a ->
            VoceDiPagina(
                Posto.COSA_VEDE_FILO, a.titolo, a.spiegazione,
                valore = combine(accesa, spenti) { si, no -> seAcceso(si && a.nome !in no.nomi()) },
                siVede = servizi.argomentiPossibili(argomenti).map { a in it },
            ) { if (servizi.argomentiAccesi(argomenti).first().any { it.nome == a.nome }) servizi.accendi(false, a.nome) else servizi.accendiSeAccetta(a.nome) }
        }
        val cose = VoceDiPagina(
            Posto.COSA_VEDE_FILO, COSE, "Tutte le parole e le preferenze imparate di notte. Ognuna si annulla, e una annullata non torna.",
            valore = servizi.archivio.riflessione().imparate().map { tutte -> tutte.insiemi().count { !it.annullato }.let { if (it == 0) "Ancora niente" else "$it" } },
        ) { servizi.navigazione.apri(SCHERMATA_COSE) }
        return listOf(generale) + uno + cose
    }

    private fun seAcceso(si: Boolean) = if (si) "Acceso" else "Spento"

    /** Chi usa il posto offerto dall'owner non paga le risposte: per lui dollari non se ne scrivono. */
    private fun siPaga(servizi: Servizi) = servizi.modello.limiti.prezzo != null

    @OptIn(ExperimentalCoroutinesApi::class)
    internal fun spesoQuestoMese(servizi: Servizi, adesso: () -> Long = System::currentTimeMillis) = mesi(adesso).flatMapLatest { servizi.archivio.riflessione().speso(it.inizio) }

    private fun modelli(servizi: Servizi) = servizi.modello.offerti.map { m ->
        VoceDiMenu((if (servizi.impostazioni.leggi(MODELLO) == m.id) "✓ " else "") + "${m.nome}: ${circa(alMese(m))} al mese" + SECONDI[m.id]?.let { ", $it secondi circa a notte" }.orEmpty()) {
            servizi.impostazioni.scrivi(MODELLO, m.id)
        }
    }

    /** Una stima: venti notti con qualche ricerca da rileggere, e l'elenco di un centinaio di app ogni volta. */
    internal fun alMese(modello: Offerto) = NOTTI * (INGRESSO * modello.ingresso + USCITA * modello.uscita) / 1_000_000

    private const val NOTTI = 20L
    private const val INGRESSO = 4_000L
    private const val USCITA = 1_000L

    /** Stimati anche questi, per mille token di risposta. */
    private val SECONDI = mapOf("OPUS" to 25, "SONNET" to 15, "HAIKU" to 8, "FABLE" to 35)

    override fun avvia(servizi: Servizi) {
        servizi.ambito.launch {
            servizi.impostazioni.flusso(ACCESA).collect { si ->
                // Senza la coda dei lavori di notte non si impara: il resto di Filo va avanti.
                runCatching { if (si) Giro.accendi(servizi.contesto) else Giro.spegni(servizi.contesto) }.onFailure { Log.w("Filo", "La notte non è in coda", it) }
            }
        }
    }
}

private const val IN_GENERALE = "Impara di notte"
private const val COSE = "Cose imparate"

/** «riflessione» o «parole imparate» scritti nella barra. */
private object FraIRisultati : FonteDiRicerca {
    override val nome = "riflessione"

    private fun voce(chiave: String, nomeDellaVoce: String, dove: Apertura.Schermata, vararg parole: String) = VoceDiRicerca(
        nome, chiave, TipoDiVoce.IMPOSTAZIONE, nomeDellaVoce, parole = listOf(nomeDellaVoce, *parole).map { Parola(it, Origine.NOME) }, apri = dove,
    )

    override suspend fun aggiorna(tabella: TabellaDiRicerca) = tabella.scrivi(
        nome,
        listOf(
            voce("generale", IN_GENERALE, Apertura.Schermata(Navigazione.PAGINA_DI_FILO, IN_GENERALE), "riflessione", "riflessione notturna", "rilettura di notte"),
            voce("cose", COSE, Apertura.Schermata(SCHERMATA_COSE), "parole imparate", "preferenze imparate"),
        ),
    )
}
