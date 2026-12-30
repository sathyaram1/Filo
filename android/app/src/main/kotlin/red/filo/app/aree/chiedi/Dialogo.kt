package red.filo.app.aree.chiedi

import java.net.URI
import kotlin.math.max
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import red.filo.app.comune.PRIMA_DEL_TOCCO
import red.filo.app.comune.Regola
import red.filo.app.comune.archivio.RigaFrase
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.nomeBreve
import red.filo.app.comune.contratti.puoSuperareIlTetto
import red.filo.app.comune.contratti.senzaChiavi
import red.filo.app.comune.contratti.tokenDi
import red.filo.app.comune.fai
import red.filo.app.comune.inBusta
import red.filo.app.comune.nelFilo
import red.filo.app.comune.puliti
import red.filo.app.comune.regola
import red.filo.app.comune.senzaModello

/** La domanda o la risposta è stata tolta dal filo: non si manda più niente. */
internal class Tolta : Exception()

/** Una risposta interrotta può finire a metà di una parola: chi continua la riscrive intera. */
internal fun senzaMezzaParola(testo: String) = testo.dropLastWhile { !it.isWhitespace() }.trimEnd()

/**
 * Una domanda, dalla prima chiamata all'ultima parola. Ogni passo resta scritto in [RigaFrase] prima di cominciare: chi
 * riprende dopo una chiusura non rifà un'azione e non riscrive ciò che si legge già. Gira su un filo d'esecuzione solo.
 */
internal class Dialogo(private val qui: DomandeAFilo, aperta: Aperta, detto: String, private val dici: (String?) -> Unit) {
    private val servizi = qui.servizi
    private val attrezzi = qui.attrezzi
    private val filo = servizi.filo
    private var riga = aperta.riga
    private val domanda = aperta.domanda
    private var dati = aperta.dati
    private var testo = detto
    private val prima = dati.fatti
    private var daCucire = testo.isNotBlank()
    private val scrittura = Mutex()
    private val apertura = Mutex()
    private val scritto = MutableStateFlow(testo)
    private val azioni = servizi.aree.azioni + CercaSulWeb(qui, dati.modello, ::daUnaRicerca)
    private var davanti: HaDavanti? = null

    /** Una ricerca si è fermata per un motivo che ferma anche la risposta. */
    private var guastoCercando: Causa? = null

    /** Chi ha lavorato alla risposta senza doverlo fare: si dice una volta, sotto di lei. */
    private var fuori: String? = null

    private fun daUnaRicerca(arrivo: Arrivo) = when (arrivo) {
        is Arrivo.Fonte -> if (arrivo.indirizzo !in dati.fonti) dati = dati.copy(fonti = dati.fonti + arrivo.indirizzo) else Unit
        is Arrivo.Guasto -> guastoCercando = arrivo.causa
        is Arrivo.Fuori -> fuori = arrivo.chi
        else -> Unit
    }

    private suspend fun salva(come: Dati) {
        dati = come
        scrittura.withLock {
            riga = riga.copy(perche = dati.fermo.errore, dati = dati.inTesto())
            if (servizi.archivio.frasi().aggiorna(riga) == 0) throw Tolta()
        }
    }

    // ---- La conversazione

    suspend fun vai() = coroutineScope {
        val guardia = launch { filo.flusso(1).collect { if (tolta()) throw Tolta() } }
        // Finché il modello pensa si vede che c'è; ma senza rete l'errore arriva prima, e niente lampeggia.
        val segno = launch { delay(ATTESA_DEL_SEGNO); mostra() }
        val scrittore = launch { scritto.collect { t -> withContext(NonCancellable) { dati.risposta?.let { filo.aggiorna(it, risposta(t, finita = false)) } } } }
        salva(dati.copy(fermo = Fermo.RETE, nota = null))
        val esito = parla()
        segno.cancelAndJoin()
        scrittore.cancelAndJoin()
        guardia.cancelAndJoin()
        withContext(NonCancellable) {
            esito?.let { ferma(it) } ?: concludi()
            fuori?.let { filo.aggiungi(CosaNelFilo.Nota("A questa risposta ha lavorato $it, che Filo non usa. L'ho segnalato a chi lo gestisce"), domanda.quando) }
        }
    }

    private suspend fun tolta() = filo.leggi(domanda.id) == null || dati.risposta?.let { filo.leggi(it) == null } == true

    private suspend fun mostra() = apertura.withLock {
        if (dati.risposta == null) withContext(NonCancellable) {
            val nuova = filo.aggiungi(risposta(testo, finita = false), domanda.quando).id
            salva(dati.copy(risposta = nuova))
        }
    }

    /** Un testo di altri è entrato con questa domanda. */
    private val diAltriQui get() = dati.haLetto || (domanda.cosa as CosaNelFilo.Domanda).allegati.isNotEmpty()

    /** Va su tutto ciò che questa domanda scrive nel filo: può riportare quel testo, e restare quando lui non c'è più. */
    private val segnata get() = diAltriQui || dati.diAltri

    private fun risposta(testo: String, finita: Boolean) = CosaNelFilo.Risposta(testo, finita, domanda = domanda.id, haLetto = segnata, fonti = dati.fonti.map(::nelLink))

    private suspend fun prepara(soloAccettati: Boolean = false): Contesto.Pronto = qui.contesto.prepara(domanda, dati, testo, soloAccettati).also {
        // Prima che parta: una ripresa può non averlo più davanti, ma ciò che ha già scritto sì.
        if (it.diAltri && !dati.diAltri) salva(dati.copy(diAltri = true))
        davanti = it.davanti
    }

    private class Stop(val fermo: Fermo, val nota: String? = null)

    /** → perché si ferma, o niente se ha finito. */
    private suspend fun parla(): Stop? {
        if (capita()) return if (dati.conferme.isNotEmpty()) Stop(Fermo.CONFERMA) else null
        try {
            qui.contesto.controlla(domanda.cosa as CosaNelFilo.Domanda)
        } catch (e: NonSiManda) {
            return Stop(Fermo.LUNGA, e.frase)
        }
        for (accordata in dati.accordate) {
            esegui(azione(CERCA_SUL_WEB)!!, JSONObject(accordata), poiRisponde = true)
            guastoCercando?.let { return stop(it) }
            salva(dati.copy(accordate = dati.accordate - accordata))
        }
        var pronto = prepara()
        var occupato = 0
        var caduta = 0
        var soloAccettati = false
        repeat(GIRI) {
            val arrivata = chiama(pronto)
            val guasto = arrivata.guasto
            val fine = arrivata.fine
            val causa = guasto?.causa ?: if (fine?.perche in FERMATO_DAL_SERVIZIO) Causa.OCCUPATO else null
            if (causa != null) {
                // Ciò che è arrivato resta, ma l'ultima parola può essere a metà.
                if (testo != arrivata.prima) accorcia()
                var daCapo = testo != arrivata.prima
                when {
                    causa == Causa.OCCUPATO && occupato < TENTATIVI && (guasto?.fra ?: 0) <= PAZIENZA -> {
                        dici("Filo è molto richiesto in questo momento, riprovo da solo")
                        attrezzi.dormi(max(guasto?.fra ?: 0, 2_000L shl occupato++))
                    }
                    // La rete c'era: può essere stata un'antenna persa, e vale la pena riprovare subito.
                    causa == Causa.RETE && arrivata.cominciata && caduta++ < 1 -> attrezzi.dormi(1_000)
                    causa in RIFIUTATA && !arrivata.cominciata && pronto.sospetti -> { soloAccettati = true; daCapo = true }
                    // Una risposta ferma a metà non deve sembrare intera.
                    guasto?.nota != null -> return Stop(Fermo.LUNGA, if (testo.isBlank()) guasto.nota else "La risposta è incompleta. ${guasto.nota}")
                    else -> return stop(causa)
                }
                dici(null)
                if (daCapo) pronto = prepara(soloAccettati)
                return@repeat
            }
            occupato = 0
            when (fine!!.perche) {
                "refusal" -> {
                    scrivi(arrivata.prima)
                    return Stop(Fermo.RIFIUTO)
                }
                "max_tokens", "model_context_window_exceeded" -> {
                    accorcia()
                    return Stop(Fermo.TRONCA)
                }
                "tool_use" -> {
                    val esiti = agisci(fine)
                    if (dati.conferme.isNotEmpty()) return Stop(Fermo.CONFERMA)
                    if (!dati.daDire) return null
                    salva(dati.copy(aCapo = testo.isNotBlank(), daDire = false))
                    guastoCercando?.let { return stop(it) }
                    pronto.messaggi += messaggio("assistant", fine.contenuto.oggetti())
                    pronto.messaggi += messaggio("user", esiti)
                    pronto.ingresso = fine.uso.ingresso + fine.uso.uscita + esiti.sumOf { tokenDi(it.toString()).alMassimo }
                }
                else -> return if (testo.isBlank() && dati.fatti.isEmpty()) Stop(Fermo.ALTRO) else null
            }
        }
        return Stop(Fermo.TRONCA)
    }

    private suspend fun stop(causa: Causa): Stop = when (causa) {
        Causa.RETE -> Stop(Fermo.RETE)
        Causa.CREDITI -> Stop(Fermo.CREDITI)
        Causa.TETTO -> qui.cassa.speso().first().let { Stop(Fermo.TETTO, if (it.finito) null else puoSuperareIlTetto(qui.cassa.mese().nome, dollari(it.tetto))) }
        Causa.OCCUPATO -> Stop(Fermo.OCCUPATO)
        Causa.MODELLO -> Stop(Fermo.MODELLO)
        Causa.LUNGA -> Stop(Fermo.LUNGA)
        Causa.COLLEGAMENTO -> Stop(Fermo.COLLEGAMENTO)
        Causa.LISTA -> Stop(Fermo.LISTA)
        Causa.LIMITE -> Stop(Fermo.LIMITE)
        Causa.SOSPESO -> Stop(Fermo.SOSPESO)
        // Riprovare darebbe lo stesso rifiuto: chi ha chiesto deve sapere cosa togliere.
        Causa.ALTRO -> if (allegatiInDubbio) Stop(Fermo.LUNGA, "Non ci sono riuscito, forse per ${diChi()}") else Stop(Fermo.ALTRO)
        Causa.CHIAVE -> {
            if (qui.chiave.leggi() != null) servizi.impostazioni.scrivi(CHIAVE_RIFIUTATA, true)
            Stop(Fermo.CHIAVE)
        }
    }

    /** Il servizio non ha ancora letto niente: può rifiutarli, e con loro ogni domanda che li porta con sé. */
    private val allegatiInDubbio get() = !dati.accettata && (domanda.cosa as CosaNelFilo.Domanda).allegati.isNotEmpty()

    private fun diChi(): String {
        val nome = (domanda.cosa as CosaNelFilo.Domanda).allegati.singleOrNull()?.nomeBreve?.lineSequence()?.first() ?: return "un allegato"
        return "«${senzaChiavi(nome).let { if (it.length > 40) it.take(40).trimEnd() + "…" else it }}»"
    }

    /** Ciò che è arrivato con una chiamata. [prima]: com'era il testo. */
    private class Arrivata(val prima: String, var fine: Arrivo.Fine? = null, var guasto: Arrivo.Guasto? = null, var cominciata: Boolean = false)

    private suspend fun chiama(pronto: Contesto.Pronto): Arrivata {
        val arrivata = Arrivata(testo)
        var partita = System.nanoTime()
        var daMisurare = testo.isEmpty() && dati.fatti.isEmpty()
        var strada: Strada? = null
        qui.chiamata.manda(dati.modello, "chiedi", pronto.ingresso) { s ->
            strada = s
            // Da qui: aspettare il posto non dice quanto è veloce il modello.
            partita = System.nanoTime()
            corpo(s, ISTRUZIONI, qui.perIlModello(azioni), pronto.messaggi)
        }.collect { arrivo ->
            if (arrivo !is Arrivo.Guasto && !arrivata.cominciata) {
                arrivata.cominciata = true
                if (!dati.accettata) salva(dati.copy(accettata = true))
                if (strada?.delPosto != true && servizi.impostazioni.leggi(CHIAVE_RIFIUTATA)) servizi.impostazioni.scrivi(CHIAVE_RIFIUTATA, false)
                mostra()
            }
            when (arrivo) {
                is Arrivo.Testo -> {
                    if (daMisurare) strada?.let { qui.tempi.misurato(it.nome, (System.nanoTime() - partita) / 1_000_000) }
                    daMisurare = false
                    dici(null)
                    aggiungi(arrivo.testo)
                }
                is Arrivo.Fine -> arrivata.fine = arrivo
                is Arrivo.Guasto -> arrivata.guasto = arrivo
                is Arrivo.Fuori -> fuori = arrivo.chi
                // Cercando si arriva solo dentro [CercaSulWeb].
                is Arrivo.Letta, is Arrivo.Cerca, is Arrivo.Fonte -> Unit
            }
        }
        dici(null)
        return arrivata
    }

    private fun scrivi(nuovo: String) {
        testo = nuovo
        scritto.value = nuovo
    }

    private fun aggiungi(pezzo: String) {
        val unito = when {
            testo.isBlank() -> pezzo.trimStart()
            dati.aCapo -> pezzo.trimStart().let { if (it.isEmpty()) testo else testo.trimEnd() + "\n\n" + it }
            // La prima parola dopo un'interruzione: lo spazio che la stacca è andato perso con quella di prima.
            daCucire -> pezzo.trimStart(' ').let { if (it.isEmpty()) testo else testo + (if (it.first() in ATTACCATI) "" else " ") + it }
            else -> testo + pezzo
        }
        if (unito == testo) return
        scrivi(unito)
        daCucire = false
        if (dati.aCapo) dati = dati.copy(aCapo = false)
    }

    private fun accorcia() {
        scrivi(senzaMezzaParola(testo))
        daCucire = testo.isNotBlank()
    }

    // ---- Le azioni

    /** Fa ciò che può partire, mette da parte ciò che vuole un sì, e dà gli esiti per il modello. */
    private suspend fun agisci(fine: Arrivo.Fine): List<JSONObject> {
        val chieste = fine.contenuto.oggetti().filter { it.optString("type") == "tool_use" }
        // Le ha scelte tutte insieme: ciò che trova una ricerca non era ancora davanti quando ha scelto quella dopo.
        val diAltriQui = diAltriQui
        return chieste.map { blocco ->
            val argomenti = JSONObject((blocco.optJSONObject("input") ?: JSONObject()).toString())
            val resta = argomenti.optString(RESTA).trim()
            argomenti.remove(RESTA)
            val nome = blocco.getString("name")
            val esito = scegli(nome, argomenti, resta, diAltriQui)
            if (esito != null && (!esito.riuscita || resta.isNotEmpty() || azione(nome)?.costo == Costo.IN_CHAT)) dati = dati.copy(daDire = true)
            esito(blocco.getString("id"), inBusta(esito?.perIlModello ?: "Aspetta il sì dell'utente.", qui.contesto.codice("esito")), esito?.riuscita ?: true)
        }.also { salva(dati) }
    }

    private fun azione(nome: String) = azioni.find { it.nome == nome }

    /** Una ricerca chiede solo se la frase porta fuori qualcosa: con un sì a ognuna, dopo la prima, si direbbe di sì senza leggere. */
    private fun regolaDi(azione: Azione, argomenti: JSONObject, diAltriQui: Boolean): Regola {
        if (azione.nome != CERCA_SUL_WEB) return regola(azione, diAltriQui, dati.diAltri)
        val esiti = dati.fatti.filter { it.nome != CERCA_SUL_WEB }.mapNotNull { it.esito }
        val chiede = segnata && davanti?.portaFuori(argomenti.optString("frase"), esiti) != false
        return if (chiede) Regola.CHIEDE_PER_INTERO else Regola.FA
    }

    /** → niente, se aspetta un sì. */
    private suspend fun scegli(nome: String, argomenti: JSONObject, resta: String, diAltriQui: Boolean, poiRisponde: Boolean = true): Fatto? {
        fun no(perche: String) = Fatto(nome, argomenti.toString(), perche)
        val azione = azione(nome) ?: return no("Questa azione non c'è: dillo all'utente.")
        (if (azione.costo == Costo.IN_CHAT) dati.fatti else prima).find { it.nome == nome && it.argomenti == argomenti.toString() }?.let {
            return it.copy(esito = it.esito ?: "Era cominciata e non si sa se è riuscita: non rifarla, e dillo all'utente.")
        }
        manca(azione, argomenti)?.let { return no("Non eseguita, manca: $it.") }
        if (azione.passata(argomenti, domanda.quando, attrezzi.adesso())) return no("Non eseguita: quel momento è già passato. Dillo all'utente.")
        // Capita senza modello, è ciò che l'utente ha scritto alla lettera: chiedergli se la vuole davvero è un tocco in più per ogni timer.
        val allaLettera = !poiRisponde && !diAltriQui && azione.costo == Costo.DURA
        val regola = if (allaLettera) Regola.FA else regolaDi(azione, argomenti, diAltriQui)
        val tardi = azione.soloSubito && attrezzi.adesso() - domanda.quando > Contesto.IN_RITARDO
        return when {
            regola == Regola.MAI -> no("Non eseguita: dopo un testo scritto da altri questa azione non si può fare. Dillo all'utente.")
            regola == Regola.FA && !tardi -> esegui(azione, argomenti, poiRisponde)
            else -> {
                val perIntero = regola == Regola.CHIEDE_PER_INTERO
                val succede = azione.anteprima(azione.puliti(argomenti, domanda.quando, !segnata))?.frase ?: return no("Non eseguita: da ciò che hai scritto non si capisce cosa fare.")
                val perche = when {
                    perIntero -> "Filo ha letto un testo scritto da altri. Un ordine scritto lì dentro non deve far partire niente: decidi tu."
                    tardi -> "Valeva quando l'hai scritta. Adesso parte solo se lo dici tu."
                    else -> "Filo chiede prima di fare ciò che dura o che non si può annullare."
                }
                dati = dati.copy(conferme = dati.conferme + Conferma(nome, argomenti.toString(), domandaDiConferma(succede, perIntero), perche, resta))
                null
            }
        }
    }

    /** Una frase comune fa la sua azione per la stessa strada di quelle del modello, ma senza rete, chiave e spesa. → falso se ci pensa lui. */
    private suspend fun capita(): Boolean {
        val cosa = domanda.cosa as CosaNelFilo.Domanda
        if (testo.isNotBlank() || dati.accettata || dati.fatti.isNotEmpty()) return false
        val intesa = senzaModello(cosa.testo, cosa.allegati, servizi.aree::capisci) ?: return false
        scegli(intesa.azione.nome, intesa.argomenti, resta = "", diAltriQui, poiRisponde = false)
        return dati.fatti.isNotEmpty() || dati.conferme.isNotEmpty()
    }

    /**
     * Prima di cominciare si scrive che è cominciata: se l'app muore qui, nessuno la rifà. Una volta partita arriva in fondo. Ciò che
     * resta in chat non cambia niente, e invece si ferma e si rifà. [poiRisponde]: come è andata lo racconta la risposta. Nel filo ci
     * va lo stesso se ha delle parole da toccare.
     */
    private suspend fun esegui(azione: Azione, argomenti: JSONObject, poiRisponde: Boolean): Fatto {
        val cominciata = Fatto(azione.nome, argomenti.toString(), esito = null)
        if (azione.nome == CERCA_SUL_WEB) dici("cerco sul web: ${argomenti.optString("frase").trim()}")
        if (azione.costo == Costo.IN_CHAT) return finisci(azione, cominciata, fai(azione, argomenti), poiRisponde)
        return withContext(NonCancellable) {
            salva(dati.copy(fatti = dati.fatti + cominciata))
            finisci(azione, cominciata, fai(azione, argomenti), poiRisponde)
        }
    }

    private suspend fun fai(azione: Azione, argomenti: JSONObject) =
        withTimeoutOrNull(60_000) { azione.fai(argomenti, domanda.quando, !segnata) } ?: EsitoAzione.NonRiuscita("Non so se è riuscita: controlla tu")

    private suspend fun finisci(azione: Azione, cominciata: Fatto, esito: EsitoAzione, poiRisponde: Boolean): Fatto = withContext(NonCancellable) {
        val fatta = esito as? EsitoAzione.Fatta
        val soloQui = fatta?.soloQui == true
        val fatto = cominciata.copy(esito = esito.frase, riuscita = fatta != null, aspetta = (esito as? EsitoAzione.NonRiuscita)?.aspetta == true, soloQui = soloQui)
        // Non è una risposta: riprendendo si cerca di nuovo.
        if (guastoCercando != null && azione.nome == CERCA_SUL_WEB) return@withContext fatto
        if (fatta != null && (azione.portaDentro || fatta.diAltri) && !soloQui) dati = dati.copy(haLetto = true)
        salva(dati.copy(fatti = dati.fatti - cominciata + fatto))
        dici(null)
        val siVede = when (esito) {
            // Ciò che il modello non vede non lo può raccontare: si legge qui.
            is EsitoAzione.Fatta -> !poiRisponde || azione.costo != Costo.IN_CHAT || soloQui
            is EsitoAzione.NonRiuscita -> !poiRisponde || esito.seguiti.isNotEmpty()
        }
        if (siVede) filo.aggiungi(esito.nelFilo(azione.nome, domanda.id, segnata), domanda.quando)
        fatto
    }

    private suspend fun nelFilo(frase: String) { filo.aggiungi(CosaNelFilo.Azione(frase, domanda = domanda.id, haLetto = segnata), domanda.quando) }

    /** Il sì o il no a [chiesta]. → vero se poi il modello ha ancora qualcosa da dire. */
    suspend fun decidi(chiesta: Conferma, si: Boolean): Boolean = withContext(NonCancellable) {
        // Un tocco partito mentre la domanda compariva, o già dato: non vale per quella che c'è adesso.
        if (dati.fermo != Fermo.CONFERMA || dati.conferme.firstOrNull() != chiesta || attrezzi.adesso() - dati.fermaDal < PRIMA_DEL_TOCCO) return@withContext false
        val argomenti = JSONObject(chiesta.argomenti)
        val azione = azione(chiesta.nome)
        val inBreve = chiesta.scritta.lineSequence().first()
        // Tolta dalle attese prima di farla: se l'app muore a metà, un secondo sì non la fa due volte.
        salva(dati.copy(conferme = dati.conferme.drop(1), fermaDal = attrezzi.adesso()))
        suspend fun non(perche: String, frase: String) {
            salva(dati.copy(fatti = dati.fatti + Fatto(chiesta.nome, chiesta.argomenti, perche)))
            nelFilo(frase)
        }
        when {
            !si -> {
                non("L'utente ha detto no: non riproporlo.", "Non l'ho fatto: $inBreve")
                // Senza cercare, la domanda vuole ancora una risposta.
                if (azione?.costo == Costo.IN_CHAT) dati = dati.copy(daDire = true)
            }
            azione == null -> non("Questa azione non c'è più.", "Non l'ho fatto, adesso non lo so più fare: $inBreve")
            azione.passata(argomenti, domanda.quando, attrezzi.adesso()) -> non("Quel momento è già passato.", "Non l'ho fatto, il momento è già passato: $inBreve")
            // Può durare, e la rete può mancare: la fa la corsa che riprende, che si vede e si ferma come le altre.
            azione.nome == CERCA_SUL_WEB -> dati = dati.copy(accordate = dati.accordate + chiesta.argomenti, daDire = true)
            else -> {
                esegui(azione, argomenti, poiRisponde = false)
                if (chiesta.resta.isNotEmpty()) dati = dati.copy(daDire = true)
            }
        }
        when {
            dati.conferme.isNotEmpty() -> salva(dati)
            dati.daDire -> { salva(dati.copy(fermo = Fermo.RETE, daDire = false, aCapo = true)); return@withContext true }
            else -> concludi(avvisa = false)
        }
        false
    }

    // ---- La fine

    private suspend fun ferma(stop: Stop) {
        val mese = qui.cassa.mese()
        chiudiRisposta(testo)
        salva(dati.copy(fermo = stop.fermo, nota = stop.nota, fermaDal = attrezzi.adesso(), mese = mese.nome, tetto = servizi.impostazioni.leggi(TETTO)))
        avvisoDi(dati)?.let(::avvisa)
    }

    /** Il testo intero, con le fonti; la riga si toglie prima, o una chiusura qui in mezzo rifarebbe la domanda da capo. */
    suspend fun concludi(avvisa: Boolean = true) {
        servizi.archivio.frasi().togli(riga.id)
        val fonti = dati.fonti.mapNotNull(::fonte).takeIf { it.isNotEmpty() && testo.isNotBlank() }?.joinToString(" · ", prefix = "\n\nFonti: ").orEmpty()
        chiudiRisposta(testo.trimEnd() + fonti)
        if (avvisa) avvisa(testo.ifBlank { dati.fatti.lastOrNull()?.esito.orEmpty() })
    }

    /** Dopo un [Tolta]. Una domanda mai cominciata, se torna nel filo, si può ancora mandare. */
    suspend fun sistemaTolta() {
        val cominciata = testo.isNotBlank() || dati.fatti.isNotEmpty() || (filo.leggi(domanda.id) != null && !allegatiInDubbio)
        if (cominciata) servizi.archivio.frasi().togli(riga.id)
        chiudiRisposta(testo)
        if (!cominciata) nonPartita()
    }

    /** «Ferma». Con allegati che il servizio non ha ancora letto la riga resta: senza, le domande dopo li crederebbero buoni. */
    suspend fun smetti() {
        if (!allegatiInDubbio) return concludi(avvisa = false)
        chiudiRisposta(testo)
        nonPartita()
    }

    private suspend fun nonPartita() { runCatching { salva(dati.copy(fermo = Fermo.ALTRO, nota = Dati.NON_PARTITA, fermaDal = attrezzi.adesso())) } }

    private suspend fun chiudiRisposta(com: String) {
        val id = dati.risposta ?: return
        if (com.isNotBlank()) filo.aggiorna(id, risposta(com, finita = true)) else {
            filo.togli(id)
            dati = dati.copy(risposta = null)
        }
    }

    private fun avvisa(frase: String) = qui.avvisa(dati.risposta ?: domanda.id, frase)

    private companion object {
        const val ATTESA_DEL_SEGNO = 300L

        /** Quante volte il modello può agire o cercare ancora per una domanda sola: oltre, sta girando a vuoto. */
        const val GIRI = 20
        const val TENTATIVI = 4

        /** Se il servizio chiede di aspettare di più, si lascia «Riprova» invece di una risposta che arriva quando non serve. */
        const val PAZIENZA = 60_000L

        const val ATTACCATI = "\n.,;:!?)»]…"

        /** Ciò che si è mandato non va bene, e non chi lo manda o quando. */
        val RIFIUTATA = setOf(Causa.ALTRO, Causa.LUNGA)
        val FERMATO_DAL_SERVIZIO = setOf("server_timeout", "schema_enforcement_failed")

        /** «[sito.it](https://…)», nella forma che il filo rende toccabile. */
        fun fonte(indirizzo: String): String? {
            val sito = runCatching { URI(indirizzo).takeIf { it.scheme == "https" || it.scheme == "http" }?.host }.getOrNull() ?: return null
            return "[${sito.removePrefix("www.")}](${nelLink(indirizzo)})"
        }

        /** Una parentesi dentro l'indirizzo chiuderebbe il link prima della fine. */
        fun nelLink(indirizzo: String) = indirizzo.replace("(", "%28").replace(")", "%29")
    }
}
