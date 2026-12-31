package red.filo.app.comune.lavoro

import java.time.LocalDate
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import red.filo.app.comune.PRIMA_DEL_TOCCO
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Consumo
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Foto
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.VoceDiMenu

/** Il lavoro è finito. [perche]: se si è fermato prima della fine. */
internal class Finito(val risposta: String = "", val conferma: String = "", val perche: String? = null) : Exception(perche)

/** L'utente ci ha messo le mani mentre un passo era a metà. */
internal class Interrotto : Exception()

/** [parole]: dell'utente, alla lettera. [compito]: come l'ha capito il modello della chat. [puliti]: non aveva davanti testi di altri. */
internal open class Incarico(val parole: String, val compito: String, val puliti: Boolean)

/** L'esito di uno strumento, per il modello. [lettura]: com'è adesso il posto in cui lavora. [foto]: cosa ha chiesto di vedere. */
internal class Risultato(val testo: String, val lettura: String? = null, val riuscito: Boolean = true, val foto: Foto? = null)

/**
 * Un compito che Filo fa da sé, in un sito o in un'app, dalla richiesta alla riga finale. Il modello sceglie i passi; quando ci
 * si ferma, cosa si racconta e quanto si può spendere lo decide questo codice. Gira tutto sul filo principale di Android.
 */
internal abstract class Giro(
    protected val servizi: Servizi,
    protected val attrezzi: Attrezzi,
    /** Il gruppo coi passi, nel filo. */
    val evento: Long,
    private val incarico: Incarico,
    private val alBasta: () -> Unit,
) {
    /** Dove lavora, come lo chiama il modello: «la pagina». */
    protected abstract val posto: String
    protected abstract val provenienza: Provenienza
    protected abstract val istruzioni: String
    protected abstract val strumenti: List<Azione>
    protected abstract val modello: String

    /** A quale parte di Filo si segna la spesa (`RigaSpesa`). */
    protected abstract val perche: String

    /** La parola che fa ripartire. */
    protected open val invito = "Riprendi"

    /** Arriva dove si lavora. */
    protected abstract suspend fun parti()
    protected abstract suspend fun leggi(): String
    protected abstract suspend fun fai(chiesta: Pezzo.VuoleAzione): Risultato

    /** Il titolo del gruppo coi passi. [cosa]: «Filo lavora». */
    protected abstract fun titolo(cosa: String): String
    val lavorato get() = titolo("Filo ha lavorato")

    /** Appena si ferma, prima di dirlo. */
    protected open fun lascia(perche: String) = Unit

    /** Appena si può ripartire, e dopo che chi lavora se n'è accorto. */
    protected open fun riparte() = Unit
    protected open suspend fun ritrova() = Unit

    /** La stessa riga, dove l'utente sta guardando il lavoro. */
    protected open fun mostraLi(cosa: SottoIlMessaggio) = Unit

    /** Ciò che è appena partito verso il modello, e quanto è costato. */
    protected open fun mandato(nuovi: List<Messaggio>, consumo: Consumo) = Unit

    val sotto = MutableStateFlow<SottoIlMessaggio?>(null)
    val tetto = Tetto(servizi.impostazioni.leggi(Misura.SCELTA))
    protected val passi = mutableListOf<String>()

    // ---- Fermarsi, e ripartire

    private var interrotto = 0

    /** Quante volte era stato interrotto quando il modello ha deciso i passi di adesso. */
    private var deciso = 0
    private var pausa: CompletableDeferred<Unit>? = null
    private var domanda: String? = null
    private var tocco: CompletableDeferred<Boolean>? = null
    private var soloTocco = false
    private var libera: CompletableDeferred<String>? = null

    /** Ciò che l'utente deve fare fuori da Filo prima che si possa andare avanti. */
    protected var daAltri: String? = null
    protected var adesso = "Comincio"
        private set

    val inPausa get() = pausa != null

    /** Cosa aspetta dall'utente, e da chi: Filo o il posto in cui lavora. */
    val aspetta get() = domanda ?: daAltri

    /** Può lasciare il posto a un altro compito: è fermo, o aspetta ancora il sì per cominciare. */
    val siLascia get() = inPausa || domanda != null && soloTocco

    /** Il tocco su «Ferma», quello dove Filo lavora, o il tempo finito. Mentre aspetta un sì è già fermo. */
    fun ferma(perche: String = "Fermo. Continua tu, o fammi riprendere") {
        if (pausa != null || domanda != null) return
        interrotto++
        fermati(perche)
    }

    protected fun fermati(perche: String, invito: String = this.invito) {
        pausa = CompletableDeferred()
        lascia(perche)
        mostra(SottoIlMessaggio(perche, listOf(VoceDiMenu(invito, ::riprendi), basta), chiede = false))
        if (!attrezzi.davanti.value) attrezzi.avvisi.serve(evento, perche)
    }

    fun riprendi() {
        val era = pausa ?: return
        pausa = null
        riparte()
        era.complete(Unit)
    }

    /**
     * Ciò che l'utente ha scritto nella barra per questo lavoro: risponde a una domanda, o lo corregge. Davanti a un sì vale come
     * un no, e il modello decide di nuovo sapendolo. [capito] e [puliti]: come in [Incarico], «il solito» lo spiega il filo.
     * → cosa serve ancora, per il modello della chat.
     */
    fun rispondi(parole: String, capito: String, puliti: Boolean): String? {
        provenienza.haDetto(parole)
        senti(capito, puliti)
        val intero = if (parole.isEmpty()) capito else if (capito.isEmpty() || capito == parole) parole else "$parole (la chat ha capito: $capito)"
        negati.clear()
        if (libera?.complete(intero) == true) return null
        val aperta = domanda != null
        aggiunte += if (aperta && !soloTocco) "Davanti all'ultima domanda di Filo l'utente non ha toccato «Sì»: ha scritto «$intero». Se è un sì rifai lo stesso passo: Filo glielo richiede, e vale solo il tocco." else "L'utente aggiunge: $intero"
        interrotto++
        if (aperta && soloTocco) return "Prima serve il suo tocco su «Sì» o «No», sotto i passi: ciò che ha scritto lo leggo dopo. Se invece vuole un'altra cosa, comincia da capo con ciò che ha detto adesso"
        tocco?.complete(false)
        riprendi()
        return null
    }

    /** Ciò che la chat ha capito vale come detto dall'utente solo se non aveva davanti testi di altri. */
    private fun senti(capito: String, puliti: Boolean) { if (puliti) provenienza.haCapito(capito) else provenienza.haLetto(Provenienza.PRIMA, capito) }

    protected val basta = VoceDiMenu("Basta così") { alBasta() }

    /** Da chiamare prima di ogni passo: finché è fermo aspetta qui. */
    protected suspend fun cancello() {
        if (pausa == null) return
        passiFatti()
        while (true) (pausa ?: break).await()
        lavora("Riprendo")
        ritrova()
    }

    /** Dopo un'interruzione ciò che il modello aveva deciso non vale più. */
    protected fun vivo() { if (deciso != interrotto) throw Interrotto() }

    /** Ciò a cui ha già detto no: la stessa cosa, scritta uguale, non si richiede. */
    protected val negati = mutableSetOf<String>()

    // ---- Cosa si legge

    protected fun mostra(nelFilo: SottoIlMessaggio, li: SottoIlMessaggio = nelFilo) {
        sotto.value = nelFilo
        mostraLi(li)
    }

    protected fun lavora(cosa: String) {
        adesso = cosa
        val ferma = VoceDiMenu("Ferma") { ferma() }
        val quasi = tetto.quasi
        val risposte = if (quasi == null) listOf(ferma) else listOf(VoceDiMenu("Continua") { tetto.allarga(); if (pausa == null && domanda == null) lavora(adesso) }, ferma)
        mostra(SottoIlMessaggio(listOfNotNull(cosa, quasi).joinToString("\n"), risposte, chiede = false), SottoIlMessaggio(cosa, listOf(ferma), chiede = false))
    }

    /** Quello di adesso si legge sotto il gruppo: entra fra i passi quando sotto c'è altro. */
    protected suspend fun passo(cosa: String) {
        val fatti = passi.toList()
        passi += cosa
        lavora(cosa)
        servizi.filo.aggiorna(evento, gruppo("Filo lavora", fatti))
    }

    protected suspend fun passiFatti() = servizi.filo.aggiorna(evento, gruppo("Filo lavora"))

    protected fun gruppo(cosa: String, quali: List<String> = passi.toList()) = CosaNelFilo.Gruppo(titolo(cosa), quali.size, quali)

    // ---- Le domande all'utente

    /**
     * Finché non risponde non si muove niente. [entrare]: la fa Filo per cominciare, non per un passo del modello. Lì ciò
     * che l'utente scrive non lo legge ancora nessuno: la domanda resta, e vale solo il tocco.
     */
    protected suspend fun si(chiesta: String, entrare: Boolean = false): Boolean {
        while (true) {
            cancello()
            if (!entrare) vivo()
            val arrivata = CompletableDeferred<Boolean>()
            val da = attrezzi.ora()
            fun voce(nome: String, vale: Boolean) = VoceDiMenu(nome) { if (attrezzi.ora() - da >= PRIMA_DEL_TOCCO) arrivata.complete(vale) }
            domanda = chiesta
            soloTocco = entrare
            tocco = arrivata
            val risposta = try {
                passiFatti()
                mostra(SottoIlMessaggio(chiesta, listOf(voce("Sì", true), voce("No", false)), voci = listOf(basta)))
                if (!attrezzi.davanti.value) attrezzi.avvisi.serve(evento, chiesta)
                withTimeoutOrNull(ATTESA) { arrivata.await() }
            } finally {
                domanda = null
                soloTocco = false
                tocco = null
            }
            lavora(AVANTI)
            if (!entrare) vivo()
            if (risposta != null) return risposta
            fermati("Aspettavo un tuo sì, e mi sono fermato. Non è partito niente")
        }
    }

    protected suspend fun chiediLibero(chiesta: String, scelte: List<String>): String {
        // Nel filo, perché la risposta scritta nella barra arrivi al modello della chat insieme alla domanda.
        servizi.filo.aggiungi(CosaNelFilo.Risposta(chiesta, finita = true, haLetto = true))
        while (true) {
            cancello()
            vivo()
            val arrivata = CompletableDeferred<String>()
            libera = arrivata
            domanda = chiesta
            passiFatti()
            val voci = scelte.map { s -> VoceDiMenu(s) { arrivata.complete(s) } } + basta
            mostra(SottoIlMessaggio("Aspetto la tua risposta: scrivila nella barra" + if (scelte.isEmpty()) "" else ", o scegli", voci, chiede = false), SottoIlMessaggio(chiesta, voci))
            if (!attrezzi.davanti.value) attrezzi.avvisi.serve(evento, chiesta)
            val risposta = try { withTimeoutOrNull(ATTESA) { arrivata.await() } } finally { domanda = null; libera = null }
            lavora(AVANTI)
            // Una risposta toccata vale quanto una scritta: dopo un no è la correzione, e la stessa cosa si può richiedere.
            if (risposta != null) return risposta.also { negati.clear() }
            fermati("Aspettavo una tua risposta, e mi sono fermato")
        }
    }

    // ---- Il giro

    /**
     * Si aggiunge e basta: Anthropic rifiuta una conversazione cambiata sotto i ragionamenti che le rimandiamo, e una uguale la
     * rilegge a un decimo del prezzo.
     */
    protected val storia = mutableListOf<Messaggio>()
    private var mandati = 0

    /** Scritto dall'utente mentre un passo era a metà: va dopo l'esito di quel passo. */
    private val aggiunte = mutableListOf<String>()

    /** Ciò che il modello deve sapere prima di cominciare, oltre alla richiesta. */
    protected open fun premessa(): String? = null

    open suspend fun lavora() {
        provenienza.haDetto(incarico.parole)
        senti(incarico.compito, incarico.puliti)
        parti()
        storia += Messaggio.DellUtente(
            listOfNotNull("Oggi è ${LocalDate.now()}. L'utente ha scritto: «${incarico.parole}»", "Cosa fare: ${incarico.compito}", premessa(), "Questa è $posto.", primaLettura()).joinToString("\n"),
        )
        while (true) {
            val (testo, chieste) = pensa()
            if (chieste.isEmpty()) {
                if (aggiunte.isEmpty()) throw Finito(testo)
                if (testo.isNotBlank()) storia += Messaggio.DiFilo(testo)
                continue
            }
            storia += Messaggio.DiFilo(testo, chieste)
            var cambiata = false
            for (chiesta in chieste) {
                val esito = if (cambiata) no("Non fatto: $posto può essere cambiata, guarda com'è adesso.") else try {
                    vivo()
                    fai(chiesta)
                } catch (_: Interrotto) {
                    // Il passo a metà non si riprende: chi ci ha messo le mani può averla cambiata.
                    dopoUnaFermata()
                }
                cambiata = cambiata || esito.lettura != null
                storia += Messaggio.EsitoDiAzione(chiesta.id, listOfNotNull(esito.testo, esito.lettura).joinToString("\n"), esito.riuscito, esito.foto)
            }
        }
    }

    /** Fermato mentre leggeva: alla ripresa si rilegge, finché non ci si riesce. */
    private suspend fun primaLettura(): String {
        while (true) try { return leggi() } catch (_: Interrotto) { cancello(); deciso = interrotto }
    }

    private suspend fun dopoUnaFermata(): Risultato {
        while (true) {
            cancello()
            deciso = interrotto
            try { return no("Passo interrotto: l'utente è intervenuto. Riparti da $posto com'è adesso.", leggi()) } catch (_: Interrotto) {}
        }
    }

    private suspend fun fermoDalTetto() {
        if (!tetto.finito) return
        fermati("${tetto.detto}. Vado avanti?", "Continua")
        cancello()
        if (tetto.finito) tetto.allarga()
    }

    private suspend fun pensa(): Pair<String, List<Pezzo.VuoleAzione>> {
        var guasti = 0
        while (true) {
            cancello()
            fermoDalTetto()
            aggiunte.mapTo(storia) { Messaggio.DellUtente(it) }
            aggiunte.clear()
            deciso = interrotto
            val testo = StringBuilder()
            val chieste = mutableListOf<Pezzo.VuoleAzione>()
            var errore: ErroreModello? = null
            var consumo: Consumo? = null
            servizi.modello.chiedi(Richiesta(storia.toList(), istruzioni, strumenti, modello, perche)).collect {
                when (it) {
                    is Pezzo.Testo -> testo.append(it.testo)
                    is Pezzo.VuoleAzione -> chieste += it
                    is Pezzo.Fine -> consumo = it.consumo
                    is Pezzo.Errore -> errore = it.causa
                }
            }
            when (val e = errore) {
                null -> {
                    tetto.conta(consumo?.microdollari ?: 0)
                    consumo?.let { mandato(storia.drop(mandati).filter { m -> m !is Messaggio.DiFilo }, it) }
                    mandati = storia.size
                    return testo.toString() to chieste
                }
                ErroreModello.RETE if guasti < 10 -> {
                    guasti++
                    if (pausa == null) lavora("Senza rete. Riparto da solo appena torna")
                    attrezzi.tornaLaRete.first()
                    delay(ANCORA)
                }
                ErroreModello.ALTRO if guasti < 2 -> { guasti++; delay(ANCORA) }
                else -> { if (pausa == null) fermati(e.frase, "Riprova"); guasti = 0 }
            }
        }
    }

    protected fun no(testo: String, lettura: String? = null) = Risultato(testo, lettura, riuscito = false)

    // ---- La fine

    /** Racconta com'è andata, e lascia il posto. */
    abstract suspend fun chiudi(come: Finito)

    protected companion object {
        /** Una domanda che nessuno guarda non tiene viva una pagina per sempre. */
        const val ATTESA = 30 * 60_000L
        const val ANCORA = 3_000L
        const val AVANTI = "Vado avanti"
    }
}

/** Ciò che il modello dà a uno strumento, come può scriverlo lui: vuoto, `null`, un numero fra parentesi quadre. */
internal fun Pezzo.VuoleAzione.testo(nome: String) = argomenti.optString(nome).trim().takeUnless { it == "null" }.orEmpty()
internal fun Pezzo.VuoleAzione.numero(nome: String) = argomenti.optString(nome).trim().trim('[', ']').toDoubleOrNull()?.toInt()
