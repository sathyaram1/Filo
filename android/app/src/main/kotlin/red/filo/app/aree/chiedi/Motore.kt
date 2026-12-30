package red.filo.app.aree.chiedi

import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import red.filo.app.comune.Bozza
import red.filo.app.comune.archivio.RigaFrase
import red.filo.app.comune.archivio.allegatiInTesto
import red.filo.app.comune.contratti.CHIAVE_DI_ANTHROPIC
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.haChiavi
import red.filo.app.comune.contratti.scritto

/** Una domanda aperta, con ciò che ha nel filo. */
internal data class Aperta(val riga: RigaFrase, val dati: Dati, val domanda: Evento)

/** Quali domande girano e quando: la prima mandata, le attese della rete, i tocchi, ciò che resta dopo una chiusura. */
internal class Motore(private val qui: DomandeAFilo) {
    private val servizi = qui.servizi
    private val attrezzi = qui.attrezzi
    private val frasi = servizi.archivio.frasi()
    private val corse = ConcurrentHashMap<Long, Job>()
    private val inFila = Mutex()
    private val coda = Mutex()
    private val pronto = servizi.ambito.async(start = CoroutineStart.LAZY) { runCatching { rimetti() } }

    /** Le domande che girano adesso, per id della riga, con ciò che stanno facendo se vale la pena di dirlo. */
    val vive = MutableStateFlow<Map<Long, String?>>(emptyMap())

    /** Una chiave incollata nella barra. Sta solo in memoria. */
    val chiaveTrovata = MutableStateFlow<String?>(null)

    /** Quelle tolte dal filo non ci sono: tornano se la domanda ci viene rimessa. */
    val aperte: Flow<List<Aperta>> = combine(frasi.tutte(), servizi.filo.flusso(1)) { righe, _ -> righe.mapNotNull { apri(it) } }.distinctUntilChanged()

    /** Tolta solo la risposta, la domanda resta: ciò che stava sotto si legge sotto di lei, e riprendendo ricomincia da capo. */
    private suspend fun apri(riga: RigaFrase): Aperta? = riga.evento?.let { servizi.filo.leggi(it) }?.let { domanda ->
        val dati = Dati.di(riga)
        Aperta(riga, if (dati.risposta?.let { servizi.filo.leggi(it) } == null) dati.copy(risposta = null) else dati, domanda)
    }

    fun avvia() {
        servizi.ambito.launch {
            pronto.await()
            if (inAttesaDellaRete().isNotEmpty()) attrezzi.sveglia()
        }
        servizi.ambito.launch { attrezzi.tornaLaRete.collect { lavora() } }
        servizi.ambito.launch { attrezzi.davanti.collect { if (it) attrezzi.avvisi.togliTutti() } }
        servizi.ambito.launch { quandoLaChiaveCe() }
        // Un posto arrivato, o una chiave propria al suo posto: ciò che aspettava solo questo parte.
        servizi.ambito.launch {
            // Se si poteva già all'avvio ci pensa la sveglia qui sopra.
            var prima = true
            qui.puoRispondere.distinctUntilChanged().collect { puo ->
                if (puo && !prima) lavora()
                prima = puo
            }
        }
        servizi.ambito.launch { quandoTornanoNelFilo() }
    }

    /** Messa da qualunque punto, o provata da sola: le domande che la aspettavano partono. */
    private suspend fun quandoLaChiaveCe() = combine(aperte, qui.chiave.stato) { a, _ -> a.filter { it.dati.fermo == Fermo.CHIAVE } }.collect { ferme ->
        for (aperta in ferme) if (qui.chiaveBuona() && !qui.chiave.daProvare() && fermoDi(aperta.riga.id) == Fermo.CHIAVE) riparti(aperta.riga.id)
    }

    /** Quelle che stanno nel filo, per id. Si tocca solo dentro [inFila]: una appena mandata non deve sembrare tornata. */
    private var note: Set<Long>? = null

    /** Una in attesa o in corso, tolta e poi rimessa: la rete può essere tornata mentre non c'era, o non essere mai mancata. */
    private suspend fun quandoTornanoNelFilo() {
        pronto.await()
        combine(frasi.tutte(), servizi.filo.flusso(1)) { _, _ -> }.collect {
            val tornate = inFila.withLock {
                val dentro = frasi.tutte().first().filter { apri(it) != null }
                val prima = note
                note = dentro.mapTo(HashSet()) { it.id }
                dentro.filter { prima != null && it.id !in prima && it.perche == ErroreModello.RETE }
            }
            for (riga in tornate) servizi.ambito.launch {
                corse[riga.id]?.join()
                val id = Dati.di(riga).risposta
                (id?.let { servizi.filo.leggi(it) }?.cosa as? CosaNelFilo.Risposta)?.let { servizi.filo.aggiorna(id, it.copy(testo = senzaMezzaParola(it.testo))) }
                riparti(riga.id)
            }
        }
    }

    private suspend fun fermoDi(id: Long) = frasi.leggi(id)?.let { Dati.di(it).fermo }

    // ---- Mandare

    /** L'id della domanda nel filo, appena c'è. [modello]: vedi [DomandeAFilo.scelto]. */
    fun manda(presa: Bozza.Contenuto, modello: String, quando: Long? = null): Deferred<Long?> {
        // Ciò che si incolla nella barra entra come allegato: una chiave si cerca anche lì.
        val scritti = listOf(presa.testo) + presa.allegati.map { it.scritto }
        if (scritti.any(::haChiavi)) {
            scritti.firstNotNullOfOrNull(CHIAVE_DI_ANTHROPIC::find)?.let { chiaveTrovata.value = it.value }
            rimettiNellaBarra(presa.senzaLeChiavi())
            servizi.ambito.launch { attrezzi.telefono.dici("Questa è una chiave: non l'ho mandata") }
            // Col nome del parametro: senza, è un'attesa che non finisce mai.
            return CompletableDeferred(value = null)
        }
        if (presa.testo.isBlank() && presa.allegati.isEmpty()) return CompletableDeferred(value = null)
        val testo = presa.testo.trim().ifEmpty { "Cos'è e cosa mi chiede?" }
        val allegati = presa.allegati
        val scritta = quando ?: attrezzi.adesso()
        val nata = CompletableDeferred<Long?>()
        // Comincia subito, e in fila: due domande di seguito restano nell'ordine in cui sono state scritte.
        servizi.ambito.launch(start = CoroutineStart.UNDISPATCHED) {
            val id = inFila.withLock {
                val domanda = servizi.filo.aggiungi(CosaNelFilo.Domanda(testo, allegati), scritta)
                if (presa.aVoce) servizi.aree.microfono?.nataAVoce(domanda.id)
                val dati = Dati(modello = modello, sopraUnApp = presa.sopraUnApp, aVoce = presa.aVoce)
                val riga = RigaFrase(testo = testo, allegati = allegatiInTesto(allegati), scritta = scritta, evento = domanda.id, perche = ErroreModello.RETE, dati = dati.inTesto())
                frasi.aggiungi(riga).also { segna(it); note = note?.plus(it); nata.complete(domanda.id) }
            }
            attrezzi.sveglia()
            pronto.await()
            corri(id)
        }.invokeOnCompletion { nata.complete(null) }
        return nata
    }

    /** Ciò che c'è già non si scrive una seconda volta: il tocco si può ripetere. */
    private fun rimettiNellaBarra(presa: Bozza.Contenuto) {
        val testo = presa.testo.trim()
        val adesso = servizi.bozza.contenuto.value.testo
        if ("\n$testo\n" !in "\n$adesso\n") servizi.bozza.scrivi(listOf(adesso, testo).filter { it.isNotBlank() }.joinToString("\n"), presa.aVoce)
        presa.allegati.forEach(servizi.bozza::allega)
    }

    // ---- Le corse

    /** Ogni partenza che non viene dal lavoro in sottofondo passa di qui: senza dirlo ad Android, uscendo si fermerebbe. */
    private fun riparti(id: Long): Job? = corri(id).also { attrezzi.sveglia() }

    private fun segna(id: Long, cosa: String? = null) = vive.update { it + (id to cosa) }

    /** Una sola per domanda: chi la chiede mentre gira riceve quella che c'è. */
    private fun corri(id: Long): Job? = corsa(id) { dialogo ->
        try {
            dialogo.vai()
        } catch (_: Tolta) {
            dialogo.sistemaTolta()
        }
    } ?: corse[id]

    private fun corsa(id: Long, cosa: suspend (Dialogo) -> Unit): Job? = synchronized(corse) {
        if (corse[id] != null) return null
        // Un filo d'esecuzione solo: il dialogo ha uno stato suo, e chi lo guarda e chi lo scrive non si accavallano.
        val corsa = servizi.ambito.launch(Dispatchers.Default.limitedParallelism(1), CoroutineStart.LAZY) {
            val aperta = frasi.leggi(id)?.let { apri(it) } ?: return@launch
            segna(id)
            val detto = aperta.dati.risposta?.let { servizi.filo.leggi(it)?.cosa as? CosaNelFilo.Risposta }?.testo.orEmpty()
            try {
                cosa(Dialogo(qui, aperta, detto) { segna(id, it) })
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // Qualunque cosa sia successa, la domanda resta e si può riprovare. Il motivo non si scrive: può contenerla.
                frasi.leggi(id)?.ferma(Fermo.ALTRO)?.let { ferma ->
                    frasi.aggiorna(ferma)
                    val dati = Dati.di(ferma)
                    avvisoDi(dati)?.let { qui.avvisa(dati.risposta ?: aperta.domanda.id, it) }
                }
            }
        }
        corse[id] = corsa
        corsa.invokeOnCompletion {
            synchronized(corse) { corse.remove(id, corsa) }
            vive.update { it - id }
        }
        corsa.also { it.start() }
    }

    private fun RigaFrase.ferma(come: Fermo) = copy(perche = come.errore, dati = Dati.di(this).copy(fermo = come, nota = null, fermaDal = attrezzi.adesso()).inTesto())

    private suspend fun inAttesaDellaRete() = frasi.tutte().first().filter { it.perche == ErroreModello.RETE && apri(it) != null }

    /** La rete c'è: prova la chiave che aspettava e manda ciò che aspettava. → falso se è rimasto qualcosa. */
    suspend fun lavora(): Boolean {
        qui.provaLaChiaveCheAspetta()
        pronto.await()
        coda.withLock {
            for (riga in inAttesaDellaRete()) {
                corri(riga.id)?.join()
                // Nell'ordine in cui sono state scritte: se questa non è partita, le altre aspettano con lei.
                if (frasi.leggi(riga.id)?.perche == ErroreModello.RETE) break
            }
        }
        corse.values.toList().joinAll()
        return inAttesaDellaRete().isEmpty() && !qui.chiave.daProvare()
    }

    // ---- I tocchi

    /** Il tocco su una domanda ferma: fa ciò che la sua riga promette. */
    fun riprova(id: Long) = tocco {
        val aperta = frasi.leggi(id)?.let { apri(it) } ?: return@tocco
        val dati = aperta.dati
        when (dati.fermo) {
            Fermo.RETE, Fermo.CONFERMA -> return@tocco
            // Messa da parte la chiave, risponde il posto.
            Fermo.CHIAVE -> if (qui.rispondeLaChiave && !qui.chiaveBuona() && qui.incollaChiave() != Chiave.Esito.BUONA) return@tocco
            Fermo.MODELLO -> {
                val scelto = servizi.impostazioni.leggi(MODELLO)
                if (scelto.name == dati.modello) return@tocco servizi.navigazione.apri(MODELLO_DI_FILO)
                frasi.aggiorna(aperta.riga.copy(dati = dati.copy(modello = scelto.name).inTesto()))
            }
            Fermo.RIFIUTO, Fermo.LUNGA -> {
                val cosa = aperta.domanda.cosa as CosaNelFilo.Domanda
                return@tocco rimettiNellaBarra(Bozza.Contenuto(cosa.testo, cosa.allegati, dati.aVoce))
            }
            else -> Unit
        }
        riparti(id)
    }

    fun senzaChiave(id: Long) {
        qui.senzaChiave()
        riprova(id)
    }

    fun decidi(id: Long, chiesta: Conferma, si: Boolean) = tocco {
        var continua = false
        corsa(id) { continua = it.decidi(chiesta, si) }?.also { if (si) attrezzi.sveglia() }?.join()
        if (continua) riparti(id)
    }

    /** «Ferma»: resta ciò che è scritto. */
    fun ferma(id: Long) = tocco {
        corse[id]?.cancelAndJoin()
        corsa(id) { it.smetti() }?.join()
    }

    private fun tocco(cosa: suspend () -> Unit) { servizi.ambito.launch { cosa() } }

    // ---- Dopo una chiusura

    /** Mette in ordine ciò che una chiusura ha lasciato a metà. Gira una volta, prima di ogni altra corsa. */
    private suspend fun rimetti() {
        qui.cassa.chiudiQuelleDiPrima()
        val ora = attrezzi.adesso()
        val righe = frasi.tutte().first()
        val risposte = righe.mapNotNull { Dati.di(it).risposta }
        for (evento in servizi.filo.flusso(200).first()) {
            val cosa = evento.cosa as? CosaNelFilo.Risposta ?: continue
            if (cosa.finita) continue
            val resta = senzaMezzaParola(cosa.testo)
            // Vuota, ma di una domanda che riprende: il suo posto serve ancora.
            if (resta.isBlank() && evento.id !in risposte) servizi.filo.togli(evento.id) else servizi.filo.aggiorna(evento.id, cosa.copy(testo = resta, finita = true))
        }
        for (riga in righe) if (apri(riga) == null && ora - riga.scritta > UN_GIORNO) frasi.togli(riga.id)
    }

    private companion object {
        const val UN_GIORNO = 24 * 3_600_000L
    }
}
