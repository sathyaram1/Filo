package red.filo.app.aree.chiedi

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import red.filo.app.comune.Navigazione
import red.filo.app.comune.UN_DOLLARO
import red.filo.app.comune.contratti.ADESSO_POSSO
import red.filo.app.comune.contratti.AL_COMPLETO
import red.filo.app.comune.contratti.CERCA_NEL_BROWSER
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.NON_MI_COLLEGO
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.Proposta.Ordine
import red.filo.app.comune.contratti.SOSPESO
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.USA_UNA_CHIAVE
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.inLista
import red.filo.app.comune.contratti.senzaChiavi
import red.filo.app.comune.contratti.settimanaFinita
import red.filo.app.comune.contratti.spesoIlTetto

// Le frasi della tabella «Gli stati»: sotto una domanda ferma, e nella riga sopra le quattro app.

/** Sotto una domanda che non gira. Si tocca solo dove il tocco fa qualcosa. [posto]: com'è adesso, per chi non ha una chiave sua. */
internal fun sotto(a: Aperta, qui: DomandeAFilo, chiave: Chiave.Stato, posto: StatoDelPosto?): SottoIlMessaggio? {
    val motore = qui.motore
    val id = a.riga.id
    val dati = a.dati
    if (dati.fermo == Fermo.CONFERMA) {
        val chiesta = dati.conferme.firstOrNull() ?: return null
        return SottoIlMessaggio(
            chiesta.scritta,
            risposte = listOf(VoceDiMenu("Sì") { motore.decidi(id, chiesta, true) }, VoceDiMenu("No") { motore.decidi(id, chiesta, false) }),
            spiegazione = chiesta.perche,
        )
    }
    if (dati.fermo == Fermo.RETE) return SottoIlMessaggio(if (dati.risposta == null) "parte appena c'è rete" else "si è interrotta, continua appena c'è rete")
    val altrove = VoceDiMenu(CERCA_NEL_BROWSER) { qui.attrezzi.telefono.cercaSulWeb(parole(a)) }
    if (dati.fermo == Fermo.COLLEGAMENTO) {
        val ora = Instant.ofEpochMilli(a.riga.scritta).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("HH:mm"))
        return ferma("$NON_MI_COLLEGO · scritta alle $ora", VoceDiMenu("Riprova") { motore.riprova(id) }, altrove)
    }
    if (dati.fermo == Fermo.CHIAVE && chiave.tua && chiave.rifiutata) {
        return ferma(LA_CHIAVE_NON_VA, listOfNotNull(VoceDiMenu("Cambia chiave") { motore.riprova(id) }, posto?.let { VoceDiMenu(SENZA_CHIAVE) { motore.senzaChiave(id) } }))
    }
    if (dati.fermo in SENZA_POSTO || dati.fermo == Fermo.CHIAVE && posto != null) {
        val adesso = if (chiave.tua) StatoDelPosto.NonServe else posto ?: StatoDelPosto.NonServe
        return senzaPosto(a, qui, adesso, altrove)
    }
    val (successo, tocco) = cosaESuccesso(dati)
    return SottoIlMessaggio("$successo · $tocco", alTocco = { motore.riprova(id) })
}

private fun ferma(testo: String, vararg risposte: VoceDiMenu) = ferma(testo, risposte.toList())
private fun ferma(testo: String, risposte: List<VoceDiMenu>) = SottoIlMessaggio(testo, risposte, chiede = false)

/** Il motivo è quello di adesso, non quello di quando si è fermata: intanto il posto può essere arrivato, o la settimana finita. */
private fun senzaPosto(a: Aperta, qui: DomandeAFilo, posto: StatoDelPosto, altrove: VoceDiMenu): SottoIlMessaggio {
    val chiave = VoceDiMenu(USA_UNA_CHIAVE) { qui.servizi.navigazione.apri(Navigazione.PAGINA_DI_FILO) }
    fun riprova(come: String) = VoceDiMenu(come) { qui.motore.riprova(a.riga.id) }
    val (motivo, azioni) = when (posto) {
        is StatoDelPosto.NonServe, is StatoDelPosto.Dentro -> ADESSO_POSSO to listOf(riprova("Chiedi adesso"), altrove)
        is StatoDelPosto.InLista -> "$AL_COMPLETO\n${inLista(posto.posizione)}" to
            listOfNotNull(VoceDiMenu("Avvisami") { qui.chiediGliAvvisi() }.takeIf { qui.servizi.permessi.stato(Permesso.AVVISI) != StatoPermesso.DATO }, altrove)
        is StatoDelPosto.Finito -> settimanaFinita(posto.riparte, qui.attrezzi.adesso()) to listOf(altrove, chiave)
        is StatoDelPosto.Sospeso -> SOSPESO to listOf(altrove, chiave)
        is StatoDelPosto.InArrivo, is StatoDelPosto.Irraggiungibile -> ErroreModello.POSTO.frase to listOf(riprova("Riprova"), altrove)
    }
    // Un riassunto fermo a metà non deve sembrare intero.
    return ferma(if (a.dati.risposta == null) motivo else "La risposta è incompleta. $motivo", azioni)
}

/** Ciò che un browser accetta: un messaggio incollato di pagine intere non è una ricerca, e si vede già scritto nella sua barra. */
private fun parole(a: Aperta) = senzaChiavi((a.domanda.cosa as CosaNelFilo.Domanda).testo).trim().take(300)

/** Cosa si legge di una domanda ferma, e cosa fa il tocco. */
private fun cosaESuccesso(dati: Dati): Pair<String, String> = when (dati.fermo) {
    Fermo.CHIAVE -> ErroreModello.CHIAVE.frase to "Incolla"
    Fermo.CREDITI -> ErroreModello.CREDITI.frase to "Riprova"
    Fermo.TETTO -> (dati.nota ?: spesoIlTetto(dati.mese.orEmpty(), dollari(dati.tetto))) to "Riprova"
    Fermo.OCCUPATO -> "Non ci sono riuscito" to "Riprova"
    Fermo.MODELLO -> "Questo modello non c'è più" to "Scegline un altro"
    Fermo.RIFIUTO -> "A questo non rispondo" to "Prova a chiederlo in un altro modo"
    Fermo.LUNGA -> (dati.nota ?: "È troppo lungo per una domanda sola") to "Cambia la domanda"
    Fermo.TRONCA -> "si è fermata a metà" to "Continua"
    // Queste quattro sotto la domanda le scrive [sotto], con lo stato di adesso: qui sono per l'avviso.
    Fermo.LISTA -> AL_COMPLETO to "Riprova"
    Fermo.LIMITE -> ErroreModello.LIMITE.frase to "Riprova"
    Fermo.SOSPESO -> SOSPESO to "Riprova"
    Fermo.COLLEGAMENTO -> NON_MI_COLLEGO to "Riprova"
    Fermo.ALTRO, Fermo.RETE, Fermo.CONFERMA -> (dati.nota ?: ErroreModello.ALTRO.frase) to "Riprova"
}

/** Lo stesso, per chi è uscito. Senza rete niente: riparte da sola, e l'avviso è quello della risposta. */
internal fun avvisoDi(dati: Dati): String? = when (dati.fermo) {
    Fermo.RETE, Fermo.COLLEGAMENTO -> null
    Fermo.CONFERMA -> "Aspetto il tuo sì: ${dati.conferme.first().scritta}"
    Fermo.TRONCA -> "La risposta si è fermata a metà"
    else -> cosaESuccesso(dati).first
}

internal class Proposte(private val qui: DomandeAFilo) : FonteDiProposte {
    private val servizi = qui.servizi

    /** [risposta]: l'ultima data a una domanda. [pagata]: l'ultima pagata, anche di notte. */
    private class Conti(val speso: Speso, val risposta: Long, val pagata: Long)
    private class Chiavi(val stato: Chiave.Stato, val trovata: String?, val arrivataFuori: Boolean)

    override val proposte: Flow<List<Proposta>> = combine(
        qui.motore.aperte,
        combine(qui.cassa.speso(), qui.cassa.ultimiGiorni(), qui.cassa.ultimaPagata()) { speso, usati, pagata -> Conti(speso, usati.maxOfOrNull { it.ultima } ?: 0, pagata) },
        combine(qui.chiave.stato, qui.motore.chiaveTrovata, servizi.impostazioni.flusso(ARRIVATA_FUORI), ::Chiavi),
    ) { aperte, conti, chiavi ->
        // Crediti e tetto sono di chi paga da sé: col posto non dicono niente.
        val suoi = if (chiavi.stato.tua || qui.accesso == null) listOf(crediti(aperte, conti), tetto(aperte, conti) ?: quasiAlTetto(conti)) else emptyList()
        (listOf(trovata(chiavi)) + suoi + chiave(aperte, chiavi) + avvisi(chiavi)).filterNotNull()
    }

    private fun trovata(chiavi: Chiavi) = chiavi.trovata?.let { nuova ->
        Proposta(
            chiave = "chiave-nella-barra", tipo = "chiave-nella-barra", testo = "Hai incollato una chiave · Usala", ordine = Ordine.FILO_NON_RISPONDE,
            perche = "L'hai messa nella barra. Filo l'ha riconosciuta: non l'ha mandata e non l'ha scritta nel filo.",
        ) {
            qui.motore.chiaveTrovata.value = null
            qui.incollaChiave(nuova)
        }
    }

    /** Una risposta pagata dopo quel rifiuto dice che i crediti ci sono di nuovo. */
    private fun crediti(aperte: List<Aperta>, conti: Conti) = aperte.lastOrNull { it.dati.fermo == Fermo.CREDITI && it.dati.fermaDal > conti.pagata }?.let {
        Proposta(
            chiave = "crediti-${it.riga.id}", tipo = "crediti", testo = "${ErroreModello.CREDITI.frase} · Ricarica", ordine = Ordine.FILO_NON_RISPONDE,
            perche = "Le risposte si pagano ad Anthropic, e il credito della tua chiave è finito. Le domande restano nel filo e partono con un tocco.",
        ) { qui.attrezzi.telefono.apriPagina(RICARICA) }
    }

    private fun tetto(aperte: List<Aperta>, conti: Conti): Proposta? {
        val mese = qui.cassa.mese()
        val tetto = conti.speso.tetto
        val ferma = aperte.lastOrNull { it.dati.fermo == Fermo.TETTO && it.dati.mese == mese.nome && it.dati.tetto >= tetto && it.dati.fermaDal >= mese.inizio } ?: return null
        // Non è speso: la riga vale finché un'altra domanda non ha avuto risposta.
        if (!conti.speso.finito && ferma.dati.fermaDal <= conti.risposta) return null
        val (chiave, successo) = if (conti.speso.finito) "tetto" to spesoIlTetto(mese.nome, dollari(tetto)) else "tetto-${ferma.riga.id}" to "Una domanda può superare il tetto di ${mese.nome}, ${dollari(tetto)}"
        return Proposta(
            chiave = "$chiave-${mese.numero}-$tetto", tipo = "tetto", testo = "$successo · Alza", ordine = Ordine.FILO_NON_RISPONDE, scade = mese.fine,
            perche = "Filo si ferma prima di spendere più di quanto hai deciso. Le domande restano nel filo e partono con un tocco.",
        ) { servizi.navigazione.apri(TETTO_DI_SPESA) }
    }

    /** Solo per una domanda che la aspetta. Chi non ha una chiave usa il posto, e di lei non sente parlare. */
    private fun chiave(aperte: List<Aperta>, chiavi: Chiavi): Proposta? {
        val stato = chiavi.stato
        if ((stato.coda != null && !stato.rifiutata) || stato.daProvare || chiavi.trovata != null || !stato.tua && qui.accesso != null) return null
        val ferma = aperte.lastOrNull { it.dati.fermo == Fermo.CHIAVE } ?: return null
        val senza = if (qui.accesso == null) "" else " Se preferisci non averne una, sotto la domanda c'è «$SENZA_CHIAVE»."
        return Proposta(
            chiave = "chiave-${ferma.riga.id}", tipo = "chiave", testo = if (stato.coda == null) "${ErroreModello.CHIAVE.frase} · Incolla" else "$LA_CHIAVE_NON_VA · Cambia",
            ordine = Ordine.FILO_NON_RISPONDE, perche = SPIEGA_LA_CHIAVE + senza,
        ) { qui.incollaChiave() }
    }

    private fun quasiAlTetto(conti: Conti): Proposta? {
        val speso = conti.speso
        val tetto = speso.tetto * UN_DOLLARO
        if (speso.micro * 100 < tetto * 80 || speso.micro >= tetto) return null
        val mese = qui.cassa.mese()
        return Proposta(
            chiave = "quasi-al-tetto-${mese.numero}", tipo = "quasi-al-tetto", testo = "Speso ${speso.suTetto} a ${mese.nome} · Alza", ordine = Ordine.SCADE, scade = mese.fine,
            perche = "Manca poco al tetto. Quando ci arrivi Filo smette di rispondere fino al mese dopo, o finché non lo alzi.",
        ) { servizi.navigazione.apri(TETTO_DI_SPESA) }
    }

    private fun avvisi(chiavi: Chiavi): Proposta? {
        if (!chiavi.arrivataFuori || servizi.permessi.stato(Permesso.AVVISI) != StatoPermesso.MAI_CHIESTO) return null
        return Proposta(
            chiave = "avvisi", tipo = "avvisi", testo = Permesso.AVVISI.motivo, ordine = Ordine.PRIMO_AVVIO,
            perche = "Filo ha finito mentre eri in un'altra app. L'avviso non fa rumore e dice come comincia la risposta.",
        ) {
            servizi.permessi.chiedi(Permesso.AVVISI)
            servizi.impostazioni.scrivi(ARRIVATA_FUORI, false)
        }
    }
}

internal const val RICARICA = "https://platform.claude.com/spending/billing"
internal const val LA_CHIAVE_NON_VA = "La tua chiave non funziona più"
internal const val SENZA_CHIAVE = "Usa Filo senza chiave"
internal const val SPIEGA_LA_CHIAVE = "Con una chiave tua paghi tu le risposte, ad Anthropic, e non hai il limite della settimana. Si crea su platform.claude.com, nella pagina delle chiavi, e comincia con sk-ant. " +
    "Copiala e tocca qui: Filo la prova subito e la tiene cifrata su questo telefono."
