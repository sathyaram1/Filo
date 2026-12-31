package red.filo.app.aree.browserazioni

import java.time.LocalDate
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import red.filo.app.comune.PRIMA_DEL_TOCCO
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaSpesa
import red.filo.app.comune.codiceDellaBusta
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.PaginaGuidata
import red.filo.app.comune.contratti.PagineGuidate
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.inBusta
import red.filo.app.comune.pulito

/** Il lavoro è finito. [perche]: se si è fermato prima della fine. */
internal class Finito(val risposta: String = "", val conferma: String = "", val perche: String? = null) : Exception(perche)

/** L'utente ci ha messo le mani mentre un passo era a metà. */
private class Interrotto : Exception()

/**
 * Un lavoro dentro un sito, dalla richiesta alla riga finale. Il modello sceglie i passi; ciò che chiede un sì, dove si può
 * andare e quando ci si ferma lo decide questo codice. Gira tutto sul filo principale di Android.
 */
internal class Compito(
    private val servizi: Servizi,
    private val attrezzi: Attrezzi,
    private val guidate: PagineGuidate,
    private val nella: NellaPagina,
    /** Il gruppo coi passi, nel filo. */
    val evento: Long,
    val richiesta: Richiesto,
    /** Prima e dopo ciò che non torna indietro: se Android chiude Filo, dopo si sa cosa controllare. */
    private val segna: (Compito) -> Unit,
    private val alBasta: () -> Unit,
) {
    /** [parole]: dell'utente, alla lettera. [compito]: come l'ha capito il modello della chat. [puliti]: non aveva davanti testi di altri. */
    class Richiesto(val parole: String, val compito: String, val indirizzo: String?, val puliti: Boolean)

    val sotto = MutableStateFlow<SottoIlMessaggio?>(null)
    val registro = Registro()
    private val confini = Confini()
    private val tetto = Tetto(servizi.impostazioni.leggi(BrowserAzioni.MISURA))
    private val passi = mutableListOf<String>()
    var pagina: PaginaGuidata? = null
        private set
    private var lascia: (() -> Unit)? = null

    val indirizzo get() = pagina?.stato?.value?.indirizzo ?: richiesta.indirizzo.orEmpty()
    val sito get() = sitoDi(indirizzo)

    /** Il tasto che sta premendo, dopo il sì. */
    var staPer: String? = null
        private set

    // ---- Fermarsi, e ripartire

    private var interrotto = 0

    /** Quante volte era stato interrotto quando il modello ha deciso i passi di adesso. */
    private var deciso = 0
    private var pausa: CompletableDeferred<Unit>? = null
    private var domanda: String? = null
    private var tocco: CompletableDeferred<Boolean>? = null
    private var soloTocco = false
    private var libera: CompletableDeferred<String>? = null
    private var delSito: String? = null
    private var adesso = "Comincio"

    val inPausa get() = pausa != null

    /** Cosa aspetta dall'utente, e da chi: Filo o il sito. */
    val aspetta get() = domanda ?: delSito

    /** Può lasciare il posto a un altro compito: è fermo, o aspetta ancora il sì per entrare in un sito. */
    val siLascia get() = inPausa || domanda != null && soloTocco

    /** Il tocco su «Ferma», quello sulla pagina, o il tempo finito. Mentre aspetta un sì è già fermo. */
    fun ferma(perche: String = "Fermo. Continua tu, o fammi riprendere") {
        if (pausa != null || domanda != null) return
        interrotto++
        fermati(perche)
    }

    private fun fermati(perche: String, invito: String = "Riprendi") {
        pausa = CompletableDeferred()
        lascia?.invoke()
        lascia = null
        mostra(SottoIlMessaggio(perche, listOf(VoceDiMenu(invito, ::riprendi), basta), chiede = false))
        if (!attrezzi.davanti.value) attrezzi.avvisi.serve(evento, perche)
    }

    fun riprendi() {
        val era = pausa ?: return
        pausa = null
        era.complete(Unit)
    }

    /**
     * Ciò che l'utente ha scritto nella barra per questo lavoro: risponde a una domanda, o lo corregge. Davanti a un sì vale come
     * un no, e il modello decide di nuovo sapendolo. [capito] e [puliti]: come in [Richiesto], «il solito» lo spiega il filo.
     * → cosa serve ancora, per il modello della chat.
     */
    fun rispondi(parole: String, capito: String, puliti: Boolean): String? {
        confini.haDetto(parole)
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
    private fun senti(capito: String, puliti: Boolean) { if (puliti) confini.haCapito(capito) else confini.haLetto(Confini.PRIMA, capito) }

    private val basta = VoceDiMenu("Basta così") { alBasta() }

    /** Da chiamare prima di ogni passo: finché è fermo aspetta qui. */
    private suspend fun cancello() {
        if (pausa == null) return
        passiFatti()
        while (true) (pausa ?: break).await()
        lavora("Riprendo")
        if (pagina != null) ritrova()
    }

    /** Dopo un'interruzione ciò che il modello aveva deciso non vale più. */
    private fun vivo() { if (deciso != interrotto) throw Interrotto() }

    private fun prendi(quale: PaginaGuidata) {
        lascia?.invoke()
        pagina = quale
        lascia = quale.prendi { ferma("Hai toccato la pagina: continua tu, o fammi riprendere") }
        lavora(adesso)
    }

    /** Android può averla richiusa mentre si aspettava. */
    private suspend fun ritrova() = prendi(guidate.ritrova(pagina!!.chiave) ?: throw Finito(perche = "La pagina non c'è più"))

    // ---- Cosa si legge

    private fun mostra(nelFilo: SottoIlMessaggio, sullaPagina: SottoIlMessaggio = nelFilo) {
        sotto.value = nelFilo
        pagina?.dici(sullaPagina)
    }

    private fun lavora(cosa: String) {
        adesso = cosa
        val ferma = VoceDiMenu("Ferma") { ferma() }
        val quasi = tetto.quasi
        val risposte = if (quasi == null) listOf(ferma) else listOf(VoceDiMenu("Continua") { tetto.allarga(); if (pausa == null && domanda == null) lavora(adesso) }, ferma)
        mostra(SottoIlMessaggio(listOfNotNull(cosa, quasi).joinToString("\n"), risposte, chiede = false), SottoIlMessaggio(cosa, listOf(ferma), chiede = false))
    }

    /** Quello di adesso si legge sotto il gruppo: entra fra i passi quando sotto c'è altro. */
    private suspend fun passo(cosa: String) {
        val fatti = passi.toList()
        passi += cosa
        lavora(cosa)
        servizi.filo.aggiorna(evento, gruppo("Filo lavora", fatti))
    }

    private suspend fun passiFatti() = servizi.filo.aggiorna(evento, gruppo("Filo lavora"))

    private fun gruppo(cosa: String, quali: List<String> = passi.toList()) = CosaNelFilo.Gruppo(if (sito.isEmpty()) cosa else "$cosa su $sito", quali.size, quali)

    // ---- Le domande all'utente

    /**
     * Finché non risponde non si muove niente. [entrare]: la fa Filo per entrare in un sito, non per un passo del modello. Lì ciò
     * che l'utente scrive non lo legge ancora nessuno: la domanda resta, e vale solo il tocco.
     */
    private suspend fun si(chiesta: String, entrare: Boolean = false): Boolean {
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

    private suspend fun chiediLibero(chiesta: String, scelte: List<String>): String {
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
            if (risposta != null) return risposta
            fermati("Aspettavo una tua risposta, e mi sono fermato")
        }
    }

    // ---- Il giro

    /**
     * Si aggiunge e basta: Anthropic rifiuta una conversazione cambiata sotto i ragionamenti che le rimandiamo, e una uguale la
     * rilegge a un decimo del prezzo.
     */
    private val storia = mutableListOf<Messaggio>()

    /** Scritto dall'utente mentre un passo era a metà: va dopo l'esito di quel passo. */
    private val aggiunte = mutableListOf<String>()

    suspend fun lavora() {
        confini.haDetto(richiesta.parole)
        senti(richiesta.compito, richiesta.puliti)
        parti()
        storia += Messaggio.DellUtente("Oggi è ${LocalDate.now()}. L'utente ha scritto: «${richiesta.parole}»\nCosa fare: ${richiesta.compito}\nQuesta è la pagina.\n${leggi()}")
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
                val esito = if (cambiata) no("Non fatto: la pagina può essere cambiata, guarda com'è adesso.") else try {
                    vivo()
                    fai(chiesta)
                } catch (_: Interrotto) {
                    // Il passo a metà non si riprende: chi ha toccato la pagina può averla cambiata.
                    cancello()
                    no("Passo interrotto: l'utente è intervenuto. Riparti dalla pagina com'è adesso.", leggi())
                }
                cambiata = cambiata || esito.lettura != null
                storia += Messaggio.EsitoDiAzione(chiesta.id, listOfNotNull(esito.testo, esito.lettura).joinToString("\n"), esito.riuscito)
            }
        }
    }

    private suspend fun parti() {
        val davanti = guidate.davanti()
        val voluto = richiesta.indirizzo
        if (voluto == null || davanti != null && davanti.stato.value.indirizzo == voluto) {
            confini.permetti(davanti!!.stato.value.indirizzo)
            return prendi(davanti)
        }
        val stesso = davanti != null && sitoDi(davanti.stato.value.indirizzo) == sitoDi(voluto)
        val nuovo = "Per questo lavoro apro ${sitoDi(voluto)}.".takeUnless { stesso || confini.nominato(voluto) }
        if (!siApre(voluto, nuovo, entrare = true)) throw Finito(perche = "Non ho aperto il sito: hai detto no")
        prendi(guidate.apri(voluto) ?: throw Finito(perche = "Quell'indirizzo non si apre"))
        passo("Apro ${sitoDi(voluto)}")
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
            var speso = 0L
            servizi.modello.chiedi(Richiesta(storia.toList(), ISTRUZIONI_DEL_COMPITO, STRUMENTI, servizi.impostazioni.leggi(BrowserAzioni.MODELLO), RigaSpesa.DEI_SITI)).collect {
                when (it) {
                    is Pezzo.Testo -> testo.append(it.testo)
                    is Pezzo.VuoleAzione -> chieste += it
                    is Pezzo.Fine -> speso = it.consumo.microdollari
                    is Pezzo.Errore -> errore = it.causa
                }
            }
            when (val e = errore) {
                null -> { tetto.conta(speso); return testo.toString() to chieste }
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

    // ---- La pagina

    /** Ciò che il modello riceve di una pagina passa tutto di qui: un codice può stare anche nel titolo o nell'indirizzo. */
    private fun dato(testo: String) = inBusta(pagina!!.daMandare(testo), codiceDellaBusta(servizi.impostazioni, "sito"))

    /** Finché carica non si legge e non si tocca, e finché il sito aspetta una risposta dell'utente nemmeno. */
    private suspend fun assesta() {
        val p = pagina!!
        delay(UN_ATTIMO)
        withTimeoutOrNull(CARICA) { p.stato.first { !it.carica } }
        if (p.stato.value.ferma) {
            val chiesta = "Il sito ti chiede una cosa: rispondi nella pagina"
            lavora(chiesta)
            if (!attrezzi.davanti.value) attrezzi.avvisi.serve(evento, chiesta)
            delSito = chiesta
            try { p.stato.first { !it.ferma } } finally { delSito = null }
        }
        delay(UN_ATTIMO)
    }

    /** Un sito può portare altrove da sé: prima di leggere lì, e prima di toccare, decide l'utente. */
    private suspend fun dentro(indirizzo: String = this.indirizzo) {
        if (confini.dentro(indirizzo)) return
        if (confini.sitoNominato(indirizzo) || si("Il sito mi ha portato su un altro sito, ${sitoDi(indirizzo)}. Continuo lì?", entrare = true)) return confini.permetti(indirizzo)
        val p = pagina!!
        if (p.indietro()) assesta()
        if (!confini.dentro(this.indirizzo)) throw Finito(perche = "Mi sono fermato: il sito portava su ${sitoDi(indirizzo)}")
    }

    private val siLeggono = mutableSetOf<String>()

    private suspend fun siPuoLeggere() {
        val qui = sito
        if (qui in siLeggono || !pagina!!.chiedePrima()) return
        if (!si("Per lavorare su $qui mando al modello il testo delle sue pagine. Password, codici e numeri di carta no. Va bene?", entrare = true)) throw Finito(perche = "Senza leggere la pagina non posso lavorarci")
        siLeggono += qui
    }

    private suspend fun leggi(da: Int = 0): String {
        repeat(5) { volta ->
            assesta()
            val p = pagina!!
            p.stato.value.errore?.let { return dato("La pagina non si è aperta. $it") }
            dentro()
            siPuoLeggere()
            val l = nella.leggi(p, da)
            if (l == null) { if (volta == 2) ritrova(); return@repeat }
            // Fra una cosa e l'altra può essere andata altrove: ciò che ha letto è di quel sito.
            if (!confini.dentro(l.indirizzo)) { dentro(l.indirizzo); return@repeat }
            confini.haLetto(sitoDi(l.indirizzo), l.testo)
            val resto = if (l.restano > 0) "\n(Ne restano ${l.restano} lettere: guarda da ${l.da + l.testo.length}.)" else ""
            return dato("${l.titolo}\n${l.indirizzo}\n\n${l.testo}") + resto
        }
        return "La pagina non risponde. Riprova a guardarla, o torna indietro."
    }

    private class Risultato(val testo: String, val lettura: String? = null, val riuscito: Boolean = true)

    private fun no(testo: String, lettura: String? = null) = Risultato(testo, lettura, riuscito = false)

    private suspend fun fai(chiesta: Pezzo.VuoleAzione): Risultato {
        val a = chiesta.argomenti
        fun testo(nome: String) = a.optString(nome).trim().takeUnless { it == "null" }.orEmpty()
        fun numero(nome: String) = a.optString(nome).trim().trim('[', ']').toDoubleOrNull()?.toInt()
        val p = pagina!!
        return when (chiesta.nome) {
            GUARDA -> { passo("Leggo la pagina"); Risultato("Ecco.", leggi(numero("da") ?: 0)) }
            TOCCA -> premi(numero("rif") ?: return no("Manca il numero."), emptyList())
            COMPILA -> compila(testo("campi"), numero("poi_premi"))
            SCORRI -> { passo("Scorro la pagina"); dentro(); nella.scorri(p, testo("verso").ifEmpty { "giu" }); Risultato("Ecco.", leggi()) }
            ASPETTA -> {
                val cosa = testo("testo").ifEmpty { return no("Manca la scritta.") }
                passo("Aspetto che compaia «${cosa.pulito()}»")
                assesta()
                val trovato = withTimeoutOrNull(COMPARE) { while (!nella.cerca(p, cosa)) { vivo(); delay(500) }; true } ?: false
                Risultato(if (trovato) "È comparsa." else "Non è comparsa.", leggi())
            }
            INDIETRO -> { passo("Torno indietro"); if (p.indietro()) Risultato("Ecco.", leggi()) else no("Prima di questa non c'è niente.") }
            VAI -> {
                val dove = testo("indirizzo")
                if (sitoDi(dove).isEmpty()) return no("Non è un indirizzo del web.")
                if (!altrove(dove)) return no("L'utente non vuole andare lì.")
                vivo()
                passo("Vado su ${sitoDi(dove)}")
                p.vai(dove)
                Risultato("Ecco.", leggi())
            }
            CHIEDI -> {
                val domanda = testo("domanda").ifEmpty { return no("Manca la domanda.") }
                val risposta = chiediLibero(domanda, testo("scelte").split('|').map { it.trim() }.filter { it.isNotEmpty() })
                Risultato("L'utente risponde: $risposta", leggi())
            }
            TOCCA_A_LUI -> {
                val cosa = testo("cosa").pulito().trimEnd('.').ifEmpty { "Qui tocca a te" }
                fermati("$cosa. Poi tocca «Riprendi»")
                cancello()
                passi += cosa
                vivo()
                Risultato("L'utente dice di aver finito.", leggi())
            }
            FINITO -> throw Finito(testo("risposta"), testo("conferma"))
            else -> no("Questo strumento non c'è.")
        }
    }

    // ---- Toccare e scrivere

    /** Ciò a cui ha già detto no: la stessa cosa, scritta uguale, non si richiede. */
    private val negati = mutableSetOf<String>()

    private suspend fun altrove(dove: String) = siApre(dove, "Vado su un altro sito, ${sitoDi(dove)}.".takeUnless { confini.dentro(dove) || confini.nominato(dove) })

    /** [nuovo]: cosa dire se il sito non è fra quelli della richiesta. Chiede anche se l'indirizzo porta con sé ciò che ha letto altrove. */
    private suspend fun siApre(dove: String, nuovo: String?, entrare: Boolean = false): Boolean {
        val porta = confini.portati(dove).filter { "${sitoDi(dove)} ${it.cosa}" !in siPortano }
        if (nuovo != null || porta.isNotEmpty()) {
            val chi = porta.map { "Porta con sé «${it.cosa.pulito()}», che viene da ${it.da}." }
            if (!si((listOf(nuovo ?: "Vado su ${sitoDi(dove)}.") + chi + "L'indirizzo intero è ${intero(dove)}. Va bene?").joinToString(" "), entrare)) return false
            porta.forEach { siPortano += "${sitoDi(dove)} ${it.cosa}" }
        }
        confini.permetti(dove)
        return true
    }

    private suspend fun premi(rif: Int, daScegliere: List<Scelta>): Risultato {
        var scelte = daScegliere
        var cambiata = false
        repeat(4) {
            dentro()
            val p = pagina!!
            val tasto = nella.guarda(p, rif) ?: return no("$rif non indica più niente.", leggi())
            if (tasto.riservato) return no("È riservato all'utente: usa $TOCCA_A_LUI.")
            // Un link dello stesso sito l'ha scritto lui: non porta via niente.
            if (tasto.link.isNotEmpty() && sitoDi(tasto.link) != sito && !altrove(tasto.link)) {
                registro.rifiutati += nomeDi(tasto)
                return no("L'utente non vuole andare lì.")
            }
            if (tasto.chiede || scelte.isNotEmpty()) {
                val questa = tasto.impronta + scelte.joinToString { it.tasto.nome }
                if (questa in negati) return no("L'utente ha già detto no a questo.")
                if (!si(conferma(sito, tasto, scelte, cambiata))) {
                    negati += questa
                    registro.rifiutati += nomeDi(tasto)
                    return no("L'utente ha detto no: non è partito niente.")
                }
            }
            vivo()
            var daPremere = tasto
            if (scelte.isNotEmpty()) {
                for (s in scelte) if (!scegli(s)) return no("Non ho potuto scegliere ${dato(s.tasto.nome)}", leggi())
                daPremere = nella.guarda(p, rif) ?: return no("$rif non indica più niente.", leggi())
                val nuove = scelte.map { it.tasto.nome }
                scelte = emptyList()
                // Il sì era per ciò che c'era scritto, più queste scelte: se la pagina ha aggiunto altro si richiede.
                // «Invio» lo diventa ogni tasto, appena Filo ha scritto qualcosa.
                fun Tasto.senza() = copy(valori = valori.filter { it.first !in nuove }, impronta = "", chiede = true, genere = genere.takeUnless { it == "naviga" } ?: "invio")
                if (daPremere.senza() != tasto.senza()) { cambiata = true; return@repeat }
            }
            passo("Premo ${nomeDi(tasto)}")
            // Il sì dato insieme a una scelta vale anche per un tasto che da solo partirebbe libero.
            val colSi = tasto.chiede || daScegliere.isNotEmpty()
            if (colSi) { staPer = nomeDi(tasto); segna(this) }
            val esito = nella.premi(p, daPremere)
            staPer = null
            when (esito) {
                is Esito.Fatto -> {
                    if (colSi) registro.partiti += Partito(sito, nomeDi(daPremere), daPremere.valori, daPremere.importo)
                    else if (tasto.genere == "carrello") registro.nelCarrello += nomeDi(tasto)
                    registro.aMeta = false
                    segna(this)
                    // Dove, lo dice il link già passato dai confini, non la risposta al tocco: quella la può scrivere la pagina.
                    if (esito.altrove && tasto.link.isNotEmpty()) p.vai(tasto.link)
                    return Risultato("Premuto.", leggi())
                }
                is Esito.Cambiata -> cambiata = true
                is Esito.No -> return no("Non premuto.\n${dato(esito.frase)}", leggi())
                Esito.Riservato -> return no("È riservato all'utente: usa $TOCCA_A_LUI.")
            }
        }
        return no("La pagina continua a cambiare.", leggi())
    }

    /** Una scelta che ha avuto il sì: il sito può mandarla appena cambia. → se c'è riuscito. */
    private suspend fun scegli(s: Scelta): Boolean {
        staPer = nomeDi(s.tasto)
        segna(this)
        val esito = nella.scrivi(pagina!!, s.tasto, s.valore)
        staPer = null
        if (esito is Esito.Fatto) registro.partiti += Partito(sito, nomeDi(s.tasto), emptyList(), "")
        segna(this)
        return esito is Esito.Fatto
    }

    private val siPortano = mutableSetOf<String>()

    private suspend fun compila(campi: String, poi: Int?): Risultato {
        val voluti = runCatching { JSONObject(campi) }.getOrNull() ?: return no("I campi non sono in JSON.")
        val scelte = mutableListOf<Scelta>()
        val scritti = mutableListOf<Pair<String, String>>()
        val storti = mutableListOf<String>()
        dentro()
        for (chiave in voluti.keys().asSequence().toList()) {
            vivo()
            val p = pagina!!
            val valore = voluti.optString(chiave)
            val tasto = chiave.trim('[', ']', ' ').toIntOrNull()?.let { nella.guarda(p, it, valore) }
            if (tasto == null) { storti += "$chiave: non indica niente"; continue }
            if (tasto.riservato) { storti += "$chiave: riservato all'utente, usa $TOCCA_A_LUI"; continue }
            val da = confini.portato(valore, sito)
            if (da != null && "$sito $valore" !in siPortano) {
                if (!si("Scrivo su $sito «${valore.pulito()}»? Viene da $da.")) { storti += "$chiave: l'utente non vuole"; continue }
                siPortano += "$sito $valore"
                vivo()
            }
            if (tasto.chiede) { scelte += Scelta(tasto, valore); continue }
            when (val esito = nella.scrivi(p, tasto, valore)) {
                is Esito.Fatto -> {
                    registro.aMeta = true
                    scritti += tasto.nome to corto(if (tasto.scelta) valore else esito.valore)
                    // Un editor può mandare a capo in un altro modo: contano le parole.
                    if (!tasto.scelta && SPAZI.replace(esito.valore, " ").trim() != SPAZI.replace(valore, " ").trim()) storti += "$chiave: ci è rimasto «${corto(esito.valore)}»"
                }
                is Esito.Cambiata -> storti += "$chiave: la pagina è cambiata"
                is Esito.No -> storti += "$chiave: ${esito.frase}"
                Esito.Riservato -> storti += "$chiave: riservato all'utente, usa $TOCCA_A_LUI"
            }
        }
        if (scritti.isNotEmpty()) passo("Scrivo ${detti(scritti).replace("\n", ", ")}")
        if (storti.isNotEmpty()) return no("Non tutto è andato, e non ho premuto niente:\n${dato(storti.joinToString("\n"))}", leggi())
        if (poi != null) return premi(poi, scelte)
        for (s in scelte) {
            if (!si(conferma(sito, null, listOf(s), cambiata = false))) { registro.rifiutati += nomeDi(s.tasto); return no("L'utente ha detto no.", leggi()) }
            vivo()
            if (!scegli(s)) return no("La pagina è cambiata: non ho scelto niente.", leggi())
            passo("Scelgo ${nomeDi(s.tasto)}")
        }
        return Risultato("Scritto.", leggi())
    }

    // ---- La fine

    suspend fun chiudi(come: Finito) {
        val p = pagina
        val conferma = come.conferma.takeIf { it.length > 2 && p != null && confini.dentro(indirizzo) && nella.cerca(p, it) }
        val testo = registro.inFine(sito, conferma, come.risposta, come.perche)
        servizi.filo.aggiorna(evento, gruppo("Filo ha lavorato"))
        val torna = p?.let { LavoraNelSito.apri(it.chiave, indirizzo) }
        servizi.filo.aggiungi(CosaNelFilo.Azione(testo, tocco = torna, seguiti = listOfNotNull(torna), haLetto = true))
        sotto.value = null
        lascia?.invoke()
        p?.dici(null)
        if (!attrezzi.davanti.value) attrezzi.avvisi.serve(evento, testo)
    }

    private companion object {
        /** Una domanda che nessuno guarda non tiene viva una pagina per sempre. */
        const val ATTESA = 30 * 60_000L
        const val UN_ATTIMO = 300L
        const val CARICA = 20_000L
        const val COMPARE = 15_000L
        const val ANCORA = 3_000L
        const val AVANTI = "Vado avanti"

        val SPAZI = Regex("[\\s\\p{Z}\\uFEFF\\u200B]+")

        /** Nella riga di un passo e per il modello: intero è già nella pagina. */
        fun corto(testo: String) = if (testo.length <= 200) testo else "${testo.take(200)}…"

        /** Un indirizzo lunghissimo coprirebbe le risposte: si dice quanto manca. */
        fun intero(indirizzo: String) = if (indirizzo.length <= 400) indirizzo else "${indirizzo.take(400)}… e altre ${indirizzo.length - 400} lettere"
    }
}
