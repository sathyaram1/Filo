package red.filo.app.aree.impegni

import java.util.UUID
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaImpegno
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.inTesta
import red.filo.app.comune.normalizza

/** Un messaggio da cui viene un impegno: la sua notifica. */
internal data class Fonte(val chiave: String, val quando: Long)

internal val RigaImpegno.leFonti: List<Fonte>
    get() = JSONArray(fonti).let { a -> List(a.length()) { a.getJSONObject(it) } }.map { Fonte(it.getString("chiave"), it.getLong("quando")) }

private fun List<Fonte>.inTesto() = JSONArray(distinct().map { JSONObject().put("chiave", it.chiave).put("quando", it.quando) }).toString()

/** Ha un promemoria che deve ancora suonare. */
internal val RigaImpegno.siRicorda get() = suona != null && suonato == null

/** Solo una proposta: viene da un messaggio, e nessuno ha detto niente. */
internal val RigaImpegno.proposto get() = suona == null && !via && fonti != "[]"

/** «Bruni» e «Riunione con Bruni», «Gita» e «Ritrovo per la gita», o lo stesso indirizzo. Alla stessa ora sono la stessa cosa. */
internal fun simili(cosa: String, luogo: String?, altraCosa: String, altroLuogo: String?): Boolean {
    fun parole(t: String?) = t?.let(::normalizza)?.split(" ")?.filter { it.length >= 3 && it !in VUOTE }.orEmpty().toSet()
    return parole(cosa).any { it in parole(altraCosa) } || parole(luogo).any { it in parole(altroLuogo) }
}

private val VUOTE = setOf(
    "per", "con", "del", "dei", "della", "delle", "dello", "dal", "dalla", "alla", "alle", "allo", "nel", "nella", "una", "uno", "gli", "sul", "sulla",
    "via", "viale", "piazza", "corso", "largo", "ore", "chiamare", "chiamata", "prendere", "portare", "andare", "incontro", "appuntamento", "riunione", "visita",
)

/**
 * L'unico posto che cambia gli impegni, le loro righe nel filo e la sveglia, uno alla volta. Ogni impegno ha nel filo una
 * riga sola, che dice com'è adesso ([rigaDelFilo]).
 */
internal class Agenda(private val servizi: Servizi, val suono: Suono, val adesso: () -> Long) {
    private val tabella get() = servizi.archivio.impegni()
    private val filo get() = servizi.filo
    private val registro get() = servizi.aree.registroNotifiche
    private val unoAllaVolta = Mutex()

    /** Le righe che stanno chiedendo qualcosa ([chiedi]): tornando in Filo, magari proprio dal permesso negato, la domanda deve esserci ancora. */
    private val chieste = mutableSetOf<String>()

    val tutti: Flow<List<RigaImpegno>> get() = tabella.tutti()

    suspend fun dellaChat(chat: String) = tutti.first().filter { it.chat == chat && (it.nuovo ?: it.quando) > adesso() && !it.saltato }

    // --- Dai messaggi ---

    /** Sposta e disdice solo ciò che è nato nella stessa conversazione: fra quelli di [v] non c'è altro. */
    suspend fun accogli(v: DaLeggere, letti: List<Letto>) = unoAllaVolta.withLock {
        for (l in letti) {
            val suo = l.di?.drop(1)?.toIntOrNull()?.let { v.aperti.getOrNull(it - 1) }?.let { tabella.leggi(it.chiave) }
            when {
                l.tipo == Letto.Tipo.DISDICE -> suo?.let { disdici(it) }
                suo != null && l.tipo == Letto.Tipo.CAMBIA -> sposta(suo, l, v)
                else -> nuovo(l, v)
            }
        }
    }

    private fun Detto.fuso() = zona?.let { "${it.id} ${citta ?: it.id.substringAfterLast('/').replace('_', ' ')}" }

    private suspend fun nuovo(l: Letto, v: DaLeggere): RigaImpegno? {
        val cosa = l.cosa ?: return null
        val m = momento(l.detto, v.arrivo)?.takeIf { it.quando > adesso() } ?: return null
        val fonte = Fonte(v.riga.chiave, v.riga.quando)
        val uguale = tutti.first().find { (it.quando == m.quando || it.nuovo == m.quando) && simili(it.cosa, it.luogo, cosa, l.luogo) }
        if (uguale != null) return uguale.copy(fonti = (uguale.leFonti + fonte).inTesto(), luogo = uguale.luogo ?: l.luogo).also { salva(it, crea = false) }
        return salva(RigaImpegno(
            UUID.randomUUID().toString(), cosa, m.quando, l.luogo, l.detto.parole, m.dedotta, l.detto.altre.joinToString(" "), l.detto.fuso(),
            listOf(fonte).inTesto(), chatDi(v.riga),
        ))
    }

    private suspend fun sposta(r: RigaImpegno, l: Letto, v: DaLeggere): RigaImpegno {
        val era = (r.nuovo ?: r.quando).locale(l.detto.zona ?: v.arrivo.zone)
        val fermo = l.detto.ora == null && l.detto.fraMinuti == null && l.detto.giorno.isEmpty()
        // «Meglio alle 17» resta in quel giorno, «facciamo venerdì» resta a quell'ora.
        val m = if (fermo) null else momento(l.detto.copy(giorno = l.detto.giorno.ifEmpty { era.toLocalDate().toString() }, ora = l.detto.ora ?: era.toLocalTime()), v.arrivo)
        val quando = m?.quando?.takeIf { it > adesso() } ?: r.nuovo ?: r.quando
        val base = r.copy(fonti = (r.leFonti + Fonte(v.riga.chiave, v.riga.quando)).inTesto(), luogo = if (r.siRicorda) r.luogo ?: l.luogo else l.luogo ?: r.luogo, cosa = if (r.siRicorda) r.cosa else l.cosa ?: r.cosa, saltato = false)
        if (quando == (r.nuovo ?: r.quando)) return base.also { salva(it, crea = false) }
        val nuovo = base.copy(parole = l.detto.parole, dedotta = m!!.dedotta, altre = l.detto.altre.joinToString(" "), zona = l.detto.fuso())
        return when {
            quando == r.quando -> salva(nuovo.copy(nuovo = null))
            r.siRicorda -> salva(nuovo.copy(nuovo = quando), inFondo = true)
            else -> salva(nuovo.copy(quando = quando, prima = r.quando, suona = null, suonato = null), crea = !r.via)
        }
    }

    private suspend fun disdici(r: RigaImpegno) = when {
        r.siRicorda -> { salva(r.copy(saltato = true, nuovo = null), inFondo = true); Unit }
        r.suona != null -> tabella.scrivi(r.copy(saltato = true))
        else -> elimina(r)
    }

    // --- Dall'utente ---

    /**
     * → com'è adesso, o niente se non c'è più o se [vista], l'ora che si leggeva toccando, intanto è cambiata. [inChat]: lo si è
     * chiesto a parole, e la riga nuova la scrive chi ha chiesto.
     */
    suspend fun cambia(chiave: String, vista: Long? = null, inChat: Boolean = false, come: (RigaImpegno) -> RigaImpegno): RigaImpegno? = unoAllaVolta.withLock {
        val prima = tabella.leggi(chiave)?.takeIf { vista == null || (it.nuovo ?: it.quando) == vista } ?: return@withLock null
        suono.togli(chiave)
        if (!inChat) return@withLock salva(come(prima), prima = prima)
        evento(prima)?.let { filo.togli(it) }
        chieste -= chiave
        val dopo = come(prima).copy(evento = null)
        tabella.scrivi(dopo)
        rimettiLaSveglia()
        dopo
    }

    /** Chiesto a parole. La sua riga la scrive chi ha chiesto. Una proposta dello stesso impegno diventa questa. */
    suspend fun metti(cosa: String, quando: Long, suona: Long, luogo: String?): RigaImpegno = unoAllaVolta.withLock {
        val proposta = tutti.first().find { it.suona == null && it.quando == quando && simili(it.cosa, it.luogo, cosa, luogo) }
        proposta?.evento?.let { filo.togli(it) }
        val r = (proposta ?: RigaImpegno(UUID.randomUUID().toString(), cosa, quando)).copy(cosa = cosa, luogo = luogo ?: proposta?.luogo, suona = suona, via = false, evento = null)
        r.also { tabella.scrivi(it); rimettiLaSveglia() }
    }

    /** «Annulla»: torna com'era, con una riga sua. Quella che diceva cosa era cambiato la segna annullata il filo. */
    suspend fun ripristina(prima: RigaImpegno) = unoAllaVolta.withLock {
        suono.togli(prima.chiave)
        if (prima.siRicorda || prima.proposto) salva(prima.copy(evento = null), nuova = true) else tabella.togli(prima.chiave)
        rimettiLaSveglia()
    }

    suspend fun leggi(chiave: String) = tabella.leggi(chiave)

    suspend fun togli(chiave: String) = unoAllaVolta.withLock { tabella.togli(chiave); suono.togli(chiave); rimettiLaSveglia() }

    /** Mandata via: la riga del filo se ne va con lei. Se poi l'ora cambia resta mandata via. */
    suspend fun via(chiave: String) = unoAllaVolta.withLock {
        val r = tabella.leggi(chiave) ?: return@withLock
        if (r.suona != null) return@withLock
        r.evento?.let { filo.togli(it) }
        tabella.scrivi(r.copy(via = true, evento = null))
    }

    /** La riga del filo mostra altro finché non si sceglie: gli anticipi, o ciò che manca per avvisare. */
    suspend fun chiedi(chiave: String, cosa: CosaNelFilo.Azione) = unoAllaVolta.withLock {
        val r = tabella.leggi(chiave) ?: return@withLock
        val id = evento(r)
        chieste += chiave
        val messa = id != null && filo.aggiorna(id, cosa.copy(domanda = (filo.leggi(id)?.cosa as? CosaNelFilo.Azione)?.domanda))
        if (!messa) tabella.scrivi(r.copy(evento = filo.aggiungi(cosa).id))
    }

    /** La sua riga nel filo: di un promemoria chiesto a parole l'ha scritta chi ha chiesto, e la si riconosce da come si annulla. */
    suspend fun evento(r: RigaImpegno): Long? =
        r.evento ?: if (r.suona == null) null else filo.flusso(300).first().lastOrNull { e -> (e.cosa as? CosaNelFilo.Azione)?.let { !it.annullata && it.disfa?.ricevuta?.contains(r.chiave) == true } == true }?.id

    // --- L'ora ---

    /**
     * Suona ciò che è arrivato alla sua ora. Se il telefono era spento, un impegno ancora futuro suona adesso; di uno passato
     * resta scritto che non si è potuto.
     */
    suspend fun suona() = unoAllaVolta.withLock {
        for (r in tutti.first().filter { it.siRicorda && it.suona!! <= adesso() }) {
            val gia = suono.giaSuonato(r)
            val suonato = r.copy(suonato = adesso())
            val perso = !gia && (!suono.puo() || adesso() - r.suona!! > TARDI && r.quando < adesso())
            if (perso) {
                val perche = if (!suono.puo()) "Senza le notifiche non ho potuto avvisarti" else if (suono.accesoDal() > r.suona!!) "Il telefono era spento" else "Non ho potuto avvisarti"
                salva(suonato, inFondo = true, perso = perche)
            } else {
                val scritto = salva(suonato)
                suono.avvisa(scritto, evento(scritto), adesso(), zitto = gia)
            }
        }
        rimettiLaSveglia()
    }

    suspend fun rimettiLaSveglia() = suono.metti(tutti.first().filter { it.siRicorda })

    /** Ciò che cambia da solo: l'ora passata, il giorno come si scrive, un messaggio cancellato da chi l'aveva mandato. */
    suspend fun riguarda() = unoAllaVolta.withLock {
        for (r in tutti.first()) {
            val fonti = r.leFonti.filter { ce(it) }
            when {
                r.chiave in chieste && r.quando > adesso() -> Unit
                r.siRicorda -> salva(r.copy(fonti = fonti.inTesto()), crea = false)
                r.quando < adesso() - UNA_SETTIMANA -> tabella.togli(r.chiave)
                r.suona != null -> if (fonti != r.leFonti) tabella.scrivi(r.copy(fonti = fonti.inTesto()))
                r.quando <= adesso() || fonti.isEmpty() -> elimina(r)
                else -> salva(r.copy(fonti = fonti.inTesto()), crea = false)
            }
        }
    }

    private suspend fun elimina(r: RigaImpegno) {
        // Dopo «Annulla il promemoria» la riga dice ciò che ha fatto l'utente: resta.
        if (!r.via) r.evento?.let { filo.togli(it) }
        tabella.togli(r.chiave)
    }

    // --- Da dove viene ---

    suspend fun messaggi(r: RigaImpegno): List<RigaNotifica> = r.leFonti.flatMap { f -> ricerca(f) }

    private suspend fun ricerca(f: Fonte): List<RigaNotifica> =
        servizi.archivio.notifiche().dellaChiave(f.chiave, f.quando).filter { it.quando == f.quando }.let { registro?.comeSono(it.map { r -> r.id }) }.orEmpty()

    /** Chi scrive può cancellare un messaggio per un paio di giorni. Dopo, se manca è perché l'archivio delle notifiche si è svuotato. */
    private suspend fun ce(f: Fonte) = registro == null || adesso() - f.quando > 3 * UN_GIORNO || ricerca(f).isNotEmpty()

    /** In testa alla pressione lunga. */
    suspend fun perche(r: RigaImpegno, inPiu: String? = null): String? {
        val oggi = adesso().locale().toLocalDate()
        val fonti = messaggi(r).map { m -> m.quando.locale().let { "${registro?.inUnaRiga(m)} (${it.toLocalDate().inTesta(oggi).lowercase()} alle ${it.inOre()})" } }
        return (fonti + listOfNotNull(r.luogo, r.prima?.let { "Prima era ${quandoDetto(it, adesso())}." }, inPiu)).joinToString("\n").ifEmpty { null }
    }

    // --- La riga nel filo ---

    /**
     * [crea]: falso se la riga si aggiorna soltanto; tolta dall'utente, non torna. [inFondo]: è successo adesso, e si legge dopo ciò
     * che c'è. [nuova]: quella che c'è racconta un'altra cosa, e resta.
     */
    private suspend fun salva(r: RigaImpegno, prima: RigaImpegno? = null, crea: Boolean = true, inFondo: Boolean = false, nuova: Boolean = false, perso: String? = null): RigaImpegno {
        val id = if (nuova) null else evento(r)
        val vecchia = (id?.let { filo.leggi(it) }?.cosa as? CosaNelFilo.Azione)?.takeUnless { it.annullata }
        val riga = rigaDelFilo(r, adesso(), vecchia, prima, perche(r), suono.esatte(), perso)
        val evento = when {
            vecchia == null -> if (crea) filo.aggiungi(riga).id else r.evento
            inFondo -> { filo.togli(id); filo.aggiungi(riga).id }
            else -> { if (riga != vecchia) filo.aggiorna(id, riga); id }
        }
        chieste -= r.chiave
        val salvata = r.copy(evento = evento)
        // Riscritta uguale sveglierebbe chi guarda la tabella, che la riguarderebbe e la riscriverebbe, senza fine.
        if (tabella.leggi(r.chiave) != salvata) tabella.scrivi(salvata)
        rimettiLaSveglia()
        return salvata
    }

    private companion object {
        /** Oltre questo ritardo un impegno già cominciato non suona più. */
        const val TARDI = 15 * 60_000L
        const val UNA_SETTIMANA = 7 * UN_GIORNO
    }
}
