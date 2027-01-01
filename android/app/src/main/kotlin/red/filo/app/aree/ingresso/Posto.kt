package red.filo.app.aree.ingresso

import android.util.Log
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Accesso
import red.filo.app.comune.contratti.Regia
import red.filo.app.comune.contratti.StatoDelPosto

/** Com'è andata con un invito. */
internal enum class EsitoInvito { DENTRO, GIA_DENTRO, NON_VALE_PIU, NON_LO_CONOSCO, IN_LISTA, SOSPESO, SENZA_RETE, C_E_UNA_CHIAVE, RESTA_LA_CHIAVE }

/** Una notizia per la riga: resta finché la si tocca o la si manda via. [inviti]: quelli di cui parla. */
internal class Notizia(val esito: EsitoInvito, val inviti: List<String>)

/**
 * Il posto di questo telefono. Lo chiede da solo, aspetta in lista, tiene il conto della settimana: gli stessi passi del PC
 * (`src/shared/ingressoLibero.js`), decisi dal server. Con una chiave propria non chiede niente, e il posto resta di altri.
 */
internal class Posto(private val servizi: Servizi, private val attrezzi: Attrezzi, val appunti: Appunti) : Accesso {
    private val impostazioni = servizi.impostazioni
    private val servizio = Servizio(attrezzi.indirizzi, attrezzi.http, attrezzi.versione, object : Custodia {
        override fun leggi() = impostazioni.leggi(IDENTITA).ifEmpty { null }?.let(attrezzi.cifra::apri)
        override fun scrivi(segreto: String) { impostazioni.scrivi(IDENTITA, attrezzi.cifra.chiudi(segreto)) }
    }, attrezzi.adesso)
    private val segnalazioni = Segnalazioni(impostazioni, servizio, attrezzi.versione, attrezzi.adesso)

    private val _ricordo = MutableStateFlow(Ricordo.da(impostazioni.leggi(RICORDO)))
    val ricordo: StateFlow<Ricordo> = _ricordo.asStateFlow()
    private val _regia = MutableStateFlow(regiaDaTesto(impostazioni.leggi(REGIA)) ?: REGIA_DI_PARTENZA)
    override val regia: StateFlow<Regia> = _regia.asStateFlow()
    val notizia = MutableStateFlow<Notizia?>(null)

    /** Com'è andata l'ultima volta che si è provato un invito: chi aspettava il suo turno può trovarlo già usato. */
    @Volatile private var ultima: Notizia? = null

    /** Nullo finché non si è guardato se c'è una chiave propria. */
    @Volatile private var conChiaveTua: Boolean? = null
    private val _stato = MutableStateFlow(_ricordo.value.stato(chiave() != null, attrezzi.adesso()))
    override val stato: StateFlow<StatoDelPosto> = _stato.asStateFlow()

    private val unoAllaVolta = Mutex()
    private val sveglia = Channel<Unit>(Channel.CONFLATED)
    @Volatile private var passi = 0
    @Volatile private var riaperto = false
    @Volatile private var daRileggere = false
    @Volatile private var regiaLetta = 0L
    private var rifiutoGuardato = 0L

    val chiaveTua: Flow<Boolean> get() = servizi.aree.domande?.chiaveTua ?: flowOf(false)
    private val fermate get() = servizi.aree.domande?.senzaRisposta ?: flowOf(emptyList())

    fun avvia() {
        val ambito = servizi.ambito
        ambito.launch {
            chiaveTua.distinctUntilChanged().collect { conChiaveTua = it; riguarda(); sveglia.trySend(Unit) }
        }
        ambito.launch { attrezzi.davanti.filter { it }.collect { riaperto = true; riguarda(); sveglia.trySend(Unit) } }
        ambito.launch { attrezzi.tornaLaRete.collect { if (_ricordo.value.falliti > 0) { cambia { it.copy(ritenta = 0) }; sveglia.trySend(Unit) } } }
        ambito.launch { stato.map { it.siAspetta }.distinctUntilChanged().collect { attrezzi.sottofondo(it) } }
        ambito.launch {
            while (true) {
                passo(forza = riaperto.also { riaperto = false })
                withTimeoutOrNull(finoAlProssimo()) { sveglia.receive() }
            }
        }
    }

    val siAspetta get() = stato.value.siAspetta
    private val StatoDelPosto.siAspetta get() = this is StatoDelPosto.InLista || this is StatoDelPosto.InArrivo || this is StatoDelPosto.Irraggiungibile

    /** Dal lavoro in sottofondo, con Filo chiuso. */
    suspend fun ricontrolla() = passo(forza = true)

    // ---- Per chi manda le domande

    override fun chiave(): String? = impostazioni.leggi(CHIAVE_DEL_POSTO).ifEmpty { null }?.let(attrezzi.cifra::apri)

    override suspend fun pronto(): StatoDelPosto {
        // Chi ha appena detto «Usa Filo senza chiave» arriva qui prima che lo sappia il resto dell'area.
        conChiaveTua = chiaveTua.first()
        riguarda()
        val ora = attrezzi.adesso()
        val r = _ricordo.value
        val basta = when (stato.value) {
            is StatoDelPosto.NonServe, is StatoDelPosto.Dentro -> true
            is StatoDelPosto.InLista, is StatoDelPosto.Sospeso -> ora - r.guardato < UN_MINUTO
            is StatoDelPosto.Finito -> ora - maxOf(r.letto, r.finito) < UN_MINUTO
            is StatoDelPosto.InArrivo, is StatoDelPosto.Irraggiungibile -> false
        }
        if (basta) return stato.value
        val lavoro = servizi.ambito.launch { passo(forza = true) }
        // Appena c'è il posto la domanda parte: il conto della settimana si legge dopo.
        withTimeoutOrNull(attrezzi.pazienza) { merge(stato.filter { it is StatoDelPosto.Dentro }.map {}, flow { emit(lavoro.join()) }).first() }
        return stato.value
    }

    /** Chi ha chiesto può stancarsi e andarsene: il posto si finisce di prendere lo stesso. */
    private suspend fun <T> aspettando(cosa: suspend () -> T): T? = withTimeoutOrNull(attrezzi.pazienza) { servizi.ambito.async { cosa() }.await() }

    override suspend fun rifiutata(chiave: String): Boolean = aspettando {
        unoAllaVolta.withLock {
            val ora = attrezzi.adesso()
            if (chiave() == chiave && ora - rifiutoGuardato >= UN_MINUTO) {
                val s = servizio.chiama("walletState")
                val risposto = when {
                    s == null || s.opt("configured") == false -> false
                    s.optBoolean("disabled") -> { sospeso(); true }
                    // Per il server il posto c'è: la chiave nuova si è persa per strada, e qui resta quella di prima, spenta.
                    s.optString("posto") == "si" && !s.optBoolean("chiaveDaRitirare") -> rifaiLaChiave() != EsitoInvito.SENZA_RETE
                    else -> { impostazioni.azzera(CHIAVE_DEL_POSTO); riscatta() != EsitoInvito.SENZA_RETE }
                }
                // Un guasto non si ricorda: chi riprova appena il server torna deve riuscirci.
                if (risposto) rifiutoGuardato = ora
                riguarda()
            }
            chiave().let { it != null && it != chiave }
        }
    } ?: false

    override suspend fun finita(): Boolean {
        // Il rifiuto non dice se è finita o se quella domanda era troppo per ciò che resta: lo dice il conto.
        if (leggiLaSettimana() && _ricordo.value.run { usato != null && usato * 100 < soglia }) return false.also { riguarda() }
        cambia { it.copy(finito = attrezzi.adesso()) }
        consumato()
        return true
    }

    override fun consumato() {
        daRileggere = true
        sveglia.trySend(Unit)
    }

    override fun haServito(chi: String?, modello: String): Boolean {
        val perche = violazione(chi, regia.value.esclusi) ?: return true
        segnalazioni.aggiungi(modello, chi.orEmpty(), perche)
        sveglia.trySend(Unit)
        return false
    }

    override suspend fun chiedi(funzione: String, dati: JSONObject): JSONObject? = servizio.chiama(funzione, dati)

    // ---- Gli inviti

    /**
     * [nellaRiga]: chi l'ha chiesto in un altro posto la risposta la legge lì. [alPostoDellaChiave]: l'ha scelto chi ne ha una
     * sua, che si mette da parte solo quando l'invito è valso.
     */
    suspend fun entra(inviti: List<String>, nellaRiga: Boolean, alPostoDellaChiave: Boolean = false): EsitoInvito {
        conChiaveTua = chiaveTua.first()
        riguarda()
        val conLaSua = conChiaveTua == true
        val lavoro = when {
            conLaSua && !alPostoDellaChiave -> CompletableDeferred(EsitoInvito.C_E_UNA_CHIAVE)
            !conLaSua && _ricordo.value.fase == Fase.DENTRO && chiave() != null -> CompletableDeferred(EsitoInvito.GIA_DENTRO)
            else -> {
                // Quelli di prima restano: possono aspettare ancora la rete.
                cambia { it.copy(inviti = (inviti + it.inviti).distinct()) }
                servizi.ambito.async { unoAllaVolta.withLock { usa(inviti, conLaSua) } }
            }
        }
        val esito = withTimeoutOrNull(attrezzi.pazienza) { lavoro.await() }
        val detto = esito ?: if (conLaSua) EsitoInvito.RESTA_LA_CHIAVE else EsitoInvito.SENZA_RETE
        notizia.value = Notizia(detto, inviti).takeIf { nellaRiga || detto == EsitoInvito.SENZA_RETE }
        // La rete era solo lenta: ciò che si è appena letto non è più vero.
        if (esito == null) servizi.ambito.launch { runCatching { lavoro.await() }.onSuccess { if (it != detto) notizia.value = Notizia(it, inviti) } }
        return detto
    }

    private suspend fun usa(inviti: List<String>, conLaSua: Boolean): EsitoInvito {
        val esito = if (inviti.any { it in _ricordo.value.inviti }) riscatta(conLaSua) else ultima?.takeIf { u -> inviti.any { it in u.inviti } }?.esito ?: comeStai()
        if (conLaSua) {
            if (esito == EsitoInvito.DENTRO || esito == EsitoInvito.GIA_DENTRO) {
                servizi.aree.domande?.senzaChiave()
                conChiaveTua = false
            } else {
                // Finché risponde la sua chiave nessuno riprova da solo.
                cambia { it.copy(inviti = it.inviti - inviti.toSet(), falliti = 0, ritenta = 0) }
            }
        }
        riguarda()
        return if (conLaSua && (esito == EsitoInvito.SENZA_RETE || esito == EsitoInvito.IN_LISTA)) EsitoInvito.RESTA_LA_CHIAVE else esito
    }

    /** Un link rovinato lungo la strada. */
    fun nonLoConosco() { notizia.value = Notizia(EsitoInvito.NON_LO_CONOSCO, emptyList()) }

    fun adesso() = attrezzi.adesso()

    /** Se l'utente ha chiesto di guardare adesso, e non si è ancora finito. */
    val guarda = MutableStateFlow(false)

    /** Chiesto a mano: il conto della settimana, o a che punto è la lista. */
    suspend fun aggiorna() {
        guarda.value = true
        try {
            aspettando { passo(forza = true) }
        } finally {
            guarda.value = false
        }
    }

    private fun comeStai() = when (_ricordo.value.fase) {
        Fase.DENTRO -> EsitoInvito.DENTRO
        Fase.IN_LISTA -> EsitoInvito.IN_LISTA
        Fase.SOSPESO -> EsitoInvito.SOSPESO
        Fase.NUOVO -> EsitoInvito.SENZA_RETE
    }

    // ---- I passi

    /** Chi arriva mentre se ne fa uno aspetta quello, e non ne fa un altro uguale. */
    private suspend fun passo(forza: Boolean) {
        val prima = passi
        unoAllaVolta.withLock {
            if (passi != prima) return
            try {
                // Chiesto qui e non ricordato: chi tiene il ricordo può non essere ancora partito, e il posto andrebbe a chi ha una chiave.
                conChiaveTua = chiaveTua.first()
                if (conChiaveTua != true && faiUnPasso(forza)) passi++
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w("Filo", "Il posto non si è potuto guardare: ${e.javaClass.simpleName}")
                // Senza, riproverebbe ogni secondo: e con un deposito delle chiavi rotto sarebbe ogni volta un telefono nuovo.
                fallito()
            } finally {
                riguarda()
            }
        }
    }

    /** → falso se era troppo presto per chiedere. */
    private suspend fun faiUnPasso(forza: Boolean): Boolean {
        val r = _ricordo.value
        val ora = attrezzi.adesso()
        val tocca = forza || ora >= r.ritenta
        if (ora - regiaLetta > MEZZ_ORA) servizi.ambito.launch { leggiLaRegia() }
        when {
            r.inviti.isNotEmpty() -> if (tocca) riscatta().let { if (it != EsitoInvito.SENZA_RETE) notizia.value = Notizia(it, r.inviti) }
            r.fase == Fase.NUOVO || r.fase == Fase.DENTRO && chiave() == null -> if (tocca) riscatta()
            r.fase == Fase.IN_LISTA -> if (tocca) chiediComeVa()
            else -> if (ora - r.guardato > UN_ORA || r.falliti > 0 && tocca || forza && r.fase == Fase.SOSPESO) chiediComeVa()
        }
        if (_ricordo.value.fase == Fase.DENTRO) {
            // La lettura non deve tenere fermo chi aspetta solo di sapere che può chiedere.
            riguarda()
            if (daRileggere || forza || ora - _ricordo.value.letto > CINQUE_MINUTI) leggiLaSettimana()
        }
        segnalazioni.manda()
        return tocca
    }

    /** Chiede il posto, con gli inviti che ci sono. → com'è andata con quelli. */
    private suspend fun riscatta(conLaSua: Boolean = false): EsitoInvito {
        val inviti = _ricordo.value.inviti
        return chiedi(inviti, conLaSua).also { if (inviti.isNotEmpty()) ultima = Notizia(it, inviti) }
    }

    private suspend fun chiedi(inviti: List<String>, conLaSua: Boolean = false): EsitoInvito {
        // Uno arrivato mentre il server rispondeva non è fra questi, e aspetta il suo turno.
        fun provati() = cambia { it.copy(inviti = it.inviti - inviti.toSet()) }
        var usato = false
        for (invito in inviti.ifEmpty { listOf(null) }) {
            val r = servizio.chiama("walletRedeem", JSONObject().put("tipo", "telefono").apply { invito?.let { put("code", it) } })
            when (r?.optString("status")) {
                "ok" -> {
                    val nuova = r.optString("key").ifEmpty { null } ?: return fallito()
                    dentro(nuova, conInvito = invito != null)
                    return EsitoInvito.DENTRO
                }
                "already_in" -> {
                    if (!conLaSua || chiave() == null) return rifaiLaChiave()
                    passaA(Fase.DENTRO) { it.copy(inviti = emptyList()) }
                    return EsitoInvito.GIA_DENTRO
                }
                "attesa" -> {
                    inLista(r)
                    provati()
                    return if (_ricordo.value.inviti.isEmpty() && invito == null) cercaUnInvito() else EsitoInvito.IN_LISTA
                }
                "disabled" -> { sospeso(); return EsitoInvito.SOSPESO }
                "invalid_code" -> Unit
                "code_used", "bad_code", "own_code", "invites_exhausted" -> usato = true
                else -> return fallito()
            }
        }
        // Nessuno andava bene: si torna a chiedere senza, o si resta in lista allo stesso posto.
        provati()
        if (inviti.isNotEmpty() && _ricordo.value.fase == Fase.NUOVO && !conLaSua) chiedi(emptyList())
        return if (usato) EsitoInvito.NON_VALE_PIU else EsitoInvito.NON_LO_CONOSCO
    }

    /** Il link toccato prima di installare Filo: il server se lo ricorda per un giorno, e fa saltare la fila lo stesso. */
    private suspend fun cercaUnInvito(): EsitoInvito {
        val r = _ricordo.value
        val ora = attrezzi.adesso()
        val dal = r.cercaInvitoDal.takeIf { it > 0 } ?: ora
        if (r.invitoCercato || ora - dal > UN_GIORNO) return EsitoInvito.IN_LISTA
        cambia { it.copy(cercaInvitoDal = dal) }
        val codice = servizio.chiama("walletPendingInvite")?.takeIf { it.optString("status") == "ok" }?.optString("code")?.ifEmpty { null } ?: return EsitoInvito.IN_LISTA
        cambia { it.copy(invitoCercato = true, inviti = (it.inviti + codice).distinct()) }
        return riscatta()
    }

    /** Chi aspetta, o è dentro da un po': com'è adesso. */
    private suspend fun chiediComeVa() {
        val s = servizio.chiama("walletState")
        if (s == null || s.opt("configured") == false) { fallito(); return }
        cambia {
            val freno = s.optJSONObject("frenoComune")?.takeIf { f -> f.optBoolean("acceso") }
            it.copy(soglia = s.optInt("sogliaLeggera", 90).takeIf { v -> v in 1..100 } ?: 90, freno = freno?.let { f -> istante(f.opt("fino")) } ?: 0)
        }
        when {
            s.optBoolean("disabled") -> sospeso()
            s.optString("posto") == "si" -> when {
                s.optBoolean("chiaveDaRitirare") -> riscatta()
                chiave() == null -> rifaiLaChiave()
                else -> passaA(Fase.DENTRO) { it }
            }
            s.optString("posto") == "attesa" -> {
                val riapre = istante(s.opt("riapreIl"))
                if (s.optString("motivo") == "rete" && (riapre == null || riapre <= attrezzi.adesso())) riscatta() else { inLista(s); cercaUnInvito() }
            }
            // Fermo da troppo, il posto è andato a chi aspettava: se ne chiede un altro.
            else -> { impostazioni.azzera(CHIAVE_DEL_POSTO); riscatta() }
        }
    }

    /** Il server ha già un posto per questo telefono, che non ha più la chiave. */
    private suspend fun rifaiLaChiave(): EsitoInvito {
        val ora = attrezzi.adesso()
        val prossima = _ricordo.value.rifatta + UN_GIORNO
        if (ora < prossima) return fallito(prossima)
        val r = servizio.chiama("walletReissue") ?: return fallito()
        val nuova = r.optString("key").ifEmpty { null }
        return when {
            r.optString("status") == "ok" && nuova != null -> { cambia { it.copy(rifatta = ora) }; dentro(nuova, conInvito = false); EsitoInvito.DENTRO }
            r.optString("status") == "disabled" -> { sospeso(); EsitoInvito.SOSPESO }
            // Passa da solo in dieci minuti e nessuna chiave è stata data (#1503): il giorno non è consumato.
            r.optString("status") in setOf("busy", "too_soon", "conflict") -> fallito(ora + UN_QUARTO)
            else -> { cambia { it.copy(rifatta = ora) }; fallito(ora + UN_GIORNO) }
        }
    }

    /** → falso se non ci si è riusciti. */
    private suspend fun leggiLaSettimana(): Boolean {
        val risposta = servizio.settimana(chiave() ?: return false) ?: return false
        daRileggere = false
        cambia { it.copy(usato = usatoDa(risposta), letto = attrezzi.adesso()) }
        return true
    }

    private suspend fun leggiLaRegia() {
        val letta = servizio.documento("config/models")?.let(::regiaDa) ?: return
        regiaLetta = attrezzi.adesso()
        if (letta == regia.value) return
        _regia.value = letta
        impostazioni.scrivi(REGIA, letta.inTesto())
    }

    // ---- Dove si arriva

    private suspend fun dentro(nuova: String, conInvito: Boolean) {
        val aspettava = _ricordo.value.fase == Fase.IN_LISTA
        impostazioni.scrivi(CHIAVE_DEL_POSTO, attrezzi.cifra.chiudi(nuova))
        passaA(Fase.DENTRO) { it.copy(inviti = emptyList(), usato = null, letto = 0, finito = 0, arrivato = aspettava && !conInvito) }
        riguarda()
        consumato()
        if (aspettava && !attrezzi.davanti.value) attrezzi.avvisa(fermate.first().firstOrNull())
    }

    private fun inLista(r: JSONObject) {
        impostazioni.azzera(CHIAVE_DEL_POSTO)
        val ora = attrezzi.adesso()
        val perLaRete = r.optString("motivo") == "rete"
        val riapre = istante(r.opt("riapreIl"))
        val ritenta = if (perLaRete && riapre != null && riapre > ora) maxOf(UN_MINUTO, riapre - ora + UN_MINUTO / 2) else UN_QUARTO
        passaA(Fase.IN_LISTA) { it.copy(posizione = r.optInt("posizione", 0).takeIf { p -> p > 0 }, perLaRete = perLaRete, riapre = riapre, ritenta = ora + ritenta) }
    }

    private fun sospeso() = passaA(Fase.SOSPESO) { it.copy(inviti = emptyList()) }

    private fun passaA(fase: Fase, anche: (Ricordo) -> Ricordo) = cambia {
        val ora = attrezzi.adesso()
        anche(it.copy(fase = fase, dal = if (it.fase == fase) it.dal else ora, guardato = ora, falliti = 0, ritenta = 0))
    }

    private fun fallito(ritenta: Long? = null): EsitoInvito {
        cambia { it.copy(falliti = it.falliti + 1, ritenta = ritenta ?: (attrezzi.adesso() + RITENTA[minOf(it.falliti, RITENTA.lastIndex)] * UN_MINUTO)) }
        return EsitoInvito.SENZA_RETE
    }

    @Synchronized
    private fun cambia(come: (Ricordo) -> Ricordo) {
        val prima = _ricordo.value
        val dopo = come(prima)
        if (dopo == prima) return
        _ricordo.value = dopo
        impostazioni.scrivi(RICORDO, dopo.inTesto())
    }

    fun arrivoLetto() = cambia { it.copy(arrivato = false) }

    /** Lo stato dipende anche dall'ora: lunedì riparte senza che succeda niente. */
    private fun riguarda() {
        _stato.value = if (conChiaveTua == true) StatoDelPosto.NonServe else _ricordo.value.stato(chiave() != null, attrezzi.adesso())
    }

    private fun finoAlProssimo(): Long {
        val r = _ricordo.value
        val ora = attrezzi.adesso()
        if (conChiaveTua == true) return UN_ORA
        val dopo = when {
            r.falliti > 0 || r.fase == Fase.IN_LISTA || r.fase == Fase.NUOVO -> r.ritenta - ora
            attrezzi.davanti.value && stato.value !is StatoDelPosto.Sospeso -> CINQUE_MINUTI
            else -> UN_ORA
        }
        return minOf(dopo, fineDellaSettimana(ora) - ora + 1_000).coerceIn(1_000, UN_ORA)
    }

    private companion object {
        const val UN_MINUTO = 60_000L
        const val CINQUE_MINUTI = 5 * UN_MINUTO
        const val UN_QUARTO = 15 * UN_MINUTO
        const val MEZZ_ORA = 30 * UN_MINUTO
        const val UN_ORA = 60 * UN_MINUTO
        const val UN_GIORNO = 24 * UN_ORA

        /** In minuti, come sul PC. */
        val RITENTA = listOf(1, 5, 15)

        /** Il server lo scrive come data intera o in millisecondi. */
        fun istante(valore: Any?): Long? = when (valore) {
            is Number -> valore.toLong().takeIf { it > 0 }
            is String -> runCatching { java.time.OffsetDateTime.parse(valore).toInstant().toEpochMilli() }.getOrNull()
            else -> null
        }
    }
}
