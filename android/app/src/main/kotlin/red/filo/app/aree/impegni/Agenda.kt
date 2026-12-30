package red.filo.app.aree.impegni

import java.util.UUID
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.alle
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

private val RigaImpegno.chats get() = chat?.split("\n").orEmpty()

/** Ne parla anche il messaggio di [v]: da lì in poi pure la sua conversazione lo può spostare. */
private fun RigaImpegno.anche(v: DaLeggere) = copy(fonti = (leFonti + Fonte(v.riga.chiave, v.riga.quando)).inTesto(), chat = (chats + chatDi(v.riga)).distinct().joinToString("\n"))

/** Ha un promemoria che deve ancora suonare. */
internal val RigaImpegno.siRicorda get() = suona != null && suonato == null

/** Ha già avvisato per l'ora di prima, e quella nuova deve ancora venire. */
internal fun RigaImpegno.inSospeso(adesso: Long) = suonato != null && nuovo != null && nuovo > adesso

/** Quando suona davvero. Se un messaggio lo anticipa non aspetta il sì: all'ora di prima sarebbe tardi. */
internal val RigaImpegno.avviso: Long? get() = suona?.let { s -> minOf(s, nuovo?.let { it - (quando - s) } ?: s) }

/** Solo una proposta: viene da un messaggio, e nessuno ha detto niente. */
internal val RigaImpegno.proposto get() = suona == null && !via && !saltato && fonti != "[]"

/** Una proposta che nel filo non c'è mai stata: mentre erano spente, o perché era saltata. Tolta dall'utente, il suo [RigaImpegno.evento] resta. */
private val RigaImpegno.daScrivere get() = proposto && evento == null

/** «Bruni» e «Riunione con Bruni», «Gita» e «Ritrovo per la gita», o lo stesso indirizzo. Alla stessa ora sono la stessa cosa. */
internal fun simili(cosa: String, luogo: String?, altraCosa: String, altroLuogo: String?): Boolean {
    fun parole(t: String) = normalizza(t).split(" ").filter { it.length >= 3 && it !in VUOTE }.toSet()
    return parole(cosa).any { it in parole(altraCosa) } || stessoPosto(luogo, altroLuogo)
}

/** Uno può dire più dell'altro («via Verdi 8» e «Via Verdi 8, 20121 Milano»), non altro: la sola città non basta. */
private fun stessoPosto(uno: String?, altro: String?): Boolean {
    val (corto, lungo) = listOf(uno, altro).map { t -> t?.let(::normalizza)?.split(" ").orEmpty().toSet() }.sortedBy { it.size }
    return corto.size >= 2 && lungo.containsAll(corto)
}

private val VUOTE = setOf(
    "per", "con", "del", "dei", "della", "delle", "dello", "dal", "dalla", "alla", "alle", "allo", "nel", "nella", "una", "uno", "gli", "sul", "sulla",
    "via", "viale", "piazza", "corso", "largo", "ore", "chiamare", "chiamata", "prendere", "portare", "andare", "incontro", "appuntamento", "riunione", "visita",
)

/**
 * L'unico posto che cambia gli impegni, le loro righe nel filo e la sveglia, uno alla volta. Ogni impegno ha nel filo una
 * riga sola, che dice com'è adesso ([rigaDelFilo]).
 */
internal class Agenda(private val servizi: Servizi, val suono: Suono, private val rifiuti: Rifiuti, val adesso: () -> Long) {
    private val tabella get() = servizi.archivio.impegni()
    private val filo get() = servizi.filo
    private val registro get() = servizi.aree.registroNotifiche
    private val unoAllaVolta = Mutex()

    /** Le righe che stanno chiedendo qualcosa ([chiedi]): tornando in Filo, magari proprio dal permesso negato, la domanda deve esserci ancora. */
    private val chieste = mutableSetOf<String>()

    val tutti: Flow<List<RigaImpegno>> get() = tabella.tutti()

    /** Anche i disdetti: chi ha disdetto può ripensarci. */
    suspend fun dellaChat(chat: String) = tutti.first().filter { chat in it.chats && (it.nuovo ?: it.quando) > adesso() }

    // --- Dai messaggi ---

    /** Sposta e disdice solo ciò di cui si è parlato nella stessa conversazione: fra quelli di [v] non c'è altro. */
    suspend fun accogli(v: DaLeggere, letti: List<Letto>) = unoAllaVolta.withLock {
        for (l in letti) {
            val suo = l.di?.drop(1)?.toIntOrNull()?.let { v.aperti.getOrNull(it - 1) }?.let { tabella.leggi(it.chiave) }
            when {
                l.tipo == Letto.Tipo.DISDICE -> suo?.let { disdici(it, v) }
                suo != null && l.tipo == Letto.Tipo.CAMBIA -> sposta(suo, l, v)
                else -> nuovo(l, v)
            }
        }
    }

    private fun Detto.fuso() = zona?.let { "${it.id} ${citta ?: it.id.substringAfterLast('/').replace('_', ' ')}" }
    private fun Momento.altre(detto: Detto) = (detto.altre + listOfNotNull(altroGiorno)).joinToString(" ")

    private suspend fun nuovo(l: Letto, v: DaLeggere): RigaImpegno? {
        val cosa = l.cosa ?: return null
        val m = momento(l.detto, v.arrivo)?.takeIf { it.quando > adesso() } ?: return null
        val uguale = tutti.first().find { (it.quando == m.quando || it.nuovo == m.quando) && simili(it.cosa, it.luogo, cosa, l.luogo) }
        if (uguale != null) {
            // Ridetto da chi l'aveva spostato o disdetto, vale di nuovo com'era.
            val ripensato = chatDi(v.riga) in uguale.chats
            val r = uguale.anche(v).copy(luogo = uguale.luogo ?: l.luogo, saltato = uguale.saltato && !ripensato, nuovo = uguale.nuovo.takeUnless { ripensato && m.quando == uguale.quando })
            return salva(r, crea = r.daScrivere)
        }
        return salva(RigaImpegno(UUID.randomUUID().toString(), cosa, m.quando, l.luogo, l.detto.parole, m.dedotta, m.altre(l.detto), l.detto.fuso()).anche(v))
    }

    private suspend fun sposta(r: RigaImpegno, l: Letto, v: DaLeggere): RigaImpegno {
        val era = (r.nuovo ?: r.quando).locale(l.detto.zona ?: v.arrivo.zone)
        val fermo = l.detto.ora == null && l.detto.fraMinuti == null && l.detto.giorno.isEmpty() && l.detto.settimane == 0
        // «Meglio alle 17» resta in quel giorno, «facciamo venerdì» resta a quell'ora, «slitta di una settimana» conta da dov'era.
        val giorno = l.detto.giorno.ifEmpty { era.toLocalDate().plusWeeks(l.detto.settimane.toLong()).toString() }
        val m = if (fermo) null else momento(l.detto.copy(giorno = giorno, ora = l.detto.ora ?: era.toLocalTime()), v.arrivo)
        val quando = m?.quando?.takeIf { it > adesso() } ?: r.nuovo ?: r.quando
        val promesso = r.suona != null
        val base = r.anche(v).copy(luogo = l.luogo ?: r.luogo, cosa = if (promesso) r.cosa else l.cosa ?: r.cosa, saltato = false)
        if (quando == (r.nuovo ?: r.quando)) return salva(base, crea = base.daScrivere, inFondo = promesso && (r.saltato || l.luogo != null && !stessoPosto(l.luogo, r.luogo)))
        val nuovo = base.copy(parole = l.detto.parole, dedotta = m!!.dedotta, altre = m.altre(l.detto), zona = l.detto.fuso())
        return when {
            quando == r.quando -> salva(nuovo.copy(nuovo = null))
            promesso -> salva(nuovo.copy(nuovo = quando), inFondo = true)
            else -> salva(nuovo.copy(quando = quando, prima = r.quando), crea = !r.via)
        }
    }

    /** Resta scritto anche senza un promemoria: il calendario può non saperlo, e ne riproporrebbe la strada. */
    private suspend fun disdici(r: RigaImpegno, v: DaLeggere) {
        if (r.saltato) return
        val saltato = r.anche(v).copy(saltato = true, nuovo = null)
        if (r.suona != null) { salva(saltato, inFondo = true); return }
        if (r.via) return tabella.scrivi(saltato)
        r.evento?.let { filo.togli(it) }
        tabella.scrivi(saltato.copy(evento = null))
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

    /**
     * Chiesto a parole. La sua riga la scrive chi ha chiesto. Una proposta dello stesso impegno diventa questa. → com'è adesso, e
     * la proposta che era.
     */
    suspend fun metti(cosa: String, quando: Long, suona: Long, luogo: String?): Pair<RigaImpegno, RigaImpegno?> = unoAllaVolta.withLock {
        val proposta = tutti.first().find { it.suona == null && it.quando == quando && simili(it.cosa, it.luogo, cosa, luogo) }
        proposta?.evento?.let { filo.togli(it) }
        val r = (proposta ?: RigaImpegno(UUID.randomUUID().toString(), cosa, quando)).copy(cosa = cosa, luogo = luogo ?: proposta?.luogo, suona = suona, saltato = false, via = false, evento = null)
        tabella.scrivi(r)
        rimettiLaSveglia()
        r to proposta
    }

    /** «Annulla»: torna com'era, con una riga sua. Quella che diceva cosa era cambiato la segna annullata il filo. */
    suspend fun ripristina(prima: RigaImpegno) = unoAllaVolta.withLock {
        suono.togli(prima.chiave)
        when {
            prima.siRicorda || prima.proposto || prima.inSospeso(adesso()) -> salva(prima.copy(evento = null), nuova = true)
            prima.fonti != "[]" -> tabella.scrivi(prima.copy(evento = null))
            else -> tabella.togli(prima.chiave)
        }
        rimettiLaSveglia()
    }

    suspend fun leggi(chiave: String) = tabella.leggi(chiave)

    /** «Annulla» di uno chiesto a parole. Se intanto ne ha parlato un messaggio, resta la sua proposta. */
    suspend fun togli(chiave: String) = unoAllaVolta.withLock {
        suono.togli(chiave)
        val r = tabella.leggi(chiave)?.let { it.copy(quando = it.nuovo ?: it.quando, nuovo = null, suona = null, suonato = null, evento = null) }
        if (r?.proposto == true) salva(r, nuova = true) else tabella.togli(chiave)
        rimettiLaSveglia()
    }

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
        for (r in tutti.first().filter { it.siRicorda && it.avviso!! <= adesso() }) {
            val gia = suono.giaSuonato(r)
            val suonato = r.copy(suonato = adesso())
            val perso = !gia && (!suono.puo() || adesso() - r.avviso!! > TARDI && maxOf(r.quando, r.nuovo ?: 0) < adesso())
            if (perso) {
                val perche = if (!suono.puo()) "Senza le notifiche non ho potuto avvisarti" else if (suono.accesoDal() > r.avviso!!) "Il telefono era spento" else "Non ho potuto avvisarti"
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
            val viva = if (fonti == r.leFonti) r else r.copy(fonti = fonti.inTesto()).also { spoglia(it) }
            val passato = r.quando <= adesso()
            when {
                r.chiave in chieste && !passato -> Unit
                r.siRicorda -> salva(viva, crea = false)
                r.quando < adesso() - UNA_SETTIMANA -> tabella.togli(r.chiave)
                r.suona != null && !chiede(r) || r.via && passato -> if (viva != r) tabella.scrivi(viva)
                r.suona == null && !r.via && (passato || fonti.isEmpty()) -> { r.evento?.let { filo.togli(it) }; tabella.togli(r.chiave) }
                else -> salva(viva, crea = viva.daScrivere)
            }
        }
    }

    /** Già suonato, ma la sua riga offre ancora l'ora nuova: passata quella, smette. */
    private suspend fun chiede(r: RigaImpegno) = r.nuovo != null && (evento(r)?.let { filo.leggi(it) }?.cosa as? CosaNelFilo.Azione)?.aspetta == true

    /** Chi l'ha scritto ha cancellato il messaggio: nessuna riga ne tiene la copia, nemmeno quelle di cose già fatte. */
    private suspend fun spoglia(r: RigaImpegno) {
        val perche = perche(r)
        for (e in filo.flusso(1_000).first()) {
            val riga = e.cosa as? CosaNelFilo.Azione ?: continue
            val sua = e.id == r.evento || riga.disfa?.ricevuta?.contains(r.chiave) == true || riga.seguiti.any { r.chiave in it.argomenti }
            if (sua && riga.perche != null) filo.aggiorna(e.id, riga.copy(perche = perche))
        }
    }

    // --- Da dove viene ---

    suspend fun messaggi(r: RigaImpegno): List<RigaNotifica> = r.leFonti.flatMap { f -> ricerca(f) }

    private suspend fun ricerca(f: Fonte): List<RigaNotifica> =
        servizi.archivio.notifiche().dellaChiave(f.chiave, f.quando).filter { it.quando == f.quando }.let { registro?.comeSono(it.map { r -> r.id }) }.orEmpty()

    /** Chi scrive può cancellare un messaggio per un paio di giorni. Dopo, se manca è perché l'archivio delle notifiche si è svuotato. */
    private suspend fun ce(f: Fonte) = registro == null || adesso() - f.quando > 3 * UN_GIORNO || ricerca(f).isNotEmpty()

    /** Se può andare al modello, quando l'utente chiede dei suoi impegni: ciò che viene dalle notifiche ha le loro stesse regole. */
    suspend fun esce(r: RigaImpegno): Boolean {
        val filtro = servizi.aree.filtro
        return r.chat == null || filtro != null && filtro.riguarda("") && messaggi(r).all(filtro::siPuoChiedere)
    }

    /** In testa alla pressione lunga. */
    suspend fun perche(r: RigaImpegno, inPiu: String? = null): String? {
        val oggi = adesso().locale().toLocalDate()
        val fonti = messaggi(r).map { m -> m.quando.locale().let { "${registro?.inUnaRiga(m)} (${it.toLocalDate().inTesta(oggi).lowercase()} ${alle(it.toLocalTime())})" } }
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
        // Ciò che l'utente ha spento tace anche qui: dell'ora nuova allora si sa quando il promemoria suona.
        val zitto = r.siRicorda && (r.nuovo != null || r.saltato) && rifiuti.spento(Rifiuti.MODIFICA)
        val mostrato = if (zitto) r.copy(nuovo = null, saltato = false) else r
        val riga = rigaDelFilo(mostrato, adesso(), vecchia, prima, perche(r), suono.esatte(), perso)
        val evento = when {
            vecchia == null -> if (nuova || crea && !(r.proposto && rifiuti.spento(Rifiuti.PROMEMORIA))) filo.aggiungi(riga).id else r.evento
            inFondo && !zitto -> { filo.togli(id); filo.aggiungi(riga).id }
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
