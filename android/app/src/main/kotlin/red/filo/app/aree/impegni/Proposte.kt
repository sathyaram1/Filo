package red.filo.app.aree.impegni

import android.app.Application
import android.content.Context
import androidx.core.content.edit
import kotlin.math.abs
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.transformLatest
import kotlinx.coroutines.launch
import red.filo.app.comune.Calendario
import red.filo.app.comune.InCalendario
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaImpegno
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.archivio.RigaScelta.Companion.RIFIUTI
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.Proposta.Ordine
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.davanti
import red.filo.app.comune.inOre
import red.filo.app.comune.rifiuta
import red.filo.app.comune.spento

/** I no alle proposte. La casa non mostra ciò che è spento, e qui non lo si prepara nemmeno: nel filo ci arriverebbe lo stesso. */
internal class Rifiuti(private val servizi: Servizi, private val adesso: () -> Long) {
    private val scelte get() = servizi.archivio.scelte()
    val spenti: Flow<Set<String>> get() = scelte.di(RigaScelta.Dove.RIGA).map { no -> DETTI.keys.filterTo(mutableSetOf()) { no.spento(it) } }.distinctUntilChanged()

    suspend fun spento(tipo: String) = tipo in spenti.first()
    suspend fun no(tipo: String, chiave: String, volte: Int) = servizi.rifiuta(tipo, chiave, volte, adesso(), "Non ti propongo più ${DETTI[tipo]}")
    suspend fun unSi(tipo: String) = scelte.togliRifiuti(tipo)

    companion object {
        const val PROMEMORIA = "impegni_promemoria"
        const val STRADA = "impegni_strada"
        const val MODIFICA = "impegni_modifica"
        private val DETTI = mapOf(PROMEMORIA to "i promemoria dai messaggi", STRADA to "la strada prima di un impegno", MODIFICA to "di spostare i promemoria")
    }
}

/** Un posto dove andare fra poco, da un messaggio, dal calendario o da tutti e due. */
private class Strada(val chiave: String, val cosa: String, val luogo: String, val quando: Long, val impegno: RigaImpegno?, val evento: Long?)

/** Ciò che la riga della casa può dire degli impegni. Niente parte da qui: solo dal tocco. */
@OptIn(ExperimentalCoroutinesApi::class)
internal class Proposte(private val servizi: Servizi, private val agenda: Agenda, private val mosse: Mosse, private val calendario: Calendario, private val rifiuti: Rifiuti) : FonteDiProposte {
    private val ricordo = servizi.contesto.getSharedPreferences("impegni", Context.MODE_PRIVATE)
    private val oggi = MutableStateFlow(emptyList<InCalendario>())
    private val battito = MutableStateFlow(0)
    private fun adesso() = agenda.adesso()

    /** Quando Filo torna davanti, quando un'ora arriva e quando si spegne o si rimette un tipo: ciò che c'è si riguarda, e il calendario si rilegge. */
    suspend fun ascolta() {
        val torna = (servizi.contesto.applicationContext as? Application)?.let { davanti(it) } ?: MutableStateFlow(true)
        merge(agenda.tutti, torna.filter { it }, rifiuti.spenti.drop(1)).transformLatest {
            emit(Unit)
            while (true) {
                delay((prossima() - adesso()).coerceIn(1_000, UN_ORA))
                emit(Unit)
            }
        }.collect { riguarda() }
    }

    suspend fun riguarda() {
        agenda.suona()
        agenda.riguarda()
        val giorno = adesso().locale().toLocalDate()
        oggi.value = if (calendario.siLegge()) runCatching { calendario.eventi(giorno, giorno) }.getOrDefault(emptyList()) else emptyList()
        ricordaIPermessi()
        battito.value++
    }

    /** Il primo momento in cui qualcosa cambia da sé. */
    private suspend fun prossima(): Long {
        val adesso = adesso()
        val mezzanotte = adesso.locale().toLocalDate().plusDays(1).atStartOfDay(java.time.ZoneId.systemDefault()).millis
        val ore = agenda.tutti.first().flatMap { r -> listOfNotNull(r.quando, r.nuovo).flatMap { listOf(it - UN_GIORNO, it - UN_ORA, it) } + altre(r, adesso).map { it.quando } } + oggi.value.flatMap { listOf(it.inizio - UN_ORA, it.inizio) }
        return (ore + mezzanotte).filter { it > adesso }.min()
    }

    override val proposte: Flow<List<Proposta>> = combine(agenda.tutti, oggi, mosse.senzaAvvisi, rifiuti.spenti, battito) { impegni, eventi, manca, spenti, _ -> adesso(impegni, eventi, manca, spenti) }

    private suspend fun adesso(impegni: List<RigaImpegno>, eventi: List<InCalendario>, manca: String?, spenti: Set<String>): List<Proposta> {
        val adesso = adesso()
        // Spenta la strada, il suo impegno tiene la proposta del promemoria.
        val strade = if (Rifiuti.STRADA in spenti) emptyList() else strade(impegni, eventi, adesso)
        val modifiche = impegni.filter { it.siRicorda && (it.nuovo != null || it.saltato) || it.inSospeso(adesso) }
        val nuovi = impegni.filter { r -> r.proposto && r.quando > adesso && strade.none { it.impegno?.chiave == r.chiave } }
        // A pari ora la casa tiene l'ordine di qui: chi ha già un promemoria sbagliato viene prima di chi non ne ha.
        return strade.map { strada(it) } + modifiche.mapNotNull { modifica(it, adesso) } + nuovi.map { promemoria(it, eventi, manca, adesso) } + permessi(impegni)
    }

    private fun ordine(quando: Long, adesso: Long) = if (quando - adesso <= UN_GIORNO) Ordine.SCADE else Ordine.AGGIORNAMENTO

    private suspend fun menu(testo: String, r: RigaImpegno, voci: List<VoceDiMenu>, inPiu: String?, via: suspend () -> Unit): Menu {
        val messaggio = agenda.messaggi(r).lastOrNull()
        val apri = messaggio?.let { voce("Apri il messaggio") { mosse.apri(r.chiave) } }
        return Menu(testo, agenda.perche(r, inPiu), voci + listOfNotNull(apri), messaggio?.let { servizi.aree.registroNotifiche?.daChiedere(it) }, listOf(voce("Non dirmelo più", via)))
    }

    private fun voce(testo: String, fai: suspend () -> Unit) = VoceDiMenu(testo) { servizi.ambito.launch { fai() } }

    private suspend fun promemoria(r: RigaImpegno, eventi: List<InCalendario>, manca: String?, adesso: Long): Proposta {
        val detto = r.scritto(adesso)
        val testo = if (manca == r.chiave && servizi.permessi.stato(Permesso.AVVISI) != StatoPermesso.DATO) "Per avvisarti mi servono le notifiche · Consenti" else "$detto · Ricordamelo"
        val altrove = eventi.find { stessi(r, it) }?.takeIf { it.inizio != r.quando }?.let { "(nel calendario: ${it.inizio.locale().inOre()})" }
        val ore = altre(r, adesso).map { a -> voce(a.testo) { if (!mosse.altrimenti(r.chiave, a.codice)) CambiaOra.passata(servizi.contesto) } }
        val portami = r.luogo?.let { listOf(voce("Portami") { mosse.portami(it) }) }.orEmpty()
        val menu = menu(detto, r, ore + voce("Cambia ora") { CambiaOra.apri(servizi.contesto, r.chiave) } + portami, altrove) { mosse.via(r.chiave, volte = RIFIUTI) }
        return Proposta(
            "impegno:${r.chiave}", Rifiuti.PROMEMORIA, testo, menu.spiegazione.orEmpty(), ordine(r.quando, adesso), scade = r.quando,
            evidenza = r.quando.locale().inOre().takeIf { it in testo }, menu = menu, alVia = { mosse.via(r.chiave) },
        ) { mosse.ricorda(r.chiave, r.quando) }
    }

    private suspend fun modifica(r: RigaImpegno, adesso: Long): Proposta? {
        val quando = maxOf(r.nuovo ?: 0, r.quando).takeIf { it > adesso } ?: return null
        val nuovo = r.nuovo
        val detto = r.annuncio(adesso)
        val fai: suspend () -> Unit = { if (nuovo != null) mosse.sposta(r.chiave, nuovo) else mosse.togli(r.chiave, r.quando) }
        val promemoria = "Il promemoria ${if (r.suonato == null) "è" else "era"} ${quandoDetto(r.avviso!!, adesso)}, per l'impegno ${quandoDetto(r.quando, adesso)}."
        val togli = voce("Togli il promemoria") { mosse.togli(r.chiave) }.takeIf { r.siRicorda }
        val cambia = if (nuovo == null) emptyList() else listOfNotNull(voce("Cambia ora") { CambiaOra.apri(servizi.contesto, r.chiave) }, togli)
        val menu = menu(detto, r, cambia, promemoria) { mosse.lasciaCosi(r.chiave, RIFIUTI) }
        return Proposta(
            if (nuovo != null) "sposta:${r.chiave}:$nuovo" else "saltato:${r.chiave}", Rifiuti.MODIFICA, "$detto · ${if (nuovo != null) "Sposta" else "Togli il promemoria"}", menu.spiegazione.orEmpty(),
            ordine(quando, adesso), scade = quando, evidenza = nuovo?.locale()?.inOre(), menu = menu, alVia = { mosse.lasciaCosi(r.chiave, 1) }, alTocco = fai,
        )
    }

    // --- La strada ---

    /** Un messaggio e un evento sono la stessa cosa se si chiamano allo stesso modo, a poche ore di distanza: chi ha spostato può non averlo scritto nel calendario. */
    private fun stessi(r: RigaImpegno, e: InCalendario) = !e.tuttoIlGiorno && abs(e.inizio - r.quando) <= 3 * UN_ORA && r.quando.locale().toLocalDate() == e.inizio.locale().toLocalDate() && simili(r.cosa, r.luogo, e.titolo, e.luogo)

    private fun strade(impegni: List<RigaImpegno>, eventi: List<InCalendario>, adesso: Long): List<Strada> {
        val vivi = impegni.filter { !it.saltato && (it.suona != null || it.proposto || it.fonti != "[]") }
        val dagliImpegni = vivi.mapNotNull { r ->
            val suo = eventi.find { stessi(r, it) }
            (r.luogo ?: suo?.luogo?.takeIf(::eUnIndirizzo))?.let { Strada("strada:${r.chiave}", r.cosa, it, r.nuovo ?: r.quando, r, suo?.id) }
        }
        // Ciò che si è spostato in un messaggio, o che lì è saltato, nel calendario può essere rimasto all'ora vecchia.
        val delCalendario = eventi.filter { e -> !e.tuttoIlGiorno && impegni.none { stessi(it, e) } }
            .mapNotNull { e -> e.luogo?.takeIf(::eUnIndirizzo)?.let { Strada("strada:evento:${e.id}:${e.inizio}", e.titolo, it, e.inizio, null, e.id) } }
        return (dagliImpegni + delCalendario).filter { it.quando in adesso + 1..adesso + UN_ORA && it.chiave !in fatte() && versoLeMappe(servizi.contesto, it.luogo) != null }.sortedBy { it.quando }
    }

    private suspend fun strada(s: Strada): Proposta {
        // Si accorcia il nome, mai l'indirizzo.
        val nome = if (s.cosa.length > 40) s.cosa.take(40).trimEnd() + "…" else s.cosa
        val r = s.impegno
        val apri = if (r != null && agenda.messaggi(r).isNotEmpty()) voce("Apri il messaggio") { mosse.apri(r.chiave) } else s.evento?.let { voce("Apri l'evento") { calendario.apri(it) } }
        val quando = "${s.cosa} ${quandoDetto(s.quando, adesso())}."
        val spiega = listOfNotNull(quando, if (r != null) agenda.perche(r) else "${s.luogo}\nViene dal calendario.").joinToString("\n")
        val copia = voce("Copia l'indirizzo") { copia(s.luogo) }
        // Del calendario non si porta niente sulla barra se non lo trascina l'utente: è lui a decidere di chiederlo.
        val chiedi = CosaTrascinabile(nome, Allegato.Testo("${s.cosa}, ${s.luogo}, ${quandoDetto(s.quando, adesso())}"))
        return Proposta(
            s.chiave, Rifiuti.STRADA, "$nome, ${s.luogo} · Portami", spiega, Ordine.SCADE, scade = s.quando,
            menu = Menu("$nome, ${s.luogo}", spiega, listOfNotNull(copia, apri), chiedi, listOf(voce("Non dirmelo più") { via(s, RIFIUTI) })),
            alVia = { via(s, 1) },
        ) {
            fatta(s)
            rifiuti.unSi(Rifiuti.STRADA)
            mosse.portami(s.luogo)
        }
    }

    private suspend fun via(s: Strada, volte: Int) {
        fatta(s)
        rifiuti.no(Rifiuti.STRADA, s.chiave, volte)
    }

    private fun fatte(): Set<String> = ricordo.getStringSet(FATTE, null).orEmpty().map { it.substringAfter(' ') }.toSet()

    /** Con davanti l'ora: quelle passate si dimenticano. */
    private fun fatta(s: Strada) {
        val vive = ricordo.getStringSet(FATTE, null).orEmpty().filter { it.substringBefore(' ').toLong() > adesso() }
        ricordo.edit { putStringSet(FATTE, (vive + "${s.quando} ${s.chiave}").toSet()) }
        battito.value++
    }

    private fun copia(testo: String) = servizi.contesto.getSystemService(android.content.ClipboardManager::class.java).setPrimaryClip(android.content.ClipData.newPlainText(testo, testo))

    // --- Un permesso che c'era e non c'è più, detto una volta ---

    private fun ricordaIPermessi() = PERMESSI.keys.forEach { p -> if (servizi.permessi.stato(p) == StatoPermesso.DATO) ricordo.edit { putBoolean("avuto.$p", true) } }

    private fun permessi(impegni: List<RigaImpegno>): List<Proposta> = PERMESSI.mapNotNull { (p, frase) ->
        val manca = ricordo.getBoolean("avuto.$p", false) && servizi.permessi.stato(p) != StatoPermesso.DATO
        if (!manca || p == Permesso.AVVISI && impegni.none { it.siRicorda }) return@mapNotNull null
        fun detto() { ricordo.edit { putBoolean("avuto.$p", false) }; battito.value++ }
        val basta = voce("Non dirmelo più") { detto() }
        Proposta("impegni_permesso:$p", "impegni_permesso.$p", "$frase · Riattiva", PERCHE_IL_PERMESSO, Ordine.AGGIORNAMENTO, menu = Menu(frase, PERCHE_IL_PERMESSO, inFondo = listOf(basta)), alVia = { detto() }) {
            servizi.permessi.chiedi(p)
            detto()
            ricordaIPermessi()
        }
    }

    private companion object {
        const val FATTE = "strade"
        const val PERCHE_IL_PERMESSO = "Il permesso c'era e adesso non c'è più. Senza, tutto il resto funziona."
        val PERMESSI = mapOf(Permesso.AVVISI to "Senza le notifiche i promemoria non suonano", Permesso.CALENDARIO to "Non leggo più il calendario")
    }
}
