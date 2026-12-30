package red.filo.app.comune

import android.content.Context
import java.text.Normalizer
import kotlin.math.abs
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

    private class Riserva(val quale: Riservata, val app: List<String>, val pezzi: List<String>, val nomi: Regex, val frasi: Regex)

    private val riserve = regole.getJSONObject("riservate").let { r ->
        r.keys().asSequence().map { nome ->
            val una = r.getJSONObject(nome)
            Riserva(Riservata.valueOf(nome), una.testi("app"), una.testi("pezziDelNome"), uno(una.testi("nomi")), uno(una.testi("frasi"), inizio = true))
        }.toList()
    }
    private val conMittenti = regole.testi("appConMittenti").toSet()
    internal val chiaviDeiLink = uno(regole.testi("link"))
    private val linkSe = uno(regole.testi("linkSe"), inizio = true)
    private val cancellati = regole.getJSONObject("cancellato").let { it.testi("intere").toSet() to it.testi("inFondo") }

    // --- Le parole dei codici: ognuna sta in un elenco solo, e ciò che vale per tutte si compone qui. ---
    private val codici = regole.getJSONObject("codici")
    internal val password = uno(codici.testi("password"))
    internal val accessi = uno(codici.testi("altri"))
    private val nominati = codici.testi("password") + codici.testi("segreti")
    private val segreti = uno(nominati)
    private val annunci = uno(nominati + codici.testi("altri"))
    private val daRefuso = lunghe(nominati)
    private val passwordDaRefuso = lunghe(codici.testi("password"))
    internal val nonCodice = codici.testi("nonSonoIlCodice")
    internal val dopoLaPassword = uno(codici.testi("dopoLaPassword"))
    internal val sigle = codici.testi("sigleInnocue").toSet()
    internal val unita =Regex("(?<![\\d.,])\\d+(?:[.,]\\d+)*+\\s?${uno(codici.testi("unita")).pattern}", RegexOption.IGNORE_CASE)
    private val aParole = codici.testi("cifreAParole").joinToString("|").let { Regex("$PRIMA(?:$it)$DOPO(?:[\\s,.\\-]{1,3}(?:$it)$DOPO){2,}+") }

    /** «Il codice di accesso è …», «PIN: …»: finisce dove comincia il codice. */
    private val dirette = Regex("${segreti.pattern}(?:\\s++(?!(?:e|is|es|est|ist)\\s)[\\p{L}\\p{N}'.&-]+){0,6}?\\s*(?::|=|\\s(?:e'?|is|es|est|ist)\\s)[\\s:\"'«“*]*")

    /** «… è il tuo codice», «… is your login code»: comincia dove finisce il codice. */
    private val rovesciate = Regex("\\s(?:e'?|is|es)\\s+(?:(?:il|la|lo|the)\\s+)?(?:tuo|tua|suo|sua|vostro|vostra|your|tu|su)\\s+(?:[\\p{L}\\p{N}'-]++\\s+){0,4}?${segreti.pattern}")

    /** «PIN 12», «codice cassetta 37»: così corto è un codice solo vicino al suo nome. */
    private val corti = Regex("${segreti.pattern}(?:\\s+\\p{L}+){0,2}\\s*(?:n[°.]|[.:=\\-–])?\\s*(\\p{Nd}{1,3})$DOPO(?![.,:/]\\p{Nd}|\\s?%|\\s?${uno(codici.testi("unita")).pattern})")

    /** «14 marzo 2026» è una data, anche se intorno si parla di un accesso. */
    internal val innocui = INNOCUI +Regex("$PRIMA\\d{1,2}°?\\s+(?:${codici.testi("mesi").joinToString("|")})\\p{L}*\\.?\\s+(?:19|20)\\d\\d$DOPO", RegexOption.IGNORE_CASE)

    private val verbi = uno(codici.testi("primaDelCodice")).pattern

    /** «Usa kxrtpl per accedere»: la parola fra il verbo e lo scopo. */
    private val fraVerbi = Regex("$verbi\\s+$VIRGOLETTE([\\p{L}\\p{N}\\-]{4,}+)$VIRGOLETTE,?\\s+(?:per|to|para)\\s")

    /** Un numero che si riconosce da ciò che ha attaccato: «usa 7741», «7741 per attivare», una riga con «Telegram: 48291». */
    private val vicini = listOf(
        Regex("$verbi\\s+$VIRGOLETTE$NUMERO"),
        Regex("$PRIMA$NUMERO$VIRGOLETTE,?\\s+${uno(codici.testi("dopoIlCodice"), inizio = true).pattern}"),
        Regex("^[ \\t]*+(?![^:\\n]{0,40}${uno(codici.testi("unita")).pattern})\\p{L}[\\p{L} .'\\-]{1,30}:\\s*$NUMERO[\\s.!]*$", RegexOption.MULTILINE),
    )

    /** Banche, pagamenti e salute: si guarda l'app, e in SMS e posta anche chi scrive e cosa. [messaggi]: è l'app degli SMS. */
    fun riservata(pacchetto: String, app: String?, chi: List<String?>, testi: List<String?>, messaggi: Boolean): Riservata? {
        val suo = app?.let(::piatto)
        riserve.find { r -> r.app.any { pacchetto == it || pacchetto.startsWith("$it.") } || r.pezzi.any { it in piatto(pacchetto) || suo != null && it in suo } }?.let { return it.quale }
        if (suo != null) riserve.find { it.nomi.containsMatchIn(suo) }?.let { return it.quale }
        if (!messaggi && pacchetto !in conMittenti) return null
        fun letti(quali: List<String?>) = quali.mapNotNull { it?.take(MASSIMO)?.let(::pulito)?.let(::piatto) }
        val nomi = letti(chi)
        val scritti = letti(testi)
        return riserve.find { r -> nomi.any(r.nomi::containsMatchIn) }?.quale ?: riserve.find { r -> (nomi + scritti).any(r.frasi::containsMatchIn) }?.quale
    }

    /** Il messaggio che l'app mette al posto di quello che il mittente ha tolto. */
    fun cancellato(testo: String?): Boolean {
        if (testo == null || testo.length > MASSIMO) return false
        val t = piatto(pulito(testo)).trim { !it.isLetter() }
        return t in cancellati.first || cancellati.second.any(t::endsWith)
    }

    /**
     * Tutti i testi di una notifica insieme: il codice sta spesso in uno e le parole che lo annunciano in un altro. In [nomi]
     * (chi scrive, il canale) un numero da solo è un numero di telefono, non un codice. [ripasso]: erano già passati di qui, e
     * ciò che è coperto resta com'è.
     */
    fun copri(testi: List<String?>, nomi: List<String?> = emptyList(), ripasso: Boolean = false): Pair<List<Coperto>, List<Coperto>> {
        val campi = (testi.map { it to false } + nomi.map { it to true }).map { (t, nome) -> t?.let { Campo(it, nome, ripasso) } }
        val letti = campi.filterNotNull().filterNot { it.intero }
        val nominato = letti.any { it.nomina }
        val annunciato = nominato || letti.any { it.annuncia }
        val account = letti.any { it.parlaDiAccount }
        letti.forEach { it.copri(annunciato, nominato, account) }
        // Una password può essere una parola qualunque: se in tutta la notifica non si è trovato niente da coprire, si copre il testo.
        if (campi.none { it?.trovato == true }) letti.forEach { if (password.containsMatchIn(it.piatto) || refuso(it.piatto, passwordDaRefuso)) it.intero = true }
        val fatti = campi.map { it?.fatto() ?: Coperto(null) }
        return fatti.take(testi.size) to fatti.drop(testi.size)
    }

    /** Una scritta di una schermata. [tasto]: si preme e dice cosa fa, quindi non è un codice anche se è tutta maiuscola. */
    class Scritta(val testo: String, val tasto: Boolean = false)

    /**
     * Le scritte di una schermata, in ordine. Una schermata parla di tante cose insieme, e «accedi» o «conferma» ci sono quasi
     * sempre: un codice è solo quello della scritta che lo nomina, o che le sta accanto da solo.
     */
    fun copriSchermata(scritte: List<Scritta?>): List<Coperto> {
        val campi = scritte.map { s -> s?.let { Campo(it.testo, nome = false, ripasso = false, schermata = true, tasto = it.tasto) } }
        val pieni = campi.filterNotNull()
        pieni.forEachIndexed { i, c ->
            if (c.intero) return@forEachIndexed
            val accanto = c.daSolo && pieni.subList(maxOf(0, i - ACCANTO), minOf(pieni.size, i + ACCANTO + 1)).any { it.nomina }
            val nominato = c.nomina || accanto
            c.copri(nominato || c.vicina, nominato, c.parlaDiAccount)
            if (!c.trovato && c.passwordSeguita()) c.intero = true
        }
        return campi.map { it?.fatto() ?: Coperto(null) }
    }

    /** Se [testo] nomina una password, una frase di recupero, una chiave: il segreto può essere fatto di parole qualunque. */
    fun nominaPassword(testo: String): Boolean = password.containsMatchIn(piatto(pulito(testo)))

    private inner class Campo(grezzo: String, val nome: Boolean, ripasso: Boolean, private val schermata: Boolean = false, private val tasto: Boolean = false) {
        // Android accorcia i testi molto prima: uno così lungo non si esamina, e non si scrive.
        var intero = grezzo.length > MASSIMO
        val testo = if (intero) "" else pulito(grezzo).let { if (it.length > MASSIMO) "".also { intero = true } else it }
        private val buchi = mutableListOf<Pair<IntRange, String>>()
        val trovato get() = intero || buchi.isNotEmpty()

        /** Ciò che resta da guardare: quel che è coperto, innocuo o un link se ne va, tenendo le posizioni. */
        private val resto = StringBuilder(testo)
        private fun via(dove: IntRange) = dove.forEach { resto.setCharAt(it, '\u0001') }
        private fun copri(dove: IntRange, con: String) { buchi += dove to con; via(dove) }
        private fun via(quali: List<Regex>) = quali.forEach { rx -> rx.findAll(resto.toString()).forEach { via(it.range) } }

        init {
            if (ripasso) for (s in listOf(CODICE_COPERTO, LINK_COPERTO, TESTO_COPERTO)) Regex.fromLiteral(s).findAll(testo).forEach { copri(it.range, s) }
        }

        val piatto = piatto(resto.toString())
        private val link = link(resto.toString())
        val nomina = segreti.containsMatchIn(piatto) || refuso(piatto, daRefuso)
        val parlaDiAccount = linkSe.containsMatchIn(piatto)
        val vicina = !nome && senzaInnocui().let { t -> vicini.any { it.containsMatchIn(t) } }
        val annuncia = vicina || annunci.containsMatchIn(piatto)

        /** Una parola o un numero, e basta. */
        val daSolo get() = !tasto && testo.trim().let { DA_SOLO.matches(it) }

        /** «La password del wifi girasole» la dice; «ho dimenticato la password» e «password obbligatoria» no. */
        fun passwordSeguita(): Boolean {
            if (tasto) return false
            val fine = password.findAll(piatto).lastOrNull()?.range?.last ?: return refuso(piatto, passwordDaRefuso)
            val dopo = piatto.substring(fine + 1).trimStart { !it.isLetterOrDigit() }
            return dopo.isNotEmpty() && '?' !in dopo && !dopoLaPassword.matchesAt(dopo, 0) && nonCodice.none(dopo::startsWith)
        }

        private fun senzaInnocui(): String {
            val t = StringBuilder(piatto)
            for (rx in innocui + unita) rx.findAll(t.toString()).forEach { m -> m.range.forEach { t.setCharAt(it, '\u0001') } }
            return t.toString()
        }

        fun copri(annunciato: Boolean, nominato: Boolean, account: Boolean) {
            for (l in link) if (annunciato || chiaviDeiLink.containsMatchIn(piatto.substring(l)) || account && opaco(testo.substring(l))) copri(l, LINK_COPERTO) else via(l)
            // Il numero di chi manda un SMS sta anche nel titolo: lì si riconosce dal prefisso.
            if ((nome || testo.startsWith('+')) && TELEFONO.matches(testo.trim())) return
            // In una schermata un numero da solo è quasi sempre una quantità, un anno o un telefono.
            val solo = !nome && !schermata && testo.trim().let { it.length <= 24 && SOLO_CODICE.matches(it) }
            if (!annunciato && !solo) {
                // Nessuno ne parla, ma sei cifre in fila sono la forma dei codici: quelle innocue si riconoscono, il resto si copre.
                if (nome) return
                via(innocui + unita + PREFISSO)
                if (schermata) via(listOf(CELLULARE))
                SEI_CIFRE.findAll(resto.toString()).forEach { copri(it.range, CODICE_COPERTO) }
                return
            }
            if (!solo) via(innocui)
            for (rx in CODICI) rx.findAll(resto.toString()).forEach { copri(it.range, CODICE_COPERTO) }
            aParole.findAll(piatto).forEach { copri(it.range, CODICE_COPERTO) }
            if (senzaCodice()) corti.findAll(piatto(resto.toString())).forEach { copri(it.groups[1]!!.range, CODICE_COPERTO) }
            for (v in fraVerbi.findAll(piatto(resto.toString()))) {
                val parola = v.groups[1]!!
                if (!annunci.matches(parola.value) && nonCodice.none(parola.value::startsWith)) copri(parola.range, CODICE_COPERTO)
            }
            // «CODICE SCONTO» è scritto grande, non è un codice.
            if (!schermata || !tasto && (testo.any(Char::isLowerCase) || testo.trim().none(Char::isWhitespace))) maiuscole(nominato)
            // «Il codice è …» seguito da qualcosa che non si riconosce: non si sa dove finisce, si copre tutto. Lo stesso per «… è il tuo codice».
            for (d in dirette.findAll(piatto)) {
                val poi = d.range.last + 1
                if (poi < testo.length && buchi.none { poi in it.first } && nonCodice.none { piatto.startsWith(it, poi) }) intero = true
            }
            if (senzaCodice()) for (r in rovesciate.findAll(piatto)) {
                val prima = piatto.substring(0, r.range.first).trimEnd().takeLastWhile { !it.isWhitespace() }
                if (prima.isNotEmpty() && nonCodice.none(prima::startsWith)) intero = true
            }
        }

        private fun senzaCodice() = buchi.none { it.second == CODICE_COPERTO }

        /** Una parola tutta maiuscola può essere un codice; più d'una è qualcuno che grida, e lì un codice non si distingue. */
        private fun maiuscole(nominato: Boolean) {
            val parole = MAIUSCOLE.findAll(resto.toString()).filter { it.value !in sigle && !annunci.matches(piatto(it.value)) }.toList()
            if (parole.size == 1) copri(parole.single().range, CODICE_COPERTO)
            else if (parole.size > 1 && nominato && buchi.isEmpty()) intero = true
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

    /** «codcie», «pasword»: una lettera sbagliata, in più, in meno o scambiata con la vicina. */
    private fun refuso(piatto: String, voci: List<String>) = PAROLA.findAll(piatto).map { it.value }.any { p -> voci.any { quasi(p, it) } }

    /** Le parole corte somigliano a troppe altre. */
    private fun lunghe(voci: List<String>) = voci.filter { it.length > 5 && it.all(Char::isLetter) }

    private fun quasi(a: String, b: String): Boolean {
        if (abs(a.length - b.length) > 1) return false
        val testa = a.commonPrefixWith(b).length
        val coda = a.drop(testa).commonSuffixWith(b.drop(testa)).length
        val (ra, rb) = a.substring(testa, a.length - coda) to b.substring(testa, b.length - coda)
        return ra.length <= 1 && rb.length <= 1 || ra.length == 2 && ra == rb.reversed()
    }

    companion object {
        private const val PRIMA = "(?<![\\p{L}\\p{N}])"
        private const val DOPO = "(?![\\p{L}\\p{N}])"
        private const val VIRGOLETTE = "[\"'«»“”*]*"
        private const val NUMERO = "\\p{Nd}(?:[ \\-.]?\\p{Nd}){3,9}$DOPO"
        private const val VALUTA = "(?:€|\\$|£|euro|eur)"

        /** Un testo preparato come vuole Android ne ha al più 5.000. */
        const val MASSIMO = 20_000

        fun da(contesto: Context) = Copertura(JSONObject(contesto.assets.open("ascolto/regole.json").bufferedReader().use { it.readText() }))

        private fun JSONObject.testi(nome: String): List<String> = getJSONArray(nome).let { a: JSONArray -> List(a.length()) { a.getString(it) } }

        /** Una qualunque delle voci, scritte come dice `spiegazione` in testa al file delle regole. */
        private fun uno(voci: List<String>, inizio: Boolean = false) = Regex(
            voci.joinToString("|", "(?:", ")") { v ->
                val nudo = v.trim('~', '=').takeUnless { v.endsWith("=~") } ?: v.trim('~')
                val corpo = nudo.split("#").joinToString("(?:$VALUTA\\s?)?\\d") { if (it.isEmpty()) "" else Regex.escape(it) }
                if (v.startsWith("=")) "^\\s*$corpo\\s*$" else (if (v.startsWith("~")) "" else PRIMA) + corpo + if (inizio || v.endsWith("~")) "" else DOPO
            },
        )

        private val SOTTO_LE_CIFRE = Regex("(?<=[\\p{L}\\p{N}])[\\p{Cf}\\uFE0F\\u20E3]++|(?<!\\p{Cf})\\p{Cf}++(?=[\\p{L}\\p{N}])")

        /** Cifre larghe, in grassetto, dentro un tasto o separate da caratteri che non si vedono: tornano cifre normali. */
        internal fun pulito(testo: String): String = Normalizer.normalize(testo, Normalizer.Form.NFKC).replace(SOTTO_LE_CIFRE, "")

        /** Minuscolo e senza accenti, lungo uguale: le posizioni restano quelle del testo. */
        internal fun piatto(testo: String): String = buildString(testo.length) {
            for (c in testo) append(if (c.code < 128) c.lowercaseChar() else if (c == '’') '\'' else Normalizer.normalize(c.toString(), Normalizer.Form.NFD)[0].lowercaseChar())
        }

        /** Letti a mano: su una parola di migliaia di lettere un'espressione sola ricomincia da ogni lettera. */
        internal fun link(testo: String): List<IntRange> = NON_SPAZI.findAll(testo).mapNotNull { m ->
            val p = m.value
            val schema = p.indexOf("://")
            val dove = if (schema > 0 && p[schema - 1].isLetterOrDigit()) p.indiceDel(schema) { it.isLetterOrDigit() || it in "+.-" }
            else p.indexOf("www.", ignoreCase = true).takeIf { it >= 0 } ?: senzaSchema(p)
            if (dove < 0) null else m.range.first + dove..m.range.last
        }.toList()

        /** «esempio.it/entra», «esempio.it?t=…». → dove comincia, o -1. */
        private fun senzaSchema(p: String): Int {
            for ((i, c) in p.withIndex()) if ((c == '/' || c == '?') && i < p.lastIndex) {
                val da = p.indiceDel(i) { it.isLetterOrDigit() || it in ".-" }
                val sito = p.substring(da, i)
                val fine = sito.substringAfterLast('.', "")
                if (fine.length >= 2 && fine.all(Char::isLetter) && sito.length > fine.length + 1) return da
            }
            return -1
        }

        /** L'inizio di ciò che finisce in [fine] ed è fatto solo di [cosa]. */
        private fun String.indiceDel(fine: Int, cosa: (Char) -> Boolean): Int { var i = fine; while (i > 0 && cosa(this[i - 1])) i--; return i }

        /** Dentro il link c'è qualcosa che nessuno leggerebbe: è la chiave, non il titolo di un articolo. */
        internal fun opaco(link: String): Boolean = link.substringAfter("://").dropWhile { it != '/' && it != '?' }.split(NON_LETTERE).any { p ->
            p.length >= 5 && (p.any(Char::isDigit) || MISTE.containsMatchIn(p) || SENZA_VOCALI.matches(p)) || p.length > 20
        }

        private val NON_SPAZI = Regex("\\S++")
        private val NON_LETTERE = Regex("[^\\p{L}\\p{N}]+")
        private val PAROLA = Regex("\\p{L}{5,14}+(?!\\p{L})")
        private val MISTE = Regex("\\p{Ll}\\p{Lu}")
        internal val SENZA_VOCALI =Regex("$PRIMA[b-df-hj-np-tv-xzB-DF-HJ-NP-TV-XZ]{4,12}+$DOPO")
        private val TELEFONO = Regex("\\+\\d[\\d\\s().-]{6,}|\\d[\\d\\s().-]{8,}")

        private const val ORA = "(?:[01]?\\d|2[0-3])"
        private val INNOCUI = listOf(
            Regex("(?<![\\d:])$ORA:[0-5]\\d(?![\\d:])"),
            Regex("$PRIMA(?:ore|alle|dalle|at)\\s$ORA[.:][0-5]\\d(?!\\d)", RegexOption.IGNORE_CASE),
            Regex("(?<![\\d/])\\d{1,2}/\\d{1,2}(?:/\\d{4}|/\\d{2})?(?![\\d/])"),
            Regex("$PRIMA$VALUTA\\s?\\d+(?:[.,]\\d+)*+", RegexOption.IGNORE_CASE),
            Regex("(?<![\\d.,])\\d+(?:[.,]\\d+)*+\\s?$VALUTA(?!\\p{L})", RegexOption.IGNORE_CASE),
        )

        /** Un telefono col prefisso staccato: «02 5551234», «+39 333 …». */
        internal val PREFISSO =Regex("(?<![\\p{L}\\p{N}])(?:\\+|0)\\d{1,4}[\\s./\\-]{1,2}\\d{3,8}(?:[\\s.\\-]\\d{2,4})*+")

        /** «333 1234567», «333 123 4567»: dieci cifre, più di quante ne abbia un codice. */
        internal val CELLULARE =Regex("${PRIMA}3\\d\\d[\\s./\\-]?\\d{3}[\\s.\\-]?\\d{3,4}$DOPO")

        /** Quante scritte più in là può stare un codice da quella che lo nomina. */
        private const val ACCANTO = 2
        private val DA_SOLO = Regex("\\S{3,24}|\\p{Nd}[\\p{Nd}\\s\\-–.]{2,22}")

        /** «482913», «482 913», «482-913», senza altre cifre attaccate. */
        private val SEI_CIFRE = Regex("$PRIMA(?<!\\p{Nd}[.,:/\\-])(?:\\p{Nd}{6,8}|(?<!\\p{Nd}\\s)\\p{Nd}{3}[ \\-]\\p{Nd}{3}(?![ \\-]\\p{Nd}))$DOPO(?![.,:/\\-]\\p{Nd})")

        private val MAIUSCOLE = Regex("$PRIMA\\p{Lu}{4,}+$DOPO")

        /**
         * Le forme di un codice, quando qualcosa intorno parla di accesso. Le più lunghe prima. Ciò che si ripete non torna
         * indietro (`+`): su un testo lungo tornare indietro esaurisce la memoria del filo.
         */
        internal val CODICI = listOf(
            // «AB 12 CD 34», «A-4-B-9»: gruppi corti di maiuscole e cifre, con almeno una cifra.
            Regex("$PRIMA(?=[\\p{Lu} \\-]{0,60}\\p{Nd})[\\p{Lu}\\p{Nd}]{1,4}$DOPO(?:[ \\-][\\p{Lu}\\p{Nd}]{1,4}$DOPO){2,}+"),
            // «G-482913», «x7Kp2q», «AB12-CD34».
            Regex("$PRIMA(?=[\\p{L}\\-_]{0,60}\\p{Nd})(?=[\\p{Nd}\\-_]{0,60}\\p{L})[\\p{L}\\p{Nd}]++(?:[\\-_][\\p{L}\\p{Nd}]++)*+(?<=.{4})"),
            // «482913», «482 913», «48-29-13», «48,29,13», «4 8 2 9».
            Regex("\\p{Nd}(?:(?:,|[\\s\\-–—._·*]{0,3})\\p{Nd}){2,}+"),
            // «kxrtpl»: nessuna parola è fatta così.
            SENZA_VOCALI,
        )

        /** Un messaggio che è soltanto un codice, senza una parola intorno. */
        private val SOLO_CODICE = Regex("(?:\\p{Lu}{1,3}-)?\\p{Nd}(?:[\\s\\-–.]?\\p{Nd}){3,9}|(?=\\S*\\p{Nd}\\S*\\p{Nd})(?=\\S*\\p{L})[\\p{L}\\p{Nd}]{5,12}")
    }
}
