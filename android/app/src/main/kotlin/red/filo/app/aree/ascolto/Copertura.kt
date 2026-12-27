package red.filo.app.aree.ascolto

import android.content.Context
import java.text.Normalizer
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.archivio.RigaNotifica.Riservata

const val CODICE_COPERTO = "[codice coperto]"
const val LINK_COPERTO = "[link coperto]"
const val TESTO_COPERTO = "[testo coperto]"

/** Un testo com'è lecito scriverlo. */
data class Coperto(val testo: String?, val coperto: Boolean = false)

/**
 * I dati delicati si coprono qui, prima dell'archivio. Decide il codice e non un modello: è sicurezza, e il testo non può
 * uscire dal telefono. App, parole e frasi stanno in `assets/ascolto/regole.json`; nel dubbio si copre.
 */
class Copertura(regole: JSONObject) {
    val versione = regole.getInt("versione")

    private class Riserva(val quale: Riservata, val app: List<String>, val pezzi: List<String>, val mittenti: List<String>, val frasi: Regex)

    private val riserve = regole.getJSONObject("riservate").let { r ->
        r.keys().asSequence().map { nome ->
            val una = r.getJSONObject(nome)
            Riserva(Riservata.valueOf(nome), una.testi("app"), una.testi("pezziDelNome"), una.testi("mittenti"), inizi(una.testi("frasi")))
        }.toList()
    }
    private val conMittenti = regole.testi("appConMittenti").toSet()
    private val codici = regole.getJSONObject("codici")
    private val annunci = parole(codici.testi("annunci"))
    private val dirette = codici.testi("dirette").joinToString("|") { Regex.escape(it) }.let {
        Regex("$PRIMA(?:$it)(?:\\s+(?!(?:e|is|es|est|ist)\\s)[\\p{L}\\p{N}'.&-]+){0,6}?\\s*(?::|=|\\s(?:e'?|is|es|est|ist)\\s)[\\s:\"'«“*]*")
    }
    private val paroleLibere = parole(codici.testi("parolaLibera"))
    private val aParole = codici.testi("cifreAParole").joinToString("|").let { Regex("$PRIMA(?:$it)(?:[\\s,.\\-]+(?:$it)){3,}$DOPO") }
    private val dopoAltro = codici.testi("dopoNonÈIlCodice")
    private val sigle = codici.testi("sigleInnocue").toSet()
    private val chiaviDeiLink = regole.testi("link")
    private val cancellati = regole.getJSONObject("cancellato").let { it.testi("intere").toSet() to it.testi("inFondo") }

    /** Banche, pagamenti e salute: si guarda l'app, e in SMS e posta anche chi scrive e cosa. [conMittenti]: se è una di quelle. */
    fun riservata(pacchetto: String, app: String?, chi: List<String?>, testi: List<String?>, messaggi: Boolean = false): Riservata? {
        val nome = listOfNotNull(pacchetto, app).map(::piatto)
        riserve.find { r -> r.app.any { pacchetto == it || pacchetto.startsWith("$it.") } || r.pezzi.any { p -> nome.any { p in it } } }?.let { return it.quale }
        if (!messaggi && pacchetto !in conMittenti) return null
        val nomi = chi.mapNotNull { it?.let(::pulito)?.let(::piatto) }
        val scritti = testi.mapNotNull { it?.let(::pulito)?.let(::piatto) }
        return riserve.find { r -> nomi.any { n -> r.mittenti.any { m -> mittente(n, m) } } }?.quale
            ?: riserve.find { r -> (nomi + scritti).any(r.frasi::containsMatchIn) }?.quale
    }

    /** Chi manda SMS a nome di una ditta si scrive tutto attaccato («InfoIntesa»): un nome lungo basta trovarlo, uno corto è una parola. */
    private fun mittente(nome: String, cercato: String) =
        if (cercato.length >= LUNGO) cercato in nome else Regex("$PRIMA${Regex.escape(cercato)}$DOPO").containsMatchIn(nome)

    /** Il messaggio che l'app mette al posto di quello che il mittente ha tolto. */
    fun cancellato(testo: String?): Boolean {
        val t = piatto(pulito(testo ?: return false)).trim { !it.isLetter() }
        return t in cancellati.first || cancellati.second.any(t::endsWith)
    }

    /**
     * Tutti i testi di una notifica insieme: il codice sta spesso in uno e le parole che lo annunciano in un altro. In [nomi]
     * (chi scrive, il canale) un numero da solo è un numero di telefono, non un codice.
     */
    fun copri(testi: List<String?>, nomi: List<String?> = emptyList()): Pair<List<Coperto>, List<Coperto>> {
        val tutti = (testi.map { it to false } + nomi.map { it to true }).map { (t, nome) -> t?.let { Campo(pulito(it), nome) } }
        val annunciato = tutti.any { it != null && annunci.containsMatchIn(it.piatto) }
        tutti.forEach { it?.copri(annunciato) }
        // Una password può essere una parola qualunque: se in tutta la notifica non si è trovato niente da coprire, si copre il testo.
        if (tutti.none { it?.trovato == true }) tutti.forEach { if (it != null && paroleLibere.containsMatchIn(it.piatto)) it.intero = true }
        val fatti = tutti.map { it?.fatto() ?: Coperto(null) }
        return fatti.take(testi.size) to fatti.drop(testi.size)
    }

    private inner class Campo(val testo: String, val nome: Boolean) {
        val piatto = piatto(testo)
        private val buchi = mutableListOf<Pair<IntRange, String>>()
        var intero = false
        val trovato get() = intero || buchi.isNotEmpty()

        fun copri(annunciato: Boolean) {
            for (l in LINK.findAll(testo)) {
                val dove = piatto.substring(l.range)
                if (annunciato || chiaviDeiLink.any { it in dove }) buchi += l.range to LINK_COPERTO
            }
            val solo = !nome && SOLO_CODICE.matches(testo.trim())
            if (!annunciato && !solo) return
            // Ciò che è già coperto o è innocuo si toglie di mezzo, tenendo le posizioni.
            val resto = StringBuilder(testo)
            fun via(dove: IntRange) = dove.forEach { resto.setCharAt(it, '\u0001') }
            buchi.forEach { via(it.first) }
            if (nome && TELEFONO.matches(testo.trim())) return
            if (!solo) INNOCUI.forEach { rx -> rx.findAll(resto.toString()).forEach { via(it.range) } }
            for (rx in CODICI) for (c in rx.findAll(resto.toString())) {
                if (rx === MAIUSCOLE && c.value in sigle) continue
                buchi += c.range to CODICE_COPERTO
                via(c.range)
            }
            aParole.findAll(piatto).forEach { buchi += it.range to CODICE_COPERTO }
            // «Il codice è …» seguito da qualcosa che non si riconosce: non si sa dove finisce, si copre tutto.
            for (d in dirette.findAll(piatto)) {
                val poi = d.range.last + 1
                if (poi < testo.length && buchi.none { poi in it.first } && dopoAltro.none { piatto.startsWith(it, poi) }) intero = true
            }
        }

        fun fatto(): Coperto {
            if (intero) return Coperto(TESTO_COPERTO, true)
            if (buchi.isEmpty()) return Coperto(testo)
            val esce = StringBuilder()
            var qui = 0
            for ((dove, parola) in buchi.sortedBy { it.first.first }) {
                if (dove.first < qui) { qui = maxOf(qui, dove.last + 1); continue }
                esce.append(testo, qui, dove.first).append(parola)
                qui = dove.last + 1
            }
            return Coperto(esce.append(testo, qui, testo.length).toString(), true)
        }
    }

    companion object {
        private const val PRIMA = "(?<![\\p{L}\\p{N}])"
        private const val DOPO = "(?![\\p{L}\\p{N}])"
        private const val LUNGO = 5

        fun da(contesto: Context) = Copertura(JSONObject(contesto.assets.open("ascolto/regole.json").bufferedReader().use { it.readText() }))

        private fun JSONObject.testi(nome: String): List<String> = getJSONArray(nome).let { a: JSONArray -> List(a.length()) { a.getString(it) } }
        private fun parole(elenco: List<String>) = Regex(elenco.joinToString("|", "$PRIMA(?:", ")$DOPO") { Regex.escape(it) })
        private fun inizi(elenco: List<String>) = Regex(elenco.joinToString("|", "$PRIMA(?:", ")") { Regex.escape(it) })

        private val SOTTO_LE_CIFRE = Regex("(?<=[\\p{L}\\p{N}])[\\p{Cf}\\uFE0F\\u20E3]+|\\p{Cf}+(?=[\\p{L}\\p{N}])")

        /** Cifre larghe, in grassetto, dentro un tasto o separate da caratteri che non si vedono: tornano cifre normali. */
        internal fun pulito(testo: String): String = Normalizer.normalize(testo, Normalizer.Form.NFKC).replace(SOTTO_LE_CIFRE, "")

        /** Minuscolo e senza accenti, lungo uguale: le posizioni restano quelle del testo. */
        internal fun piatto(testo: String): String = buildString(testo.length) {
            for (c in testo) append(if (c.code < 128) c.lowercaseChar() else if (c == '’') '\'' else Normalizer.normalize(c.toString(), Normalizer.Form.NFD)[0].lowercaseChar())
        }

        private val LINK = Regex("(?:[\\p{L}\\p{N}+.-]+://|www\\.)\\S+|$PRIMA(?:[\\p{L}\\p{N}-]+\\.)+\\p{L}{2,}/\\S+", RegexOption.IGNORE_CASE)
        private val TELEFONO = Regex("\\+\\d[\\d\\s().-]{6,}|\\d[\\d\\s().-]{8,}")

        private const val ORA = "(?:[01]?\\d|2[0-3])"
        private const val VALUTA = "(?:€|\\$|£|euro|eur)"
        private val INNOCUI = listOf(
            Regex("(?<![\\d:])$ORA:[0-5]\\d(?![\\d:])"),
            Regex("$PRIMA(?:ore|alle|dalle|at)\\s$ORA[.:][0-5]\\d(?!\\d)", RegexOption.IGNORE_CASE),
            Regex("(?<![\\d/])\\d{1,2}/\\d{1,2}(?:/\\d{4}|/\\d{2})?(?![\\d/])"),
            Regex("$PRIMA$VALUTA\\s?\\d+(?:[.,]\\d+)*", RegexOption.IGNORE_CASE),
            Regex("(?<![\\d.,])\\d+(?:[.,]\\d+)*\\s?$VALUTA(?!\\p{L})", RegexOption.IGNORE_CASE),
        )

        private val MAIUSCOLE = Regex("$PRIMA\\p{Lu}{4,}$DOPO")

        /** Le forme di un codice, quando qualcosa intorno parla di accesso. Le più lunghe prima. */
        private val CODICI = listOf(
            // «AB 12 CD 34», «A-4-B-9»: gruppi corti di maiuscole e cifre, con almeno una cifra.
            Regex("$PRIMA(?=[\\p{Lu} \\-]*\\p{Nd})[\\p{Lu}\\p{Nd}]{1,4}(?:[ \\-][\\p{Lu}\\p{Nd}]{1,4}){2,}$DOPO"),
            // «G-482913», «x7Kp2q», «AB12-CD34».
            Regex("$PRIMA(?=[\\p{L}\\-_]*\\p{Nd})(?=[\\p{Nd}\\-_]*\\p{L})[\\p{L}\\p{Nd}]+(?:[\\-_][\\p{L}\\p{Nd}]+)*(?<=.{4})$DOPO"),
            // «482913», «482 913», «48-29-13», «4 8 2 9».
            Regex("\\p{Nd}(?:[\\s\\-–—._·*]{0,3}\\p{Nd}){2,}"),
            MAIUSCOLE,
        )

        /** Un messaggio che è soltanto un codice, senza una parola intorno. */
        private val SOLO_CODICE = Regex("(?:\\p{Lu}{1,3}-)?\\p{Nd}(?:[\\s\\-–.]?\\p{Nd}){3,9}|(?=\\S*\\p{Nd}\\S*\\p{Nd})(?=\\S*\\p{L})[\\p{L}\\p{Nd}]{5,12}")
    }
}
