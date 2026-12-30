package red.filo.app.comune.contratti

import red.filo.app.comune.Bozza

/** Chi riempie la tabella della ricerca: app, persone, impostazioni, pagine. La ricerca legge la tabella, e chiede a [cerca]. */
interface FonteDiRicerca {
    /** Il nome della fonte: in tabella le sue righe sono solo sue. */
    val nome: String

    /** Il permesso senza il quale la fonte tace; la ricerca lo chiede quando serve, col suo motivo. */
    val permesso: Permesso? get() = null

    /** Riscrive le righe della fonte. La chiama l'area della ricerca per tenerle pronte, e la fonte da sé se qualcosa cambia. */
    suspend fun aggiorna(tabella: TabellaDiRicerca)

    /**
     * A ogni lettera, per chi ha troppe cose per la tabella e un indice suo: il filo, che cresce senza fine. Le voci sono già
     * in ordine e già quelle giuste: non si filtrano di nuovo. Risponde anche senza rete, in pochi millisecondi.
     */
    suspend fun cerca(frase: String): List<VoceDiRicerca> = emptyList()

    /** Le righe che fanno qualcosa con [contenuto], anche vuoto, dalla più vicina alla barra. Subito: si chiama a ogni lettera. */
    fun mosse(contenuto: Bozza.Contenuto): List<Mossa> = emptyList()

    /** Il menu della pressione lunga di una sua voce, se ne ha uno suo. */
    fun menu(voce: VoceDiRicerca): Menu? = null
}

interface TabellaDiRicerca {
    /** Sostituisce in un colpo tutte le righe di [fonte]: chi non c'è più sparisce, le altre fonti non si toccano. */
    suspend fun scrivi(fonte: String, voci: List<VoceDiRicerca>)

    suspend fun leggi(): List<VoceDiRicerca>

    /**
     * Insegna una parola a una voce, da chi la usa o dal modello. Resta anche quando la fonte riscrive le sue righe, e
     * aspetta la voce se ancora non c'è. Insegnata di nuovo dallo stesso, prende il peso nuovo.
     */
    suspend fun impara(fonte: String, chiave: String, parola: Parola)

    /**
     * Toglie una parola, solo quella messa da [origine]: annullarne una del modello non tocca la stessa parola insegnata
     * dall'utente.
     */
    suspend fun dimentica(fonte: String, chiave: String, testo: String, origine: Origine = Origine.MODELLO)
}

/** Una riga della tabella. [chiave] la identifica dentro la sua fonte, e non cambia da una riscrittura all'altra. */
data class VoceDiRicerca(
    val fonte: String,
    val chiave: String,
    val tipo: TipoDiVoce,
    val nome: String,
    val sottotitolo: String? = null,
    val icona: Icona? = null,
    val parole: List<Parola> = listOf(Parola(nome, Origine.NOME)),
    val peso: Double = 0.0,
    val apri: Apertura,
    /** Come per [CosaNelFilo.Gruppo]: non si copia, non si condivide e non va al modello. Solo per ciò che una fonte trova al momento. */
    val soloQui: Boolean = false,
) {
    /** Dice qual è fra tutte: è la `cosa` delle scelte fatte nella ricerca, e non cambia. */
    val id get() = idDellaVoce(fonte, chiave)
}

fun idDellaVoce(fonte: String, chiave: String) = "$fonte/$chiave"

/** In tabella c'è il nome: non si cambia più (InTestoTest). */
enum class TipoDiVoce { APP, PERSONA, CHAT, IMPOSTAZIONE, FILE, PAGINA, FILO }

/** [peso]: quanto è sicura una parola del modello, da 1 (forse) a 3 (certa). Fra due voci con la stessa parola vince la più sicura. */
data class Parola(val testo: String, val origine: Origine, val peso: Int = PESO) {
    companion object {
        const val PESO = 2
    }
}

/**
 * Da dove viene una parola a cui la voce risponde: quelle dell'utente vincono, quelle del modello si annullano. In tabella
 * c'è il nome: non si cambia più, o le parole insegnate non si leggono (InTestoTest).
 */
enum class Origine { NOME, UTENTE, MODELLO }

sealed interface Icona {
    /** [profilo]: come in `AppInstallata`. L'icona di un'app di lavoro porta il segno di Android. */
    data class App(val pacchetto: String, val attivita: String? = null, val profilo: Long? = null) : Icona
    data class Immagine(val indirizzo: String) : Icona
}

/** Come si apre una voce. È un dato e non una funzione: sta in tabella, e vale dopo un riavvio. */
sealed interface Apertura {
    data class App(val pacchetto: String, val attivita: String, val profilo: Long? = null) : Apertura {
        /** Come in `AppInstallata`. */
        val chiaveUso get() = pacchetto + diProfilo(profilo)
    }

    /** Un Intent scritto con `Intent.toUri(URI_INTENT_SCHEME)`. */
    data class Intento(val uri: String) : Apertura

    /** Una scorciatoia di un'altra app, come una sua chat: Android la apre solo se Filo è la casa. */
    data class Scorciatoia(val pacchetto: String, val id: String) : Apertura

    data class Schermata(val nome: String, val argomento: String? = null) : Apertura
}
