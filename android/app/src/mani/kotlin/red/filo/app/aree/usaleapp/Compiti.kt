package red.filo.app.aree.usaleapp

import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.AppGuidate
import red.filo.app.comune.contratti.AppInstallata
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.lavoro.Attrezzi
import red.filo.app.comune.lavoro.Finito
import red.filo.app.comune.lavoro.Turno
import red.filo.app.comune.normalizza
import red.filo.app.comune.tornaAlFilo

/** Il compito di adesso in un'app: chi lo comincia, cosa ne resta alla fine, e se Android chiude Filo. */
internal class Compiti(
    servizi: Servizi,
    attrezzi: Attrezzi,
    val guide: AppGuidate,
    private val tornaAlFilo: (Long) -> Unit = servizi::tornaAlFilo,
    private val adesso: () -> Long = System::currentTimeMillis,
) : Turno<CompitoApp>(servizi, attrezzi) {
    public override val niente = "Adesso non sto usando nessuna app"
    val ricordati = Ricordati(servizi, adesso)
    val mandati = Mandati { codiceDellaBusta(servizi.impostazioni, "app") }
    private val seSiChiude = SeSiChiude(servizi, UsaLeApp.IN_CORSO)

    // ---- Quale app

    private val nomi = NomiDiApp(servizi, AppInstallata::nome, AppInstallata::pacchetto)

    /** [no]: se non è una sola, cosa può scegliere chi l'ha chiesta. */
    class Trovata(val app: AppInstallata?, val no: String)

    /** Le app di lavoro stanno in un altro profilo: Filo non ci arriva. */
    suspend fun trova(detto: String): Trovata {
        val tutte = withTimeoutOrNull(LETTE) { servizi.app.tutte.filterNotNull().first() }.orEmpty().filter { it.profilo == null }.distinctBy { it.pacchetto }
        val trovate = tutte.filter { it.pacchetto == detto }.ifEmpty { nomi.cerca(detto, tutte) }.ifEmpty { tutte.filter { nominaApp(detto, it.nome) } }
        fun detti(quali: List<AppInstallata>) = quali.map { it.nome }.distinct().sorted().joinToString(", ")
        return Trovata(trovate.singleOrNull(), if (trovate.isEmpty()) "Su questo telefono non trovo «$detto». Le app che ci sono: ${detti(tutte)}" else "Quale: ${detti(trovate)}?")
    }

    // ---- Cominciare

    /** Ciò che aspetta che l'utente accenda. */
    private var inAttesa: Pair<CompitoApp.Richiesto, Long>? = null
    fun aspettaCheAccenda(richiesta: CompitoApp.Richiesto) { inAttesa = richiesta to attrezzi.ora() }

    /** Acceso, ciò che era stato chiesto parte da sé: non si riscrive. */
    suspend fun quandoSiAccende() {
        guide.accese.filter { it }.collect {
            val (richiesta, da) = inAttesa ?: return@collect
            inAttesa = null
            if (attrezzi.ora() - da < PAZIENZA) annuncia(richiesta)
        }
    }

    /** Senza una domanda a cui rispondere: la riga che dice cosa farà la scrive lui. → il gruppo coi passi. */
    suspend fun annuncia(richiesta: CompitoApp.Richiesto): Long? {
        val riga = servizi.filo.aggiungi(CosaNelFilo.Azione(cosaFara(richiesta), haLetto = !richiesta.puliti)).id
        val (evento, no) = comincia(richiesta)
        if (no != null) servizi.filo.aggiorna(riga, CosaNelFilo.Azione(no))
        return evento
    }

    fun cosaFara(richiesta: CompitoApp.Richiesto) = "Uso ${guide.nome(richiesta.app)}: ${richiesta.compito.trim().replaceFirstChar(Char::lowercase)}"

    /** → il gruppo coi passi, o cosa non va. */
    suspend fun comincia(richiesta: CompitoApp.Richiesto): Pair<Long?, String?> = withContext(attrezzi.dove) {
        corrente.value?.let { if (!it.siLascia) return@withContext null to "Sto già usando ${it.nome}. Fermami lì, o aspetta che finisca" }
        libera()
        val evento = servizi.filo.aggiungi(CosaNelFilo.Gruppo("Filo lavora in ${guide.nome(richiesta.app)}", 0, emptyList())).id
        val vie = CompitoApp.Vie(::trova, tornaAlFilo, { c, nuovi, consumo -> mandati.segna(c.evento, guide.nome(c.qui), nuovi, consumo) }, ::segna)
        val compito = CompitoApp(servizi, attrezzi, guide, evento, richiesta, vie) { ferma() }
        segna(compito)
        parte(compito)
        evento to null
    }

    // ---- Com'è finito

    override suspend fun finito(compito: CompitoApp, come: Finito) {
        seSiChiude.finito()
        val fine = compito.fine ?: return
        val r = compito.richiesta
        val seguiti = listOfNotNull(
            fine.annullare?.let { UsaApp.annulla(r.app, ComeAndata(compito.fatti).frasi + "come: $it") },
            UsaApp.accendi(r, "Riattiva").takeIf { !guide.accese.value },
            UsaApp.apri(r.app),
            // Porta con sé tutto: la riga funziona finché c'è, anche se quel compito è stato rifatto o dimenticato.
            UsaApp.rifai(CompitoApp.Richiesto(r.chiesto, r.daFare, r.puliti, r.app, nominata = true, strada = compito.strada.toList(), cambi = r.cambi)).takeIf { fine.riuscito && !r.annulla },
            UsaApp.mandato(compito.evento),
        )
        val riga = servizi.filo.aggiungi(CosaNelFilo.Azione(fine.testo, tocco = UsaApp.apri(r.app), seguiti = seguiti, haLetto = true)).id
        mandati.finito(compito.evento, riga)
        if (fine.riuscito && !r.annulla) {
            ricordati.aggiungi(Ricordato(compito.evento, riga, r.chiesto, r.daFare, r.app, guide.nome(r.app), compito.strada.toList(), r.puliti, adesso(), r.cambi))
            servizi.impostazioni.scrivi(UsaLeApp.MISURE, Misure.da(servizi.impostazioni.leggi(UsaLeApp.MISURE)).con(compito.tetto.spesa).inTesto())
        }
        // Chi l'ha fermato sta guardando l'app: il risultato lo aspetta nel filo.
        if (come.perche == null) tornaAlFilo(riga)
    }

    /** «Rifallo». [novita]: cosa cambia questa volta, con le parole di chi chiede. */
    fun daRifare(r: Ricordato, parole: String, novita: String, puliti: Boolean) = CompitoApp.Richiesto(
        listOf(r.parole, parole).filter { it.isNotBlank() }.joinToString("\n"),
        r.compito + if (novita.isBlank()) "" else ". Questa volta: $novita",
        puliti && r.puliti, r.app, nominata = true, strada = r.strada,
    )

    /** Dopo «Togli dal filo» non resta niente di ciò che quel compito ha fatto. */
    suspend fun dimenticaITolti() {
        for (r in ricordati.tutti()) if (servizi.filo.leggi(r.evento) == null || servizi.filo.leggi(r.riga) == null) ricordati.togli(r.evento)
        for (e in mandati.finiti()) if (servizi.filo.leggi(e.first) == null || servizi.filo.leggi(e.second) == null) mandati.togli(e.first)
    }

    // ---- Se Android chiude Filo

    private fun segna(c: CompitoApp) {
        val r = c.richiesta
        servizi.impostazioni.scrivi(
            UsaLeApp.IN_CORSO,
            UsaApp.inJson(r).put("nome", c.nome).put("fatti", JSONArray(ComeAndata(c.fatti).frasi)).put("sta", c.staPer).toString(),
        )
    }

    suspend fun raccontaLUltimo() {
        val scritto = servizi.impostazioni.leggi(UsaLeApp.IN_CORSO).ifEmpty { return }
        servizi.impostazioni.scrivi(UsaLeApp.IN_CORSO, "")
        val era = runCatching { JSONObject(scritto) }.getOrNull() ?: return
        val r = UsaApp.daJson(era) ?: return
        val fatti = era.optJSONArray("fatti")?.let { f -> (0 until f.length()).map { f.getString(it) } }.orEmpty()
        val sta = era.optString("sta")
        val testo = listOfNotNull(
            "Filo si è chiuso mentre usavo ${era.optString("nome")}",
            if (fatti.isEmpty()) null else "Prima ho ${fatti.joinToString("; ")}",
            if (sta.isEmpty()) null else "Stavo toccando $sta, e non so se è partito: controlla lì",
            if (fatti.isEmpty() && sta.isEmpty()) "Non avevo ancora mandato, comprato o salvato niente" else null,
        ).joinToString(". ")
        val apri = UsaApp.apri(r.app)
        // Ricominciare rifarebbe ciò che forse è già partito.
        val ancora = Seguito("Continua", UsaApp.NOME, UsaApp.inJson(r).toString(), resta = true).takeIf { fatti.isEmpty() && sta.isEmpty() }
        servizi.filo.aggiungi(CosaNelFilo.Azione(testo, tocco = apri, seguiti = listOfNotNull(ancora, apri), haLetto = true))
    }

    private companion object {
        const val LETTE = 3_000L

        /** Dopo, chi accende sta facendo altro: non si vede partire un compito vecchio. */
        const val PAZIENZA = 10 * 60_000L
    }
}
