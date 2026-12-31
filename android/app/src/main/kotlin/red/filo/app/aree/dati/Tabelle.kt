package red.filo.app.aree.dati

import red.filo.app.comune.archivio.RigaBuco
import red.filo.app.comune.archivio.RigaCodice
import red.filo.app.comune.archivio.RigaFonte
import red.filo.app.comune.archivio.RigaImparata
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Origine

/** Come una colonna si scrive nel file. In [COM_E] un numero resta un numero e un testo un testo. */
internal enum class Forma { COM_E, DATA, SI_NO, JSON }

internal class Colonna(
    val nome: String,
    /** La legge chi apre il file sul computer. */
    val descrizione: String,
    val forma: Forma = Forma.COM_E,
    val ammessi: List<String>? = null,
    /** Vuota sul telefono e piena nel file: la stessa cosa si completa invece di restare com'è. */
    val siCompleta: Boolean = false,
    /** La tabella di cui porta l'id. */
    val puntaA: String? = null,
    /** Lo stesso, per gli id scritti dentro un JSON: dove stanno, e di quale tabella sono. */
    val dentroPuntaA: Map<String, String> = emptyMap(),
)

/**
 * Una tabella nel file dei dati. Chi ne aggiunge una all'archivio la dichiara qui, o la mette in [FUORI_DAL_FILE] col
 * motivo: sentinella CopiaTest. Una colonna non detta esce lo stesso, com'è nell'archivio.
 */
internal class Tabella(
    val nome: String,
    val una: String,
    val tante: String,
    val descrizione: String,
    /**
     * Ciò che dice che due righe sono la stessa cosa, su telefoni diversi: gli id no, ripartono da uno. Un testo scritto a
     * mano nemmeno, nel file può essere cambiato: ci si toglie una chiave, e la riga non ritroverebbe più sé stessa.
     */
    val chiave: List<String>,
    /** Se nell'archivio due righe con la stessa chiave non possono stare insieme. */
    val chiaveUnica: Boolean = false,
    val colonne: List<Colonna>,
    /** La colonna con l'ora della riga. */
    val momento: String? = "quando",
    /** Le righe che escono, se non tutte. */
    val soloDove: String = "1",
    /** Se accanto a `pacchetto` si scrive anche il nome dell'app. */
    val conNomeApp: Boolean = false,
) {
    val file = "$nome.jsonl"
    fun quante(numero: Long) = if (numero == 1L) "1 $una" else "${numero.scritto()} $tante"

    /** [soloDove], con le colonne di quell'archivio: in uno di prima ciò che esclude una riga può non esserci ancora. */
    fun escono(vere: List<ColonnaVera>) =
        if (colonne.any { c -> vere.none { it.nome == c.nome } && Regex("\\b${c.nome}\\b") in soloDove }) "1" else soloDove
}

private const val ID = "numero della riga in questa tabella"
private const val PACCHETTO = "identificativo dell'app, lo stesso in notifiche e uso_app"

internal const val NOTIFICHE = "notifiche"
internal const val EVENTI = "eventi"
internal const val FRASI = "frasi_in_attesa"

/** Chi è puntato da un'altra tabella sta prima di lei: al rientro i suoi id nuovi servono già. */
internal val TABELLE: List<Tabella> = listOf(
    Tabella(
        EVENTI, "riga del filo", "righe del filo", "Il filo: domande, risposte, azioni e note.", listOf("quando", "tipo"),
        colonne = listOf(
            Colonna("id", ID),
            Colonna("quando", "ora in cui è stata scritta", Forma.DATA),
            Colonna("tipo", "domanda, risposta, azione, gruppo o nota"),
            Colonna("testo", "ciò che si legge nel filo"),
            Colonna(
                "dati", "il resto: allegati, errori, come si annulla", Forma.JSON,
                // La domanda a cui una riga risponde, e la frase in attesa che un tocco fa al posto della domanda: è sempre la prima parola.
                dentroPuntaA = mapOf("$.domanda" to EVENTI, "$.seguiti[0].frase" to FRASI),
            ),
        ),
    ),
    Tabella(
        NOTIFICHE, "notifica", "notifiche", "Le notifiche arrivate. Codici di accesso e banche sono già coperti.", listOf("chiave", "quando", "pacchetto"),
        colonne = listOf(
            Colonna("id", ID),
            Colonna("chiave", "impronta di quella che le dà Android; la stessa se la notifica viene aggiornata"),
            Colonna("pacchetto", PACCHETTO),
            Colonna("canale", "categoria scelta dall'app"),
            Colonna("conversazione", "chat o gruppo"),
            Colonna("mittente", "chi ha scritto"),
            Colonna("titolo", "titolo della notifica"),
            Colonna("testo", "testo intero della notifica"),
            Colonna("coperta", "vero se il testo è stato coperto", Forma.SI_NO),
            Colonna("quando", "ora di arrivo", Forma.DATA),
            Colonna("apertaIl", "ora in cui è stata aperta, vuota se mai", Forma.DATA, siCompleta = true),
            Colonna("toltaIl", "ora in cui è stata tolta dalla tendina, vuota se non si sa", Forma.DATA, siCompleta = true),
            Colonna("esito", "cosa ne ha fatto Filo: SUONA, SENZA_SUONO, DA_PARTE", ammessi = RigaNotifica.Esito.entries.map { it.name }, siCompleta = true),
            Colonna("giudizio", "l'etichetta di chi usa il telefono: DOVEVA_SUONARE, NON_DOVEVA_SUONARE", ammessi = RigaNotifica.Giudizio.entries.map { it.name }, siCompleta = true),
            Colonna("app", "nome dell'app quando la notifica è arrivata", siCompleta = true),
            Colonna("giorno", "giorno di arrivo, dov'era il telefono"),
            Colonna("suonata", "vero se il telefono ha suonato, vuota se non si sa", Forma.SI_NO, siCompleta = true),
            Colonna("fine", "come è sparita dalla tendina: APERTA, TOLTA, TOLTA_DALL_APP, NON_SI_SA", ammessi = RigaNotifica.Fine.entries.map { it.name }, siCompleta = true),
            Colonna("riservata", "se è di quelle di cui non si scrive il testo: BANCA, PAGAMENTI, SALUTE", ammessi = RigaNotifica.Riservata.entries.map { it.name }),
            Colonna("nascosta", "vero se è stata tolta: quelle tolte non escono", Forma.SI_NO),
            Colonna("perche", "perché Filo ha deciso così", siCompleta = true),
            Colonna("aspetta", "vero se qualcuno aspetta una risposta, vuota se nessuno l'ha giudicata", Forma.SI_NO, siCompleta = true),
            Colonna("frase", "cosa dice, in breve", siCompleta = true),
            Colonna("rispostaIl", "ora della risposta scritta da chi usa il telefono, vuota se l'app non ne mostra", Forma.DATA, siCompleta = true),
        ),
        // Di ciò che l'utente ha tolto il testo resta scritto finché può rimetterlo: in un file non ci deve finire.
        soloDove = "nascosta = 0",
        conNomeApp = true,
    ),
    Tabella(
        "uso_app", "apertura di un'app", "aperture di app", "Ogni volta che un'app è stata aperta.", listOf("pacchetto", "quando"), chiaveUnica = true,
        colonne = listOf(
            Colonna("id", ID),
            Colonna("pacchetto", PACCHETTO),
            Colonna("quando", "ora di apertura", Forma.DATA),
            Colonna("durata", "per quanti millesimi di secondo è rimasta aperta", siCompleta = true),
            Colonna("prima", "l'app chiusa appena prima", siCompleta = true),
            Colonna("cuffie", "vero se c'erano le cuffie", Forma.SI_NO, siCompleta = true),
            Colonna("fraLeQuattro", "vero se era fra le quattro app in casa", Forma.SI_NO, siCompleta = true),
            Colonna("fraLeOtto", "vero se lo sarebbe stata con otto posti", Forma.SI_NO, siCompleta = true),
            Colonna("daFilo", "vero se l'ha aperta Filo", Forma.SI_NO),
        ),
        conNomeApp = true,
    ),
    Tabella(
        "parole", "parola imparata", "parole imparate", "Le parole che Filo ha imparato, e la voce che trovano.",
        listOf("fonte", "chiave", "testo", "origine"), chiaveUnica = true,
        colonne = listOf(
            Colonna("fonte", "da dove viene la voce: app, persone, impostazioni"),
            Colonna("chiave", "la voce a cui porta"),
            Colonna("testo", "la parola"),
            Colonna("origine", "chi l'ha insegnata: UTENTE o MODELLO", ammessi = listOf(Origine.UTENTE.name, Origine.MODELLO.name)),
            Colonna("peso", "quanto è sicura, da 1 a 3"),
        ),
        momento = null,
        // Le altre sono i nomi delle voci: le riscrive la loro fonte.
        soloDove = "origine <> '${Origine.NOME.name}'",
    ),
    Tabella(
        "scelte", "scelta", "scelte", "Cosa è stato scelto, e da cui Filo impara.", listOf("quando", "dove", "scelta", "cosa"),
        colonne = listOf(
            Colonna("id", ID),
            Colonna("quando", "ora della scelta", Forma.DATA),
            Colonna("dove", "in quale posto di Filo", ammessi = RigaScelta.Dove.entries.map { it.name }),
            Colonna("scelta", "il gesto: APERTA, SBAGLIATA, RIFIUTATA, TIENILA, ESCLUSA", ammessi = RigaScelta.Gesto.entries.map { it.name }),
            Colonna("cosa", "la cosa scelta"),
            Colonna("tipo", "il tipo di proposta, se era una proposta"),
            Colonna("frase", "cosa c'era scritto nella barra"),
        ),
    ),
    Tabella(
        FRASI, "frase in attesa", "frasi in attesa", "Le frasi scritte e non ancora partite.", listOf("scritta"),
        colonne = listOf(
            Colonna("id", ID),
            Colonna("testo", "la frase"),
            Colonna("allegati", "le cose allegate", Forma.JSON),
            Colonna("scritta", "ora in cui è stata scritta", Forma.DATA),
            Colonna("evento", "l'id della sua domanda in eventi", puntaA = EVENTI),
            Colonna("perche", "cosa l'ha fermata", ammessi = ErroreModello.entries.map { it.name }),
            Colonna("dati", "dove è arrivata la sua risposta", Forma.JSON, dentroPuntaA = mapOf("$.risposta" to EVENTI)),
        ),
        momento = "scritta",
    ),
    Tabella(
        "spesa", "richiesta pagata", "richieste pagate", "Una riga per ogni richiesta a un modello.",
        listOf("quando", "modello", "perche", "ingresso", "uscita", "microdollari"),
        colonne = listOf(
            Colonna("id", ID),
            Colonna("quando", "ora della richiesta", Forma.DATA),
            Colonna("modello", "il modello che ha risposto"),
            Colonna("perche", "la parte di Filo che l'ha chiesta"),
            Colonna("ingresso", "token mandati"),
            Colonna("uscita", "token ricevuti"),
            Colonna("microdollari", "costo in milionesimi di dollaro"),
        ),
    ),
    Tabella(
        "giorni_notifiche", "giorno di notifiche", "giorni di notifiche", "La riga del filo che tiene insieme le notifiche di un giorno.",
        listOf("giorno"), chiaveUnica = true,
        colonne = listOf(
            Colonna("giorno", "il giorno"),
            Colonna("evento", "l'id della sua riga in eventi", puntaA = EVENTI),
            Colonna("quando", "l'ora di quella riga", Forma.DATA),
            Colonna("titolo", "ciò che c'è scritto"),
        ),
        // Senza la sua riga del filo non rientrerebbe, e con lei si fermerebbe tutta la copia.
        soloDove = "evento IN (SELECT id FROM eventi)",
    ),
    Tabella(
        "fonti_notifiche", "regola sulle notifiche", "regole sulle notifiche", "A chi Filo ha tolto il suono, e cosa ne ha detto chi usa il telefono.",
        listOf("chiave"), chiaveUnica = true,
        colonne = listOf(
            Colonna("id", ID),
            Colonna("chiave", "genere, app e nome insieme"),
            Colonna("genere", "cos'è: PERSONA, CHAT, CANALE (un tipo di notifica dell'app), APP", ammessi = RigaFonte.Genere.entries.map { it.name }),
            Colonna("pacchetto", PACCHETTO),
            Colonna("app", "nome dell'app"),
            Colonna("nome", "come si chiama"),
            Colonna("zittitaIl", "quando Filo le ha tolto il suono, vuota se mai", Forma.DATA),
            Colonna("perche", "perché gliel'ha tolto"),
            Colonna("regola", "cosa ha detto chi usa il telefono: SEMPRE, MAI, SE, RIMESSA, FUORI", ammessi = RigaFonte.Regola.entries.map { it.name }),
            Colonna("parole", "la condizione, con parole sue"),
            Colonna("scade", "fin quando vale quella regola, vuota se non finisce", Forma.DATA),
            Colonna("cambiata", "ora dell'ultimo cambio", Forma.DATA),
        ),
        momento = "cambiata",
    ),
    Tabella(
        "buchi_ascolto", "periodo senza notifiche", "periodi senza notifiche", "Quando Filo non ha visto le notifiche.", listOf("da", "causa"),
        colonne = listOf(
            Colonna("id", ID),
            Colonna("da", "l'inizio", Forma.DATA),
            Colonna("a", "la fine", Forma.DATA),
            Colonna("causa", "perché: SPENTO, PERMESSO, TELEFONO_SPENTO, CHIUSO, NON_SI_SA", ammessi = RigaBuco.Causa.entries.map { it.name }),
        ),
        momento = "da",
        // Uno ancora aperto è di questo telefono: su un altro sembrerebbe che anche lì Filo non veda le notifiche.
        soloDove = "a IS NOT NULL",
    ),
    Tabella(
        "codici_letti", "codice QR letto", "codici QR letti", "I codici QR letti. Le password delle reti non ci sono.", listOf("quando", "da"),
        colonne = listOf(
            Colonna("id", ID),
            Colonna("quando", "ora in cui è stato letto", Forma.DATA),
            Colonna("giorno", "il giorno, dov'era il telefono"),
            Colonna("da", "da dove: FOTOCAMERA, SCHERMATA, FOTO", ammessi = RigaCodice.Da.entries.map { it.name }),
            Colonna("testo", "ciò che c'era scritto"),
            Colonna("fatto", "cosa ne ha fatto il tocco: APERTO, PREPARATO, COPIATO, vuota se niente", ammessi = RigaCodice.Fatto.entries.map { it.name }, siCompleta = true),
        ),
    ),
    Tabella(
        "giorni_qr", "giorno di codici QR", "giorni di codici QR", "Quanto è stata accesa la fotocamera ogni giorno, e la riga del filo coi codici di quel giorno.",
        listOf("giorno"), chiaveUnica = true,
        colonne = listOf(
            Colonna("giorno", "il giorno"),
            Colonna("accensioni", "quante volte si è accesa la fotocamera"),
            Colonna("conQr", "quante di quelle hanno trovato un codice"),
            Colonna("millis", "per quanti millesimi di secondo è rimasta accesa"),
            Colonna("evento", "l'id della sua riga in eventi", puntaA = EVENTI),
        ),
        momento = null,
    ),
    Tabella(
        "pagine", "pagina web", "pagine web", "Le pagine web aperte in Filo. Di posta, banche, sanità ed enti pubblici ci sono solo titolo e indirizzo.",
        listOf("quando", "indirizzo"),
        colonne = listOf(
            Colonna("id", ID),
            Colonna("quando", "l'ultima volta che è stata davanti", Forma.DATA),
            Colonna("giorno", "il giorno, dov'era il telefono"),
            Colonna("indirizzo", "l'indirizzo intero"),
            Colonna("sito", "di chi è"),
            Colonna("titolo", "il titolo"),
            Colonna("testo", "ciò che c'era scritto"),
            Colonna("punto", "dove si stava leggendo"),
            Colonna("storia", "le pagine a cui porta indietro"),
            Colonna("delicata", "vero se è di quelle di cui non si tiene il testo", Forma.SI_NO),
        ),
    ),
    Tabella(
        "giorni_pagine", "giorno di pagine web", "giorni di pagine web", "La riga del filo che tiene insieme le pagine di un giorno.",
        listOf("giorno"), chiaveUnica = true,
        colonne = listOf(
            Colonna("giorno", "il giorno"),
            Colonna("evento", "l'id della sua riga in eventi", puntaA = EVENTI),
        ),
        momento = null,
    ),
    Tabella(
        "imparate", "cosa imparata di notte", "cose imparate di notte", "Ciò che Filo ha imparato di notte, anche se poi è stato annullato.",
        listOf("argomento", "fonte", "chiave", "testo"), chiaveUnica = true,
        colonne = listOf(
            Colonna("argomento", "da quale rilettura viene: ricerche o notifiche"),
            Colonna("fonte", "da dove viene la voce: app, persone, impostazioni"),
            Colonna("chiave", "la voce a cui porta la parola, o ciò che era stato corretto"),
            Colonna("testo", "la parola, o la preferenza"),
            Colonna("nome", "il nome di ciò che trova"),
            Colonna("notte", "il giorno in cui è finita la notte"),
            Colonna("quando", "ora in cui è stata imparata", Forma.DATA),
            Colonna("peso", "quanto è sicura, da 1 a 3"),
            Colonna("pesoPrima", "quanto lo era prima, vuota se era nuova"),
            Colonna("cercata", "la ricerca che non aveva trovato niente"),
            Colonna("perche", "perché Filo l'ha aggiunta"),
            Colonna("suona", "per una preferenza: vero se fa suonare, falso se fa tacere", Forma.SI_NO),
            Colonna("annullata", "vero se è stata annullata", Forma.SI_NO),
            Colonna("annullataCon", "se annullata: DA_SOLA, con tutta LA_SUA_APP o con tutta LA_NOTTE", ammessi = RigaImparata.Con.entries.map { it.name }),
        ),
    ),
    Tabella(
        "rilette", "cosa già riletta", "cose già rilette", "Ciò che Filo ha già riletto di notte: non lo rilegge e non lo ripaga.",
        listOf("argomento", "cosa"), chiaveUnica = true,
        colonne = listOf(
            Colonna("argomento", "quale rilettura: ricerche o notifiche"),
            Colonna("cosa", "le ricerche, un'app, una correzione, o l'ultima risposta andata male"),
            Colonna("fino", "fin dove è arrivata, o quando", Forma.DATA),
        ),
        momento = null,
    ),
    Tabella(
        "notti", "notte di rilettura", "notti di rilettura", "Le notti in cui Filo ha riletto le ricerche, e la loro riga nel filo.",
        listOf("giorno"), chiaveUnica = true,
        colonne = listOf(
            Colonna("giorno", "il giorno in cui è finita la notte"),
            Colonna("da", "quando è cominciata", Forma.DATA),
            Colonna("evento", "l'id della sua riga in eventi", puntaA = EVENTI),
            Colonna("finita", "vero se non restava altro da rileggere", Forma.SI_NO),
            Colonna("ricerche", "quante ricerche ha riletto"),
            Colonna("app", "per quante app ha cercato le parole"),
            Colonna("correzioni", "quante correzioni sulle notifiche ha riletto"),
        ),
        momento = "da",
    ),
    Tabella(
        "impegni", "impegno", "impegni", "Gli impegni trovati nei messaggi e i promemoria messi da te.",
        listOf("chiave"), chiaveUnica = true,
        colonne = listOf(
            Colonna("chiave", "il nome della riga, che resta lo stesso su ogni telefono"),
            Colonna("cosa", "di cosa si tratta"),
            Colonna("quando", "l'ora dell'impegno", Forma.DATA),
            Colonna("luogo", "l'indirizzo o il posto, se c'era"),
            Colonna("parole", "come il messaggio diceva l'ora, se non era un numero"),
            Colonna("dedotta", "vero se l'ora o il giorno li ha ricavati Filo", Forma.SI_NO),
            Colonna("altre", "le altre ore, o l'altro giorno, che poteva voler dire"),
            Colonna("zona", "l'altro fuso nominato dal messaggio"),
            Colonna("fonti", "i messaggi da cui viene: chiave e ora della loro notifica", Forma.JSON),
            Colonna("chat", "le conversazioni da cui viene, una per riga"),
            Colonna("prima", "l'ora che aveva prima di essere spostato", Forma.DATA),
            Colonna("suona", "quando avvisare; vuota se è solo una proposta", Forma.DATA),
            Colonna("suonato", "quando l'avviso è suonato", Forma.DATA),
            Colonna("nuovo", "l'ora nuova detta da un messaggio, ancora da accettare", Forma.DATA),
            Colonna("saltato", "vero se un messaggio l'ha disdetto", Forma.SI_NO),
            Colonna("via", "vero se non ne vuoi il promemoria", Forma.SI_NO),
            Colonna("evento", "l'id della sua riga in eventi", puntaA = EVENTI),
        ),
    ),
)

/** Le tabelle che non entrano nel file, ognuna col motivo. «Cancella tutto» le toglie comunque, col resto dell'archivio. */
internal val FUORI_DAL_FILE = mapOf(
    "voci_di_ricerca" to "la riscrivono le sue fonti da ciò che c'è sul telefono: app, persone, impostazioni",
    "testi_dei_file" to "le prime righe dei documenti di questo telefono: si rileggono da lì",
    "campi_a_meta" to "ciò che si era scritto in un modulo e non inviato: dura una settimana e serve solo qui",
    "tempi_ascolto" to "misura quanto ci mette questo telefono: sommata a quella di un altro non direbbe niente",
    "risposte_pronte" to "rispondono alle notifiche che questo telefono ha adesso: quelle mandate stanno già nel filo",
)
