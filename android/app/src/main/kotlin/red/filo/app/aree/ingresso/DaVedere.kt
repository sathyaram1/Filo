package red.filo.app.aree.ingresso

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.Telefono
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.VoceDiPagina.Posto as Dove
import red.filo.app.comune.apriIlFilo
import red.filo.app.comune.contratti.ADESSO_POSSO
import red.filo.app.comune.contratti.AL_COMPLETO
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.Proposta.Ordine
import red.filo.app.comune.contratti.SOSPESO
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.comune.contratti.inLista
import red.filo.app.comune.contratti.piuSemplici
import red.filo.app.comune.contratti.quando
import red.filo.app.comune.contratti.scritto
import red.filo.app.comune.contratti.settimanaFinita

// Ciò che si legge del posto: la riga sopra le quattro app e le voci della pagina di Filo. Mai dollari, mai com'è fatto.

private const val UN_ORA = 3_600_000L
private const val SPIEGA_LA_SETTIMANA = "Filo ha un limite a settimana, e non si paga niente. Lo consumano le domande: di più quelle lunghe, quelle con foto o PDF e i modelli più precisi. Telefono e computer contano separati."
private const val SPIEGA_L_INVITO = "Chi ha Filo può averti mandato un link o un codice: fa saltare la lista d'attesa. Copialo e tocca qui, o incollalo nella barra anche con tutto il messaggio."

/** «Usato il 62% · riparte lunedì». Un numero vecchio dice di quando è, e uno che manca è un trattino. */
internal fun quantoResta(stato: StatoDelPosto, ricordo: Ricordo, adesso: Long): String = when (stato) {
    is StatoDelPosto.InArrivo -> "Sto cercando un posto per te"
    is StatoDelPosto.Irraggiungibile -> "Non riesco a collegarmi"
    is StatoDelPosto.InLista -> "In attesa di un posto · ${inLista(stato.posizione)}"
    is StatoDelPosto.Sospeso -> "Il tuo accesso è sospeso"
    is StatoDelPosto.NonServe -> "—"
    is StatoDelPosto.Dentro, is StatoDelPosto.Finito -> {
        val usato = ricordo.usatoAdesso(adesso)
        val quanto = when {
            stato is StatoDelPosto.Finito -> "Usato il 100%"
            usato == null -> "—"
            else -> "Usato il ${percento(usato)}%"
        }
        val vecchio = if (usato != null && stato is StatoDelPosto.Dentro && adesso - ricordo.letto > UN_ORA) " (${diQuando(ricordo.letto, adesso)})" else ""
        "$quanto$vecchio · riparte ${quando(fineDellaSettimana(adesso), adesso)}"
    }
}

private fun diQuando(istante: Long, adesso: Long): String {
    val zona = ZoneId.systemDefault()
    val allora = Instant.ofEpochMilli(istante).atZone(zona)
    val oggi = allora.toLocalDate() == Instant.ofEpochMilli(adesso).atZone(zona).toLocalDate()
    return allora.format(DateTimeFormatter.ofPattern(if (oggi) "'alle' HH:mm" else "EEEE", Locale.ITALIAN))
}

private fun sotto(stato: StatoDelPosto, adesso: Long): String? = when (stato) {
    is StatoDelPosto.Dentro -> stato.piuSemplici(adesso)
    is StatoDelPosto.InLista -> AL_COMPLETO
    is StatoDelPosto.Sospeso -> "Chiedi a chi ti ha dato Filo"
    else -> null
}

internal fun vociDelPosto(servizi: Servizi, posto: Posto): List<VoceDiPagina> = listOf(
    VoceDiPagina(
        Dove.MODELLO, "Questa settimana", SPIEGA_LA_SETTIMANA,
        valore = combine(posto.stato, posto.ricordo, posto.guarda) { stato, ricordo, guarda -> if (guarda) "Guardo…" else quantoResta(stato, ricordo, posto.adesso()) },
        sotto = posto.stato.map { sotto(it, posto.adesso()) },
        visibile = posto.chiaveTua.map { !it },
    ) { posto.aggiorna() },
    VoceDiPagina(
        Dove.MODELLO, "Ho un invito", SPIEGA_L_INVITO,
        visibile = posto.stato.map { it is StatoDelPosto.InLista || it is StatoDelPosto.Irraggiungibile },
    ) { posto.appunti.incolla(posto) },
)

/** L'invito fra le cose copiate, letto solo quando l'utente tocca. Se non c'è, la barra lo aspetta. */
internal class Appunti(private val servizi: Servizi, private val telefono: Telefono) {
    suspend fun incolla(posto: Posto) {
        val inviti = invitoEvidente(telefono.copiato().orEmpty(), posto.siAspetta)
        servizi.navigazione.allaBase()
        if (inviti.isEmpty()) servizi.bozza.apriLaTastiera() else posto.entra(inviti, nellaRiga = true)
    }
}

internal class ProposteDelPosto(private val servizi: Servizi, private val posto: Posto) : FonteDiProposte {
    private val impostazioni = servizi.impostazioni

    private class Adesso(val stato: StatoDelPosto, val arrivato: Boolean, val dal: Long, val notizia: Notizia?)

    override val proposte: Flow<List<Proposta>> = combine(
        combine(posto.stato, posto.ricordo, posto.notizia) { stato, r, notizia -> Adesso(stato, r.arrivato, r.dal, notizia) },
        servizi.aree.domande?.senzaRisposta ?: flowOf(emptyList()),
        posto.chiaveTua, impostazioni.flusso(DETTE), servizi.bozza.contenuto,
    ) { adesso, ferme, chiaveTua, dette, bozza ->
        val delPosto = if (chiaveTua) null else diAdesso(adesso, ferme).find { it.chiave !in dette.split(',') }
        // Al completo e sospeso dicono la stessa cosa tutte e due: se ne legge una, e letta quella lo è anche l'altra.
        val uguale = delPosto?.takeIf { it.testo == adesso.notizia?.esito?.frase }
        listOfNotNull(adesso.notizia?.let { diUnInvito(it, uguale) }, nellaBarra(bozza.allegati), delPosto.takeIf { uguale == null })
    }

    /** La prima non ancora letta è quella che si dice. */
    private fun diAdesso(a: Adesso, ferme: List<Long>): List<Proposta> {
        val ora = posto.adesso()
        val una = when (val stato = a.stato) {
            is StatoDelPosto.InLista -> delPosto("lista-${a.dal}", AL_COMPLETO, "Filo ha un numero di posti, e per ora sono tutti presi. Ricontrolla da solo e te lo dice appena ce n'è uno. App, ricerca, telefonate e sveglie funzionano lo stesso.")
            is StatoDelPosto.Finito -> delPosto("finita-${stato.riparte}", settimanaFinita(stato.riparte, ora), SPIEGA_LA_SETTIMANA, scade = stato.riparte)
            is StatoDelPosto.Sospeso -> delPosto("sospeso-${a.dal}", SOSPESO, "L'ha deciso chi gestisce Filo. App, ricerca, telefonate e sveglie funzionano lo stesso.")
            is StatoDelPosto.Dentro -> return listOfNotNull(
                if (a.arrivato || ferme.isNotEmpty()) arrivato(a, ferme) else null,
                stato.piuSemplici(ora)?.let {
                    val perche = if (stato.frenata) "Adesso Filo lo usano in tanti, e per bastare a tutti usa" else "Quando resta poco Filo usa"
                    delPosto("leggera-${stato.riparte}", it, "$perche un modello che consuma meno, e ferma ciò che non hai chiesto tu.", Ordine.SCADE, stato.riparte)
                },
            )
            is StatoDelPosto.InArrivo, is StatoDelPosto.Irraggiungibile, is StatoDelPosto.NonServe -> null
        }
        return listOfNotNull(una)
    }

    /** Toccata è letta, come mandata via: porta dove si vede tutto, e in casa non torna. */
    private fun delPosto(chiave: String, testo: String, perche: String, ordine: Ordine = Ordine.FILO_NON_RISPONDE, scade: Long? = null) =
        Proposta(chiave, tipo = "posto-${chiave.substringBefore('-')}", testo = testo, perche = perche, ordine = ordine, scade = scade) {
            detta(chiave)
            servizi.navigazione.apri(Navigazione.PAGINA_DI_FILO)
        }

    private fun arrivato(a: Adesso, ferme: List<Long>): Proposta {
        val chiave = "arrivato-${ferme.firstOrNull() ?: a.dal}"
        fun letta() { posto.arrivoLetto(); detta(chiave) }
        val perche = if (ferme.isEmpty()) "Aspettavi un posto, ed è arrivato." else "Avevi scritto qualcosa quando Filo non poteva rispondere. Non è partita da sola: magari non ti serve più."
        return Proposta(chiave, tipo = "posto-arrivato", testo = ADESSO_POSSO, perche = perche, ordine = Ordine.FILO_NON_RISPONDE, alVia = { letta() }) {
            letta()
            ferme.firstOrNull()?.let(servizi::apriIlFilo) ?: servizi.bozza.apriLaTastiera()
        }
    }

    private fun detta(chiave: String) {
        // Le ultime bastano: una notizia vecchia non può tornare con lo stesso nome.
        impostazioni.scrivi(DETTE, (impostazioni.leggi(DETTE).split(',') + chiave).filter { it.isNotEmpty() }.distinct().takeLast(12).joinToString(","))
    }

    private fun diUnInvito(notizia: Notizia, uguale: Proposta?): Proposta {
        fun letta() {
            uguale?.let { detta(it.chiave) }
            posto.notizia.compareAndSet(notizia, null)
        }
        val esito = notizia.esito
        val (azione, tocco) = when (esito) {
            EsitoInvito.NON_VALE_PIU, EsitoInvito.NON_LO_CONOSCO -> "Incolla un altro invito" to suspend { posto.appunti.incolla(posto) }
            EsitoInvito.C_E_UNA_CHIAVE, EsitoInvito.RESTA_LA_CHIAVE -> USA_L_INVITO to suspend {
                posto.entra(notizia.inviti, nellaRiga = true, alPostoDellaChiave = true)
                Unit
            }
            EsitoInvito.DENTRO, EsitoInvito.GIA_DENTRO -> null to suspend { servizi.bozza.apriLaTastiera() }
            EsitoInvito.IN_LISTA, EsitoInvito.SOSPESO, EsitoInvito.SENZA_RETE -> null to suspend { servizi.navigazione.apri(Navigazione.PAGINA_DI_FILO) }
        }
        val testo = listOfNotNull(esito.frase, azione).joinToString(" · ")
        return Proposta(
            "invito-$esito", tipo = "posto-invito", testo = testo, perche = SPIEGA_L_INVITO, ordine = Ordine.ADESSO, menu = Menu(testo, SPIEGA_L_INVITO), alVia = { letta() },
        ) { letta(); tocco() }
    }

    /** Un messaggio condiviso con Filo, o incollato fra le cose della domanda, che porta un invito. */
    private fun nellaBarra(allegati: List<Allegato>): Proposta? {
        fun inviti(di: Allegato) = if (di is Allegato.Testo || di is Allegato.Link) invitoEvidente(di.scritto, posto.siAspetta) else emptyList()
        val suoi = allegati.filter { inviti(it).isNotEmpty() }.ifEmpty { return null }
        val trovati = suoi.flatMap(::inviti).distinct().take(5)
        return Proposta("invito-nella-barra", tipo = "posto-invito-barra", testo = ENTRA, perche = SPIEGA_L_INVITO, ordine = Ordine.ADESSO, nellaBarra = true) {
            val trovati = suoi.flatMap(::inviti).distinct().take(5)
            servizi.bozza.togli(suoi)
            posto.entra(trovati, nellaRiga = true)
        }
    }
}
