package red.filo.app.aree.browserazioni

import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaSpesa
import red.filo.app.comune.codiceDellaBusta
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.PaginaGuidata
import red.filo.app.comune.contratti.PagineGuidate
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.inBusta
import red.filo.app.comune.lavoro.Attrezzi
import red.filo.app.comune.lavoro.Finito
import red.filo.app.comune.lavoro.Giro
import red.filo.app.comune.lavoro.Incarico
import red.filo.app.comune.lavoro.Risultato
import red.filo.app.comune.lavoro.numero
import red.filo.app.comune.lavoro.testo
import red.filo.app.comune.pulito

/** Un lavoro dentro un sito. Ciò che chiede un sì, e dove si può andare, lo decide questo codice e non il modello. */
internal class Compito(
    servizi: Servizi,
    attrezzi: Attrezzi,
    private val guidate: PagineGuidate,
    private val nella: NellaPagina,
    evento: Long,
    val richiesta: Richiesto,
    /** Prima e dopo ciò che non torna indietro: se Android chiude Filo, dopo si sa cosa controllare. */
    private val segna: (Compito) -> Unit,
    alBasta: () -> Unit,
) : Giro(servizi, attrezzi, evento, richiesta, alBasta) {
    class Richiesto(parole: String, compito: String, val indirizzo: String?, puliti: Boolean) : Incarico(parole, compito, puliti)

    private val confini = Confini()
    override val provenienza get() = confini
    override val posto = "la pagina"
    override val istruzioni = ISTRUZIONI_DEL_COMPITO
    override val strumenti = STRUMENTI
    override val modello get() = servizi.impostazioni.leggi(BrowserAzioni.MODELLO)
    override val perche = RigaSpesa.DEI_SITI

    val registro = Registro()
    var pagina: PaginaGuidata? = null
        private set
    private var lascia: (() -> Unit)? = null

    val indirizzo get() = pagina?.stato?.value?.indirizzo ?: richiesta.indirizzo.orEmpty()
    val sito get() = sitoDi(indirizzo)
    override fun titolo(cosa: String) = if (sito.isEmpty()) cosa else "$cosa su $sito"

    /** Il tasto che sta premendo, dopo il sì. */
    var staPer: String? = null
        private set

    override fun lascia(perche: String) {
        lascia?.invoke()
        lascia = null
    }

    override fun mostraLi(cosa: SottoIlMessaggio) { pagina?.dici(cosa) }

    private fun prendi(quale: PaginaGuidata) {
        lascia?.invoke()
        pagina = quale
        lascia = quale.prendi { ferma("Hai toccato la pagina: continua tu, o fammi riprendere") }
        lavora(adesso)
    }

    /** Android può averla richiusa mentre si aspettava. */
    override suspend fun ritrova() { pagina?.let { prendi(guidate.ritrova(it.chiave) ?: throw Finito(perche = "La pagina non c'è più")) } }

    override suspend fun parti() {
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
            daAltri = chiesta
            try { p.stato.first { !it.ferma } } finally { daAltri = null }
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

    override suspend fun leggi() = leggi(0)

    private suspend fun leggi(da: Int): String {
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

    override suspend fun fai(chiesta: Pezzo.VuoleAzione): Risultato {
        val p = pagina!!
        return when (chiesta.nome) {
            GUARDA -> { passo("Leggo la pagina"); Risultato("Ecco.", leggi(chiesta.numero("da") ?: 0)) }
            TOCCA -> premi(chiesta.numero("rif") ?: return no("Manca il numero."), emptyList())
            COMPILA -> compila(chiesta.testo("campi"), chiesta.numero("poi_premi"))
            SCORRI -> { passo("Scorro la pagina"); dentro(); nella.scorri(p, chiesta.testo("verso").ifEmpty { "giu" }); Risultato("Ecco.", leggi()) }
            ASPETTA -> {
                val cosa = chiesta.testo("testo").ifEmpty { return no("Manca la scritta.") }
                passo("Aspetto che compaia «${cosa.pulito()}»")
                assesta()
                val trovato = withTimeoutOrNull(COMPARE) { while (!nella.cerca(p, cosa)) { vivo(); delay(500) }; true } ?: false
                Risultato(if (trovato) "È comparsa." else "Non è comparsa.", leggi())
            }
            INDIETRO -> { passo("Torno indietro"); if (p.indietro()) Risultato("Ecco.", leggi()) else no("Prima di questa non c'è niente.") }
            VAI -> {
                val dove = chiesta.testo("indirizzo")
                if (sitoDi(dove).isEmpty()) return no("Non è un indirizzo del web.")
                if (!altrove(dove)) return no("L'utente non vuole andare lì.")
                vivo()
                passo("Vado su ${sitoDi(dove)}")
                p.vai(dove)
                Risultato("Ecco.", leggi())
            }
            CHIEDI -> {
                val domanda = chiesta.testo("domanda").ifEmpty { return no("Manca la domanda.") }
                val risposta = chiediLibero(domanda, chiesta.testo("scelte").split('|').map { it.trim() }.filter { it.isNotEmpty() })
                Risultato("L'utente risponde: $risposta", leggi())
            }
            TOCCA_A_LUI -> {
                val cosa = chiesta.testo("cosa").pulito().trimEnd('.').ifEmpty { "Qui tocca a te" }
                fermati("$cosa. Poi tocca «$invito»")
                cancello()
                passi += cosa
                vivo()
                Risultato("L'utente dice di aver finito.", leggi())
            }
            FINITO -> throw Finito(chiesta.testo("risposta"), chiesta.testo("conferma"))
            else -> no("Questo strumento non c'è.")
        }
    }

    // ---- Toccare e scrivere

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

    override suspend fun chiudi(come: Finito) {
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
        const val UN_ATTIMO = 300L
        const val CARICA = 20_000L
        const val COMPARE = 15_000L

        val SPAZI = Regex("[\\s\\p{Z}\\uFEFF\\u200B]+")

        /** Nella riga di un passo e per il modello: intero è già nella pagina. */
        fun corto(testo: String) = if (testo.length <= 200) testo else "${testo.take(200)}…"

        /** Un indirizzo lunghissimo coprirebbe le risposte: si dice quanto manca. */
        fun intero(indirizzo: String) = if (indirizzo.length <= 400) indirizzo else "${indirizzo.take(400)}… e altre ${indirizzo.length - 400} lettere"
    }
}
