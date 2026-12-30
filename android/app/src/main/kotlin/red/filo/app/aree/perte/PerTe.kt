package red.filo.app.aree.perte

import android.app.KeyguardManager
import java.time.LocalDate
import java.time.ZoneId
import java.util.WeakHashMap
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import org.json.JSONObject
import red.filo.app.comune.Area
import red.filo.app.comune.Intesa
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.VoceDiPagina.Posto
import red.filo.app.comune.archivio.RigaSpesa
import red.filo.app.comune.circa
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Offerto
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.Proposta.Ordine
import red.filo.app.comune.contratti.Rientro
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.comune.dollari
import red.filo.app.comune.normalizza

/** «Per te · da parte», e rispondere dal filo (6.13, 6.14). */
object PerTe : Area {
    override val nome = "perte"
    const val ELENCO = "perte.elenco"
    const val TITOLO = "Prepara le risposte"

    /** Davanti all'argomento della schermata, per arrivare a una chat sola. */
    const val DI = "di:"

    /** Manda fuori ciò che scrivono gli altri: nasce spento, e un file dei dati non l'accende. */
    val RISPOSTE = Impostazione.siNo("perte.risposte", false, Rientro.DA_RIACCENDERE)
    val MODELLO = Impostazione.testo("perte.modello", "OPUS")
    val SPENTE = Impostazione.testo("perte.senza_risposte")
    override val impostazioni = listOf(RISPOSTE, MODELLO, SPENTE)

    private val tutti = WeakHashMap<Servizi, Motore>()
    fun motore(servizi: Servizi): Motore = synchronized(tutti) { tutti.getOrPut(servizi) { Motore(servizi) } }

    /** Per le prove: tempi e orologio loro. */
    internal fun con(servizi: Servizi, motore: Motore) = synchronized(tutti) { tutti[servizi] = motore }

    override fun avvia(servizi: Servizi) = motore(servizi).avvia()

    override fun schermate(servizi: Servizi) = listOf(Schermata(ELENCO) { argomento -> ElencoPerTe(servizi, argomento) })

    override fun azioni(servizi: Servizi): List<Azione> = listOf(ChiAspetta(servizi), RispostePronte(servizi))

    // --- La riga sopra le quattro app ---

    override fun proposte(servizi: Servizi): List<FonteDiProposte> {
        val motore = motore(servizi)
        val conto = combine(motore.quadro, motore.segni, motore.assente) { q, segni, assente -> listOfNotNull(q?.let { conto(servizi, it, segni, assente) }) }
        val copia = servizi.aree.copiaDeiDati?.let { copia ->
            combine(copia.ultima, motore.segni, motore.quadro) { ultima, segni, q -> listOfNotNull(q?.let { promemoria(servizi, ultima, segni, it.adesso) }) }
        }
        return listOfNotNull(conto, copia).map { object : FonteDiProposte { override val proposte = it } }
    }

    private fun conto(servizi: Servizi, q: Quadro, segni: Segni, assente: Boolean): Proposta? {
        val nuovi = q.conversazioni.filter { it.conta }
        if (nuovi.isNotEmpty() && nuovi.maxOf { it.ultima.id } <= segni.viaFino) return null
        val testo = testoDellaRiga(nuovi.size, q.daParte.size, q.nuovo, assente) ?: return null
        val perche = if (nuovi.isEmpty()) "Le ho tolte dalla tendina da quando hai guardato l'ultima volta. Sono nel filo."
        else "Aspettano una risposta: ${nomi(nuovi.map { it.nome })}. Il numero riparte da zero quando guardi."
        return Proposta("per_te", "per_te", testo, perche, Ordine.PER_TE, evidenza = "${nuovi.size} per te".takeIf { nuovi.isNotEmpty() }, alVia = { motore(servizi).mandaVia() }) { servizi.navigazione.apri(ELENCO) }
    }

    /** Trenta giorni dopo l'ultima copia, o dal primo giorno; mandata via o toccata, non torna finché non ce n'è una nuova. */
    internal fun promemoria(servizi: Servizi, ultima: Long?, segni: Segni, adesso: Long): Proposta? {
        val da = ultima ?: servizi.contesto.packageManager.getPackageInfo(servizi.contesto.packageName, 0).firstInstallTime
        val giorni = (adesso - da) / UN_GIORNO
        if (giorni < 30 || segni.copiaDetta == (ultima ?: 0L)) return null
        val testo = if (ultima == null) "Nessuna copia dei dati · Salvala" else "Ultima copia dei dati: $giorni giorni fa · Salvala"
        val detta: suspend () -> Unit = { motore(servizi).copiaDetta(ultima) }
        val perche = "I dati di Filo stanno solo su questo telefono: se si rompe o lo perdi, la copia è l'unico modo di riaverli. Te lo dico una volta sola."
        return Proposta("copia ${ultima ?: 0}", "copia_dei_dati", testo, perche, Ordine.COPIA, evidenza = "Salvala", alVia = detta) {
            detta()
            servizi.aree.copiaDeiDati?.apri()
        }
    }

    // --- La voce nella pagina di Filo ---

    // Stima, non misura: una chat con le istruzioni sono circa 1.300 token letti, e una risposta col suo ragionamento 400.
    private const val INGRESSO = 1_300L
    private const val USCITA = 400L

    /** Stimati, non misurati. Nessuno li aspetta: la risposta nasce prima che si guardi. */
    private val TEMPI = mapOf("HAIKU" to "circa 3 s", "SONNET" to "circa 6 s", "OPUS" to "circa 8 s", "FABLE" to "circa 10 s")

    /** Microdollari. */
    fun alMese(alGiorno: Double, modello: Offerto): Long = (alGiorno * 30 * (INGRESSO * modello.ingresso + USCITA * modello.uscita) / 1_000_000).toLong()
    private fun costo(alGiorno: Double?, modello: Offerto?) = if (alGiorno == null || modello == null) "– $ al mese" else "${circa(alMese(alGiorno, modello))} al mese"

    /** Quante chat al giorno aspettano una risposta, in media. Nullo se non se n'è ancora vista una. */
    private suspend fun alGiorno(servizi: Servizi): Double? {
        val righe = servizi.archivio.notifiche().fra(System.currentTimeMillis() - SETTE_GIORNI, Long.MAX_VALUE).first()
        val aspettano = righe.filter { it.aspetta == true }.groupBy { it.giorno }.values.map { r -> r.distinctBy { it.baseDellaChat }.size }
        return if (aspettano.isEmpty()) null else aspettano.average()
    }

    override fun vociDiPagina(servizi: Servizi): List<VoceDiPagina> {
        val filtro = servizi.aree.filtro ?: return emptyList()
        var quante: Double? = null
        var speso = 0L
        val inizioMese = { LocalDate.now().withDayOfMonth(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli() }
        val impostazioni = servizi.impostazioni
        return listOf(VoceDiPagina(
            Posto.COSA_VEDE_FILO, TITOLO,
            "Sotto un messaggio che ti fa una domanda trovi la risposta già scritta. La leggi, la cambi, e parte solo se tocchi «Manda»: io non mando mai niente da solo. Spenta, il filtro continua a lavorare.",
            valore = impostazioni.flusso(RISPOSTE).map { if (it) "Acceso" else "Spento" },
            sotto = combine(impostazioni.flusso(MODELLO), impostazioni.flusso(RISPOSTE)) { scelto, _ ->
                quante = alGiorno(servizi)
                speso = servizi.archivio.spesa().di(RigaSpesa.DELLE_RISPOSTE, inizioMese())
                "Manda ad Anthropic i messaggi di chi aspetta una tua risposta, e gli ultimi della stessa chat. Mai banche, salute, codici e chi hai escluso. " +
                    costo(quante, servizi.modello.offerti.find { it.id == scelto }).replaceFirstChar { it.uppercase() }
            },
            siVede = filtro.lavora,
            stato = { "Questo mese ha speso ${if (speso == 0L) "0 $" else dollari(speso)}." },
            menu = {
                val adesso = impostazioni.leggi(MODELLO)
                servizi.modello.offerti.map { m -> VoceDiMenu((if (m.id == adesso) "✓ " else "") + "${m.nome}: ${costo(quante, m)}" + TEMPI[m.id]?.let { ", pronta in $it" }.orEmpty()) { impostazioni.scrivi(MODELLO, m.id) } }
            },
        ) { impostazioni.scrivi(RISPOSTE, !impostazioni.leggi(RISPOSTE)) })
    }

    // --- Ricerca e barra ---

    override fun fonti(servizi: Servizi): List<FonteDiRicerca> = listOf(object : FonteDiRicerca {
        override val nome = "perte"
        override suspend fun aggiorna(tabella: TabellaDiRicerca) = Unit
        override suspend fun cerca(frase: String): List<VoceDiRicerca> {
            val parole = normalizza(frase).split(" ").filter { it.isNotEmpty() }
            if (parole.isEmpty() || servizi.contesto.getSystemService(KeyguardManager::class.java).isKeyguardLocked) return emptyList()
            return motore(servizi).quadro.value?.conversazioni.orEmpty().reversed().filter { c -> normalizza(c.nome).split(" ").let { sue -> parole.all { p -> sue.any { it.startsWith(p) } } } }
                .map { VoceDiRicerca(nome, it.chiave, TipoDiVoce.FILO, it.nome, "Aspetta una risposta · ${it.app}", apri = Apertura.Schermata(ELENCO, DI + it.chiave), soloQui = true) }
        }
    })

    private val CHI = setOf("chi mi aspetta", "chi aspetta", "chi aspetta una risposta", "chi mi ha scritto", "a chi devo rispondere", "a chi devo una risposta")

    override suspend fun capisci(servizi: Servizi, frase: String): Intesa? =
        if (normalizza(frase) !in CHI) null else servizi.aree.azioni.firstOrNull { it.nome == ChiAspetta.NOME }?.let { Intesa(it, JSONObject(), sicura = true) }
}
