package red.filo.app.aree.usaleapp

import java.util.WeakHashMap
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import red.filo.app.comune.Area
import red.filo.app.comune.Mese
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.VoceDiPagina.Posto
import red.filo.app.comune.archivio.RigaSpesa
import red.filo.app.comune.circa
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.dollari
import red.filo.app.comune.lavoro.Attrezzi
import red.filo.app.comune.lavoro.Avvisi
import red.filo.app.comune.lavoro.TEMPI_DI_UN_COMPITO
import red.filo.app.comune.tornaLaRete

/**
 * Filo usa le altre app al posto dell'utente (6.23). Le guarda e le tocca chi porta `AppGuidate`: dove non c'è nessuno qui non
 * c'è niente, e di partenza è spento.
 */
object UsaLeApp : Area {
    override val nome = "usaleapp"

    /** Costa la metà del più preciso, e i sì li chiede comunque il codice. */
    internal val MODELLO = Impostazione.testo("usaleapp.modello", "SONNET")
    internal val IMMAGINI = Impostazione.siNo("usaleapp.immagini", true)

    // Hanno dentro parole dell'utente: non escono coi dati.
    internal val IN_CORSO = Impostazione.testo("usaleapp.in_corso", segreta = true)
    internal val RICORDATI = Impostazione.testo("usaleapp.ricordati", segreta = true)
    internal val MISURE = Impostazione.testo("usaleapp.misure", segreta = true)
    override val impostazioni = listOf(MODELLO, IMMAGINI, IN_CORSO, RICORDATI, MISURE)

    private val compiti = WeakHashMap<Servizi, Compiti>()
    internal fun di(servizi: Servizi): Compiti? = servizi.aree.appGuidate?.let { guide ->
        synchronized(compiti) {
            // La striscia sopra l'app dice già tutto: una notifica lo direbbe due volte. Per lo stesso motivo Filo è sempre «davanti».
            compiti.getOrPut(servizi) { Compiti(servizi, Attrezzi(MutableStateFlow(true), tornaLaRete(servizi.contesto), Avvisi.Nessuno), guide) }
        }
    }

    /** Per le prove: gli stessi compiti, con un orologio finto. */
    internal fun usa(servizi: Servizi, quali: Compiti) = synchronized(compiti) { compiti[servizi] = quali }

    override fun azioni(servizi: Servizi): List<Azione> = if (di(servizi) == null) emptyList() else listOf(UsaApp { di(servizi)!! })
    override fun fonti(servizi: Servizi): List<FonteDiRicerca> = if (di(servizi) == null) emptyList() else listOf(DaRifare(servizi) { di(servizi)!! })
    override fun sotto(servizi: Servizi) = di(servizi)?.sotto
    override fun schermate(servizi: Servizi) = di(servizi)?.let { c -> listOf(Schermata(SCHERMATA_MANDATO) { SchermataMandato(servizi, c.mandati, it) }) }.orEmpty()

    override fun avvia(servizi: Servizi) {
        val c = di(servizi) ?: return
        servizi.ambito.launch { c.raccontaLUltimo() }
        servizi.ambito.launch { c.quandoSiAccende() }
        servizi.ambito.launch { servizi.filo.flusso().collectLatest { delay(CON_CALMA); c.dimenticaITolti() } }
    }

    override fun vociDiPagina(servizi: Servizi): List<VoceDiPagina> {
        val guide = di(servizi)?.guide ?: return emptyList()
        val impostazioni = servizi.impostazioni
        fun spunta(scelta: Boolean) = if (scelta) "✓ " else ""
        var speso = 0L
        return listOf(
            VoceDiPagina(
                Posto.COSA_VEDE_FILO, guide.titolo,
                "Chiedilo dalla barra, come «scrivi ad Anna su Telegram che faccio tardi»: Filo apre l'app, legge e tocca, e lo fermi toccando lo schermo. Ciò che legge va ad Anthropic. Password, codici e carte no. Le banche non le apre mai, le app di salute solo se lo decidi tu nella sua pagina. " +
                    "Prima di mandare, comprare, salvare o cancellare chiede sempre.",
                guide.accese.map { if (it) "Acceso" else "Spento" },
                sotto = combine(impostazioni.flusso(MODELLO), impostazioni.flusso(MISURE)) { modello, misure ->
                    speso = servizi.archivio.spesa().di(RigaSpesa.DELLE_APP, Mese(System.currentTimeMillis()).inizio)
                    costoDetto(servizi.modello.offerti.find { it.id == modello }?.let { Misure.da(misure).media ?: costoDi(it) }, modello)
                },
                stato = { "Questo mese ha speso ${if (speso == 0L) "0 $" else dollari(speso)}." },
                menu = {
                    listOf(VoceDiMenu("App da non toccare") { guide.apriLaPagina() }) +
                        servizi.modello.offerti.map { m ->
                            VoceDiMenu("${spunta(m.id == impostazioni.leggi(MODELLO))}${m.nome}: ${circa(costoDi(m))} a compito" + TEMPI_DI_UN_COMPITO[m.id]?.let { ", circa $it" }.orEmpty()) {
                                impostazioni.scrivi(MISURE, "")
                                impostazioni.scrivi(MODELLO, m.id)
                            }
                        } +
                        VoceDiMenu("${spunta(impostazioni.leggi(IMMAGINI))}Usa anche immagini") { impostazioni.scrivi(IMMAGINI, !impostazioni.leggi(IMMAGINI)) }
                },
            ) { guide.apriLaPagina() },
        )
    }

    /** Dopo una riga tolta c'è «Rimetti»: si dimentica quando non si vede più. */
    private const val CON_CALMA = 15_000L
}
