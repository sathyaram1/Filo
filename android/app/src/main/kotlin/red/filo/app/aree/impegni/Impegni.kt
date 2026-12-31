package red.filo.app.aree.impegni

import java.time.LocalDate
import java.time.ZoneId
import java.util.WeakHashMap
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.launch
import org.json.JSONObject
import red.filo.app.comune.Area
import red.filo.app.comune.Calendario
import red.filo.app.comune.Intesa
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.VoceDiPagina.Posto
import red.filo.app.comune.archivio.RigaSpesa
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Offerto
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.dollari
import red.filo.app.comune.normalizza

/** Promemoria e strada proposti, e il calendario letto da Filo (5.10, 5.11, 6.18). */
object Impegni : Area {
    override val nome = "impegni"

    /** Accesa di partenza: non manda fuori niente finché l'utente non accende il filtro, e allora solo le notifiche che lui già manda. */
    val MESSAGGI = Impostazione.siNo("impegni.messaggi", true)
    val MODELLO = Impostazione.testo("impegni.modello", "HAIKU")
    override val impostazioni = listOf(MESSAGGI, MODELLO)

    internal class Pezzi(servizi: Servizi, adesso: () -> Long = System::currentTimeMillis) {
        val suono = Suono(servizi.contesto)
        val rifiuti = Rifiuti(servizi, adesso)
        val agenda = Agenda(servizi, suono, rifiuti, adesso)
        val mosse = Mosse(servizi, agenda, rifiuti)
        val calendario = Calendario(servizi)
        val raccolta = Raccolta(servizi, agenda, rifiuti, adesso)
        val proposte = Proposte(servizi, agenda, mosse, calendario, rifiuti)
        @Volatile var speso = 0L
    }

    private val tutti = WeakHashMap<Servizi, Pezzi>()
    internal fun di(servizi: Servizi): Pezzi = synchronized(tutti) { tutti.getOrPut(servizi) { Pezzi(servizi) } }

    /** Nelle prove, dove l'ora la dice la prova. */
    internal fun di(servizi: Servizi, adesso: () -> Long): Pezzi = synchronized(tutti) { Pezzi(servizi, adesso).also { tutti[servizi] = it } }

    override fun azioni(servizi: Servizi): List<Azione> = di(servizi).let { p ->
        val calendario = LeggiCalendario(servizi, p.calendario, p.agenda).takeIf { servizi.permessi.esiste(Permesso.CALENDARIO) }
        listOfNotNull(MettiPromemoria(p.mosse), CambiaPromemoria(p.mosse), ElencaPromemoria(p.agenda), calendario)
    }

    override fun proposte(servizi: Servizi): List<FonteDiProposte> = listOf(di(servizi).proposte)

    override fun avvia(servizi: Servizi) {
        val pezzi = di(servizi)
        servizi.ambito.launch { pezzi.proposte.ascolta() }
        servizi.ambito.launch { pezzi.raccolta.ascolta() }
    }

    private val ELENCO = setOf("cosa devo ricordare", "cosa mi devi ricordare", "i miei promemoria", "promemoria", "quali promemoria ho", "che promemoria ho", "mostra i promemoria", "mostrami i promemoria", "elenca i promemoria")

    override suspend fun capisci(servizi: Servizi, frase: String): Intesa? =
        if (normalizza(frase) in ELENCO) Intesa(servizi.aree.azioni.firstOrNull { it is ElencaPromemoria } ?: return null, JSONObject(), sicura = true) else null

    // --- La voce nella pagina di Filo ---

    override fun vociDiPagina(servizi: Servizi): List<VoceDiPagina> {
        val pezzi = di(servizi)
        val registro = servizi.aree.registroNotifiche ?: return emptyList()
        var alGiorno: Int? = null
        return listOf(
            VoceDiPagina(
                Posto.COSA_VEDE_FILO, "Proponi promemoria dai messaggi",
                "Cerca un impegno con un'ora nelle notifiche, e lo propone nella riga della casa. Ad Anthropic manda solo quelle che manda già per togliere il rumore: con quello spento, nessuna.",
                valore = combine(servizi.impostazioni.flusso(MESSAGGI), registro.alGiorno, servizi.impostazioni.flusso(MODELLO)) { acceso, quante, _ ->
                    alGiorno = quante
                    if (!acceso) "Spento" else if (servizi.aree.filtro?.riguarda("") == true) "Acceso" else "Fermo: le notifiche non vanno ad Anthropic"
                }.onEach { pezzi.speso = servizi.archivio.spesa().di(RigaSpesa.DEGLI_IMPEGNI, LocalDate.now().withDayOfMonth(1).atStartOfDay(ZoneId.systemDefault()).millis) },
                stato = { "Questo mese ha speso ${dollari(pezzi.speso)}." },
                menu = {
                    val scelto = servizi.impostazioni.leggi(MODELLO)
                    servizi.modello.offerti.map { m ->
                        VoceDiMenu((if (m.id == scelto) "✓ " else "") + "${m.nome}: ${costoDetto(alGiorno, m)}") { servizi.impostazioni.scrivi(MODELLO, m.id) }
                    }
                },
            ) { servizi.impostazioni.scrivi(MESSAGGI, !servizi.impostazioni.leggi(MESSAGGI)) },
        )
    }

    // Misurati sui messaggi del banco il 30/12/2026: 2.120 token in ingresso, contati un quarto in più perché scriverli nella cache costa così.
    // È un «al più»: chi ne riceve tanti rilegge la cache a un decimo, e ciò che il filtro mette da parte qui non si legge.
    private const val INGRESSO = 2_650L
    private const val USCITA = 100L
    private val TEMPI = mapOf("HAIKU" to "1 s", "SONNET" to "1 s, a volte 3", "OPUS" to "1 s, a volte 2", "FABLE" to "1 s, a volte 6")

    /** Microdollari. */
    internal fun alMese(alGiorno: Int, modello: Offerto): Long = modello.costo(alGiorno * 30L, INGRESSO, USCITA)
    private fun costoDetto(alGiorno: Int?, modello: Offerto) =
        (if (alGiorno == null) "– $ al mese" else "al più ${dollari(alMese(alGiorno, modello))} al mese") + TEMPI[modello.id]?.let { ", risponde in $it" }.orEmpty()
}
