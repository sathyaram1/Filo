package red.filo.app.aree.voce

import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import red.filo.app.comune.Bozza
import red.filo.app.comune.FrasiAMeta
import red.filo.app.comune.Navigazione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.SottoIlMessaggio

/**
 * Le frasi dette che non si sono potute trascrivere: l'audio resta sul telefono, con una riga nel filo, finché non diventa
 * testo o non lo si toglie.
 */
internal class Ritardi(private val qui: AllaBarra) {
    private val servizi = qui.servizi
    private val attrezzi = qui.attrezzi
    private val cassetto = qui.cassetto
    private val presi = ConcurrentHashMap.newKeySet<String>()
    private val inCorso = MutableStateFlow(emptySet<String>())

    val sotto: Flow<Map<Long, SottoIlMessaggio>> = combine(cassetto.dette, inCorso) { dette, vive ->
        dette.filter { it.evento != null && it.causa != null }.associate { d ->
            d.evento!! to SottoIlMessaggio(
                if (d.id in vive) "trascrivo…" else d.causa!!.nelFilo,
                spiegazione = "L'audio sta solo su questo telefono, e si cancella appena diventa testo.",
                alTocco = { servizi.ambito.launch { riprova(d.id, col = true) } },
            )
        }
    }

    fun avvia() {
        // Lette prima di lanciare: una frase detta intanto non è rimasta indietro.
        val vecchie = cassetto.dette.value
        cassetto.buttaGliOrfani()
        servizi.ambito.launch {
            vecchie.forEach { riprendi(it) }
            if (!lavora()) attrezzi.sveglia()
            attrezzi.tornaLaRete.collect { lavora() }
        }
        // Chi ha appena messo una chiave buona, o l'ha cambiata, non deve ripetere la frase.
        servizi.ambito.launch { servizi.impostazioni.flusso(CHIAVE).drop(1).collect { if (it.isNotEmpty()) riprovaTutte(setOf(Causa.CHIAVE, Causa.CREDITI)) } }
        servizi.ambito.launch {
            var aperto = false
            servizi.navigazione.pila.collect { pila ->
                val adesso = pila.any { it.schermata == Navigazione.FILO }
                // Finché il filo è aperto una riga tolta si rimette: l'audio se ne va dopo.
                if (aperto && !adesso) {
                    cassetto.dette.value.filter { it.evento != null && !nelFilo(it) }.forEach { cassetto.togli(it.id) }
                    lavora()
                }
                aperto = adesso
            }
        }
    }

    /** Android ha chiuso l'app a metà: ciò che è già testo si ritrova fra le frasi scritte, il resto si trascrive ma non parte. */
    private suspend fun riprendi(d: Detta) {
        when {
            d.testo != null -> {
                FrasiAMeta(servizi.contesto).lascia(Bozza.Contenuto(d.testo, d.allegati, aVoce = true), lettere = false)
                d.evento?.let { servizi.filo.togli(it) }
                cassetto.togli(d.id)
            }
            d.evento == null -> {
                val campioni = cassetto.audio(d.id)?.size ?: return cassetto.togli(d.id)
                cassetto.cambia(d.id) { it.copy(campioni = campioni) }
                parcheggia(d.id, Causa.RETE, parte = false)
            }
            !nelFilo(d) -> cassetto.togli(d.id)
        }
    }

    private suspend fun nelFilo(d: Detta) = d.evento?.let { servizi.filo.leggi(it) } != null

    /** [attorno]: ciò che va con la frase, quando sarà testo. */
    suspend fun parcheggia(id: String, causa: Causa, parte: Boolean, prima: String = "", dopo: String = "", attorno: Bozza.Contenuto = Bozza.Contenuto()) {
        val d = cassetto[id] ?: return
        val evento = servizi.filo.aggiungi(CosaNelFilo.Nota("Frase a voce di ${d.durata()}"), d.quando).id
        cassetto.cambia(id) { it.copy(evento = evento, causa = causa, parte = parte, prima = prima, dopo = dopo, allegati = attorno.allegati) }
        if (causa in DA_SOLE) attrezzi.sveglia()
    }

    /** → vero se non resta niente da ritentare da sé. */
    suspend fun lavora(): Boolean {
        riprovaTutte(DA_SOLE)
        return cassetto.dette.value.none { it.causa in DA_SOLE && nelFilo(it) }
    }

    private suspend fun riprovaTutte(cause: Set<Causa>) = cassetto.dette.value.filter { it.evento != null && it.causa in cause }.forEach { riprova(it.id) }

    /** [col]: l'ha chiesto un tocco, e un altro no va detto. */
    suspend fun riprova(id: String, col: Boolean = false) {
        if (!presi.add(id)) return
        inCorso.update { it + id }
        try {
            val d = cassetto[id]?.takeIf { nelFilo(it) } ?: return
            val audio = cassetto.audio(id) ?: return perso(d, "Una frase a voce non si legge più")
            when (val esito = qui.trascrivi(audio, Silenzio().apply { senti(audio) }.finoAllaVoce)) {
                is Trascritto.No -> {
                    cassetto.cambia(id) { it.copy(causa = esito.causa) }
                    if (col) qui.avvisa(esito.causa, id)
                }
                is Trascritto.Testo -> {
                    val detto = pulisci(esito.testo)
                    if (detto.isEmpty()) return perso(d, "In una frase a voce di ${d.durata()} non ho sentito parole")
                    // Tolta mentre si trascriveva: non parte, e se la rimette l'audio c'è ancora.
                    if (nelFilo(d)) manda(d, componi(d.prima, detto, d.dopo))
                }
            }
        } finally {
            inCorso.update { it - id }
            presi -= id
        }
    }

    private suspend fun perso(d: Detta, testo: String) {
        servizi.filo.aggiorna(d.evento!!, CosaNelFilo.Nota(testo))
        cassetto.togli(d.id)
    }

    private suspend fun manda(d: Detta, testo: String) {
        cassetto.cambia(d.id) { it.copy(testo = testo) }
        cassetto.buttaLAudio(d.id)
        val contenuto = Bozza.Contenuto(testo, d.allegati, aVoce = true)
        val domande = servizi.aree.domande.takeIf { d.parte }
        servizi.filo.togli(d.evento!!)
        // L'ora è quella in cui è stata detta: un timer di due ore fa non deve partire adesso.
        if (domande != null) domande.manda(contenuto, d.quando)?.let(cassetto::dettaAVoce)
        else FrasiAMeta(servizi.contesto).lascia(contenuto, lettere = false)
        cassetto.togli(d.id)
    }

    private companion object {
        /** Passano da sole: si ritentano quando torna la rete. Per le altre serve l'utente. */
        val DA_SOLE = setOf(Causa.RETE, Causa.NON_RISPONDE, Causa.NON_SO_CHI)
    }
}

/** Sotto la riga del filo: il tocco ci riprova sempre. */
private val Causa.nelFilo get() = when (this) {
    Causa.RETE -> "trascrivo appena c'è rete"
    Causa.NON_RISPONDE -> "non riesco a trascrivere · Riprova"
    Causa.CHIAVE -> "la chiave della voce non va · Riprova"
    Causa.CREDITI -> "finiti i crediti della voce · Riprova"
    Causa.ESCLUSO -> "lo trascriverebbe un servizio che Filo esclude · Riprova"
    Causa.NON_SO_CHI -> "non so chi lo trascriverebbe · Riprova"
}
