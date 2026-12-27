package red.filo.app.aree.file

import java.time.LocalDate
import red.filo.app.comune.normalizza

// Cosa vuol dire una frase che cerca un file. Decide il codice e non un modello: la risposta serve entro un decimo di secondo
// da ogni lettera, anche senza rete, e di ciò che si cerca non deve uscire niente. Se qui non si capisce resta «Chiedi a Filo».

internal enum class Genere { FOTO, VIDEO, AUDIO, PDF, DOCUMENTO, ALTRO }

/** Che cosa si cerca, e come si dice. [dentro]: dove non si sa cercare. */
internal enum class Cercato(val uno: String, val tanti: String, val femminile: Boolean, val generi: Set<Genere>, val dentro: String?, vararg val parole: String) {
    FOTO("foto", "foto", true, setOf(Genere.FOTO), "le foto", "foto", "fotografia", "fotografie", "immagine", "immagini", "selfie", "photo", "photos"),
    SCREENSHOT("screenshot", "screenshot", false, setOf(Genere.FOTO), "gli screenshot", "screenshot", "screenshots", "screen", "schermata", "schermate"),
    VIDEO("video", "video", false, setOf(Genere.VIDEO), "i video", "video", "filmato", "filmati", "filmino", "filmini"),
    AUDIO("audio", "audio", false, setOf(Genere.AUDIO), "gli audio", "audio", "vocale", "vocali", "registrazione", "registrazioni"),
    PDF("PDF", "PDF", false, setOf(Genere.PDF), null, "pdf"),
    DOCUMENTO("documento", "documenti", false, setOf(Genere.PDF, Genere.DOCUMENTO), null, "documento", "documenti", "doc", "docx", "scansione", "scansioni"),
    FILE("file", "file", false, Genere.entries.toSet(), null, "file", "files", "allegato", "allegati"),
}

/**
 * [parole]: ciò che resta da trovare nei nomi e nei testi. [da]: l'app o la cartella che l'ha salvato, come in [Provenienza].
 * [chiedeAltro]: vuole che Filo faccia qualcosa, e Invio non apre un file.
 */
internal class Frase(
    val cercato: Cercato?,
    val quando: Quando?,
    val da: String?,
    val parole: List<String>,
    val seNeParla: Boolean,
    val chiedeAltro: Boolean,
    val lUltimo: Boolean = false,
    val dallaPosta: Boolean = false,
    /** L'ultima parola si sta ancora scrivendo. */
    val aMeta: Boolean = false,
) {
    /** Nomi di carte («bolletta»): dicono che si parla di file, e possono non esserci scritti dentro. */
    fun carta(parola: String) = parola in CARTE

    /** «PDF di ieri», «foto di sabato da WhatsApp». */
    fun descritta(uno: Boolean = false): String {
        val cosa = cercato ?: if (parole.any(::carta)) Cercato.DOCUMENTO else Cercato.FILE
        val nome = if (uno) cosa.uno else cosa.tanti
        val scaricati = if (da != Provenienza.SCARICATI) null else if (cosa.femminile) (if (uno) "scaricata" else "scaricate") else if (uno) "scaricato" else "scaricati"
        val app = when (da) {
            null, Provenienza.SCARICATI -> null
            Provenienza.FOTOCAMERA -> "della fotocamera"
            else -> "da $da"
        }
        return listOfNotNull(nome, scaricati, quando?.detto, app).joinToString(" ")
    }
}

private val CARTE = setOf(
    "bolletta", "bollette", "fattura", "fatture", "ricevuta", "ricevute", "scontrino", "scontrini", "contratto", "contratti", "preventivo", "preventivi", "referto", "referti",
    "curriculum", "cv", "certificato", "certificati", "dispensa", "dispense", "verbale", "verbali", "modulo", "moduli", "tesi", "consuntivo", "consuntivi", "cedolino", "cedolini",
    "polizza", "polizze", "visura", "visure", "rogito", "delega", "deleghe", "bilancio", "bilanci",
)

/** Parole vere a una lettera da una di quelle: non sono un errore. */
private val EQUIVOCI = setOf("contatti", "contatto", "contato", "contati")

/** Le sviste sulle parole corte, che a contare gli errori somiglierebbero a troppe altre. */
private val CORTE = mapOf("pfd" to "pdf", "dpf" to "pdf", "ppdf" to "pdf", "pdff" to "pdf", "ftoo" to "foto", "fotto" to "foto", "footo" to "foto", "fto" to "foto", "vdeo" to "video", "viedo" to "video")

private val AZIONI = setOf(
    "manda", "mandami", "mandalo", "mandala", "mandale", "mandali", "mandare", "invia", "inviala", "invialo", "inviare", "spedisci", "condividi", "condividere", "gira", "giralo", "girala", "inoltra",
    "cancella", "elimina", "butta", "leggi", "leggimi", "riassumi", "riassumimi", "riassumilo", "spiega", "spiegami", "stampa", "traduci", "copia", "modifica", "rinomina", "sposta", "crea", "scrivi",
    "confronta", "estrai", "dimmi", "ricordami", "chiedi", "chiama", "allega", "rispondi", "paga", "metti", "imposta", "aggiungi", "carica", "scarica", "ordina", "unisci", "converti", "fai", "fare",
)

/** Una frase che comincia così è una domanda, anche se dentro c'è «video» o «foto». */
private val DOMANDE = setOf("come", "perche", "che", "cosa", "cos", "chi", "qual", "quale", "quali")

private val ULTIMO = setOf("ultimo", "ultima", "ultimi", "ultime")
private val QUELLI = setOf("quello", "quella", "quelli", "quelle")
private val SCARICATO = setOf("scaricato", "scaricata", "scaricati", "scaricate", "download", "downloads")
private val DELLA_FOTOCAMERA = setOf("scattato", "scattata", "scattati", "scattate", "fotocamera")
private val POSTA = setOf("posta", "mail", "email", "gmail", "outlook")

private val VUOTE = ULTIMO + QUELLI + setOf(
    "il", "lo", "la", "gli", "le", "un", "uno", "una", "di", "del", "dello", "della", "dei", "degli", "delle", "da", "dal", "dallo", "dalla", "dai", "dagli", "dalle", "al", "allo", "alla", "ai", "agli", "alle",
    "in", "nel", "nello", "nella", "nei", "negli", "nelle", "su", "sul", "sulla", "con", "per", "tra", "fra", "ed", "od", "che", "mi", "ti", "ci", "si", "ha", "ho", "hai", "hanno", "era", "erano", "sono", "sta", "stanno",
    "mio", "mia", "miei", "mie", "questo", "questa", "questi", "queste", "tutti", "tutte", "tutto", "trova", "trovami", "cerca", "cercami", "mostra", "mostrami", "vedere", "vedi", "apri", "aprimi", "voglio", "vorrei",
    "dove", "dov", "recente", "recenti", "nuovo", "nuova", "nuovi", "nuove", "arrivato", "arrivata", "arrivati", "arrivate", "ricevuto", "ricevuti", "salvato", "salvata", "salvati", "salvate",
    "fatto", "fatta", "fatti", "fatte", "mandato", "mandata", "mandati", "mandate", "preso", "presa", "telefono", "cartella", "fammi", "altro", "altra", "scorso", "scorsa",
)

/** Oltre, è un messaggio per Filo e non il nome di un file. */
private const val PAROLE_DI_UNA_RICERCA = 14
private const val TESTO_LUNGO = 200

/** [app]: da chi sono arrivati i file di questo telefono, con le maiuscole con cui si mostrano. */
internal fun capisci(testo: String, oggi: LocalDate, app: Collection<String> = emptyList()): Frase {
    val niente = Frase(null, null, null, emptyList(), seNeParla = false, chiedeAltro = false)
    if (testo.isBlank() || testo.length > TESTO_LUNGO) return niente
    val (senzaData, data) = dataScritta(testo, oggi)
    val parole = normalizza(senzaData).split(' ').filter { it.isNotEmpty() }.toMutableList()
    if (parole.size > PAROLE_DI_UNA_RICERCA) return niente
    val tutte = parole.toList()
    val aMeta = testo.last().isLetter()

    val cercato = Cercato.entries.firstNotNullOfOrNull { c -> c.takeIf { parole.any { p -> p in c.parole || CORTE[p] in c.parole } } }
        ?: parole.firstNotNullOfOrNull { p -> Cercato.entries.find { svista(p, it.parole.asList()) != null } }
    val nominato = parole.firstOrNull { p -> cercato != null && (p in cercato.parole || CORTE[p] in cercato.parole || svista(p, cercato.parole.asList()) != null) }
    nominato?.let(parole::remove)
    // «La foto ricevuta ieri» non cerca una ricevuta.
    if (cercato != null) parole.remove("ricevuta")
    for (i in parole.indices) if (parole[i] !in CARTE && parole[i] !in EQUIVOCI) svista(parole[i], CARTE)?.let { parole[i] = it }
    val siSa = cercato != null || parole.any { it in CARTE }

    val quando = data ?: quandoDetto(parole, oggi) { scritta, giuste ->
        scritta.takeIf { it in giuste } ?: svista(scritta, giuste)
            ?: giuste.filter { it.startsWith(scritta) }.distinctBy { it.dropLast(1) }.singleOrNull().takeIf { aMeta && siSa && scritta.length >= 3 && scritta == tutte.last() && scritta !in VUOTE }
    }
    val chiede = parole.any { it in AZIONI } || '?' in testo || tutte.first() in setOf("quanto", "quanta", "quanti", "quante", "quando")
    // «Manda foto bagno a Ferri»: Ferri è a chi, non cosa.
    if (parole.any { it in AZIONI }) parole.indexOfLast { it == "a" || it == "ad" }.takeIf { it > 0 }?.let { da -> while (parole.size > da) parole.removeAt(da) }

    val quelli = parole.any { it in QUELLI }
    val scaricato = parole.any { it in SCARICATO }
    val da = when {
        scaricato -> Provenienza.SCARICATI
        cercato == null && !quelli && quando == null -> null
        parole.any { it in DELLA_FOTOCAMERA } -> Provenienza.FOTOCAMERA
        else -> parole.firstNotNullOfOrNull { p -> Provenienza.chiamata(p, app, inizio = aMeta && siSa && p == tutte.last()) }
    }
    if (da != null) parole.removeAll { it in SCARICATO || it in DELLA_FOTOCAMERA || Provenienza.chiamata(it, app, inizio = aMeta && it == tutte.last()) == da }

    val dallaPosta = parole.any { it in POSTA }
    val seNeParla = tutte.first() !in DOMANDE && (cercato != null || parole.any { it in CARTE } || scaricato || (da != null && quelli))
    val contenuto = parole.filter { it.length > 1 && it !in VUOTE && it !in AZIONI && !(dallaPosta && it in POSTA) }.distinct()
    if (!seNeParla) {
        // Senza una parola che dica «file» anche «sabato» può essere un nome: vale come data solo accanto ad altro.
        val soloNomi = contenuto.isEmpty() || tutte.first() in DOMANDE
        return Frase(null, quando.takeUnless { soloNomi }, null, if (soloNomi) tutte.filter { it.length > 1 && it !in VUOTE } else contenuto, false, chiede || tutte.first() in DOMANDE, aMeta = aMeta)
    }
    return Frase(cercato, quando, da, contenuto, true, chiede, tutte.any { it in ULTIMO }, dallaPosta, aMeta && contenuto.lastOrNull() == tutte.last())
}

/**
 * La parola giusta di [scritta], se è una svista di dito: lettere saltate, in più o scambiate. Una lettera al posto di
 * un'altra no: «Marco» diventerebbe marzo, e un contratto «firmato» un filmato.
 */
internal fun svista(scritta: String, giuste: Collection<String>): String? {
    if (scritta.length < 5 || scritta in EQUIVOCI) return null
    return giuste.filter { it.length >= 5 && it[0] == scritta[0] }.map { it to distanza(scritta, it) }.filter { (giusta, d) -> d in 1..(if (giusta.length >= 7) 2 else 1) }.minByOrNull { it.second }?.first
}

private fun distanza(a: String, b: String): Int {
    if (kotlin.math.abs(a.length - b.length) > 2) return 9
    var dueFa = IntArray(b.length + 1)
    var prima = IntArray(b.length + 1) { it }
    for (i in 1..a.length) {
        val riga = IntArray(b.length + 1)
        riga[0] = i
        for (j in 1..b.length) {
            var costo = minOf(prima[j] + 1, riga[j - 1] + 1, prima[j - 1] + if (a[i - 1] == b[j - 1]) 0 else 3)
            if (i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1]) costo = minOf(costo, dueFa[j - 2] + 1)
            riga[j] = costo
        }
        dueFa = prima
        prima = riga
    }
    return prima.last()
}

/** Da dove arriva un file, col nome che si legge sotto il suo. */
internal object Provenienza {
    const val FOTOCAMERA = "Fotocamera"
    const val SCARICATI = "Scaricati"
    const val SCREENSHOT = "Screenshot"

    /** Come si chiamano le cartelle che le app creano, e come la gente chiama le app. */
    private val APP = mapOf(
        "WhatsApp" to listOf("whatsapp", "wazap", "wazzap", "whazzap", "whatsap", "watsapp", "watsap", "wazzup", "uozzap", "uazzap", "zap", "wa"),
        "Telegram" to listOf("telegram", "telegramm", "tg"), "Instagram" to listOf("instagram", "insta", "ig"), "Facebook" to listOf("facebook", "fb"),
        "Messenger" to listOf("messenger"), "Signal" to listOf("signal"), "Snapchat" to listOf("snapchat", "snap"), "TikTok" to listOf("tiktok"),
        "Twitter" to listOf("twitter"), "Pinterest" to listOf("pinterest"), "Viber" to listOf("viber"), "Bluetooth" to listOf("bluetooth"),
    )

    /** L'app di una cartella come «WhatsApp Images» o «Pictures/Telegram». */
    fun diUnaCartella(cartella: String): String? {
        val nomi = normalizza(cartella).split(' ')
        return APP.keys.find { it.lowercase() in nomi }
    }

    fun chiamata(parola: String, delTelefono: Collection<String>, inizio: Boolean): String? {
        APP.entries.find { parola in it.value }?.let { return it.key }
        val nomi = (APP.keys + delTelefono).filter { normalizza(it) == parola || normalizza(it).substringBefore(' ') == parola && parola !in VUOTE }
        nomi.minByOrNull { it.length }?.let { return it }
        svista(parola, APP.keys.map { it.lowercase() })?.let { giusta -> return APP.keys.find { it.lowercase() == giusta } }
        return if (inizio && parola.length >= 3) APP.keys.singleOrNull { it.lowercase().startsWith(parola) } else null
    }
}
