package red.filo.app.aree.filtro

import android.content.Context
import androidx.core.content.edit
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale
import java.util.UUID
import java.util.WeakHashMap
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.launch
import org.json.JSONObject
import red.filo.app.comune.Area
import red.filo.app.comune.Intesa
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.VoceDiPagina.Posto
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.FiltroDelleNotifiche
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Offerto
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Rientro
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.normalizza

/** Il filtro delle notifiche (5.7): suona, senza suono, da parte. Come toglie il suono: patterns/android-aree-e-contratti.md. */
object Filtro : Area {
    override val nome = "filtro"

    const val TITOLO = "Togli il rumore dalle notifiche"

    /** Manda fuori ciò che scrivono gli altri: nasce spento, e un file dei dati non l'accende. */
    val ACCESO = Impostazione.siNo("filtro.acceso", false, Rientro.DA_RIACCENDERE)
    val MODELLO = Impostazione.testo("filtro.modello", "HAIKU")
    val NOME = Impostazione.testo("filtro.nome")
    override val impostazioni = listOf(ACCESO, MODELLO, NOME)

    const val CONSENSO = "filtro_consenso"
    const val GUARDA = "filtro_guarda"

    class Pezzi(servizi: Servizi) {
        val motore = Motore(servizi)
        val guarda = Guarda(servizi)
        @Volatile var speso = 0L
    }
    private val tutti = WeakHashMap<Servizi, Pezzi>()
    fun di(servizi: Servizi): Pezzi = synchronized(tutti) { tutti.getOrPut(servizi) { Pezzi(servizi) } }

    override fun filtro(servizi: Servizi): FiltroDelleNotifiche = di(servizi).motore

    override fun azioni(servizi: Servizi): List<Azione> = di(servizi).motore.fonti.let { fonti -> listOf(FiltroNotifiche(servizi), FiltroFonte(servizi, fonti), FiltroPerche(servizi, fonti), FiltroNome(servizi)) }

    override fun schermate(servizi: Servizi) = listOf(
        Schermata(CONSENSO) { Consenso(servizi) },
        Schermata(GUARDA) { CosaAvreiFatto(servizi) },
        Schermata(Fonti.ZITTITE) { giorno -> Zittite(servizi, giorno) },
        Schermata(Fonti.DI_UNA) { fonte -> DiUnaFonte(servizi, fonte) },
    )

    override fun avvia(servizi: Servizi) {
        di(servizi).motore.avvia()
        servizi.ambito.launch { proponi(servizi) }
    }

    /** → falso se Filo non può mandare avvisi: senza, ciò che si zittisce non potrebbe più suonare. */
    suspend fun accendi(servizi: Servizi): Boolean {
        if (servizi.permessi.chiedi(Permesso.AVVISI) != StatoPermesso.DATO) return false
        servizi.impostazioni.scrivi(ACCESO, true)
        return true
    }

    /** Sta nel tasto «Accendi» del filo: chi scrive gli argomenti di un'azione senza quel tasto non lo può indovinare. */
    fun codiceDelSi(contesto: Context): String = contesto.getSharedPreferences("filtro", Context.MODE_PRIVATE).let { m ->
        m.getString("si", null) ?: UUID.randomUUID().toString().also { m.edit { putString("si", it) } }
    }

    fun spegni(servizi: Servizi) {
        servizi.impostazioni.scrivi(ACCESO, false)
    }

    // --- La voce nella pagina di Filo ---

    override fun vociDiPagina(servizi: Servizi): List<VoceDiPagina> {
        val pezzi = di(servizi)
        val registro = servizi.aree.registroNotifiche ?: return emptyList()
        var alGiorno: Int? = null
        return listOf(
            VoceDiPagina(
                Posto.COSA_VEDE_FILO, TITOLO,
                "Il telefono suona per ciò che conta, il resto arriva senza suono o va da parte, nel filo. Per decidere mando ad Anthropic le notifiche: banche, salute e codici mai. " +
                    "Se non posso lavorare suona tutto, come senza di me.",
                valore = combine(servizi.impostazioni.flusso(ACCESO), pezzi.motore.fermo, registro.alGiorno, servizi.impostazioni.flusso(MODELLO)) { acceso, fermo, quante, _ ->
                    alGiorno = quante
                    if (!acceso) "Spento" else if (fermo == null) "Acceso" else if (fermo == Motore.PIENO) "Acceso. $fermo" else "Acceso, ma adesso suona tutto. $fermo"
                }.onEach { pezzi.speso = servizi.archivio.spesa().di(PERCHE_DELLA_SPESA, LocalDate.now().withDayOfMonth(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()) },
                stato = { "Questo mese ha speso ${if (pezzi.speso == 0L) "0 $" else dollari(pezzi.speso)}." },
                menu = {
                    val scelto = servizi.impostazioni.leggi(MODELLO)
                    servizi.modello.offerti.map { m ->
                        VoceDiMenu((if (m.id == scelto) "✓ " else "") + "${m.nome}: ${costoDetto(alGiorno, m)}" + TEMPI[m.id]?.let { ", risponde in $it" }.orEmpty()) { servizi.impostazioni.scrivi(MODELLO, m.id) }
                    }
                },
            ) { if (servizi.impostazioni.leggi(ACCESO)) spegni(servizi) else servizi.navigazione.apri(CONSENSO) },
        )
    }

    // --- Quanto costa ---

    // Misurati il 29/12/2026 su una giornata da 200 (BancoDelFiltroTest): 768 token letti a notifica, 96 scritti. I letti valgono un
    // quarto in più, il prezzo di metterli nella memoria di Anthropic: fra una notifica e l'altra passano minuti, e di rado si riusa.
    private const val INGRESSO = 960L
    private const val USCITA = 96L
    private val TEMPI = mapOf("HAIKU" to "1 s", "SONNET" to "2 s", "OPUS" to "2 s", "FABLE" to "2 s, a volte 9")

    /** Microdollari. */
    fun alMese(alGiorno: Int, modello: Offerto): Long = alGiorno * 30L * (INGRESSO * modello.ingresso + USCITA * modello.uscita) / 1_000_000

    fun costoDetto(alGiorno: Int?, modello: Offerto?): String = if (alGiorno == null || modello == null) "– $ al mese" else "circa ${dollari(alMese(alGiorno, modello))} al mese"

    fun dollari(micro: Long): String = if (micro < 10_000) "0,01 $" else String.format(Locale.ITALY, "%.2f $", micro / 1e6)

    // --- La proposta, una volta sola ---

    private suspend fun proponi(servizi: Servizi) {
        val memoria = servizi.contesto.getSharedPreferences("filtro", Context.MODE_PRIVATE)
        if (memoria.getBoolean(PROPOSTO, false)) return
        val registro = servizi.aree.registroNotifiche ?: return
        val quante = combine(registro.alGiorno, servizi.archivio.notifiche().perGiorno()) { media, conti ->
            if (media == null) 0 else conti.find { it.giorno == LocalDate.now().minusDays(1).toString() }?.quante ?: 0
        }.first { it >= ABBASTANZA }
        if (servizi.impostazioni.leggi(ACCESO)) return
        memoria.edit { putBoolean(PROPOSTO, true) }
        val guarda = Seguito("Guarda", FiltroNotifiche.NOME, JSONObject().put("acceso", true).toString(), resta = true)
        servizi.filo.aggiungi(CosaNelFilo.Azione("Ieri $quante notifiche. Posso togliere il rumore", tocco = guarda, seguiti = listOf(guarda), perche = "Prima di accendersi dice cosa manda fuori e quanto costa.", soloQui = true))
    }

    private const val PROPOSTO = "proposto"
    private const val ABBASTANZA = 30

    // --- Senza rete ---

    private val ACCENDI = setOf("togli il rumore dalle notifiche", "accendi il filtro delle notifiche", "attiva il filtro delle notifiche", "filtra le notifiche")
    private val SPEGNI = setOf("spegni il filtro delle notifiche", "disattiva il filtro delle notifiche", "togli il filtro delle notifiche", "non filtrare le notifiche")

    override suspend fun capisci(servizi: Servizi, frase: String): Intesa? {
        val detta = normalizza(frase)
        val acceso = when (detta) { in ACCENDI -> true; in SPEGNI -> false; else -> return null }
        return Intesa(servizi.aree.azioni.firstOrNull { it.nome == FiltroNotifiche.NOME } ?: return null, JSONObject().put("acceso", acceso), sicura = true)
    }
}
