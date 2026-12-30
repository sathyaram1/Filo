package red.filo.app.comune

import red.filo.app.comune.Copertura.Companion.piatto
import red.filo.app.comune.Copertura.Companion.pulito

// Cosa si copre di una pagina del web prima che parta con una domanda. Di codici le pagine ne hanno tanti che non aprono
// niente, di un errore, di un articolo, di uno sconto, e servono a rispondere: si copre solo ciò che apre qualcosa.

/** Le password, i codici d'accesso e le chiavi dentro i link: tutto il resto è com'era. */
fun Copertura.copriPagina(testo: String): String {
    val pezzi = frasi(testo).map { Frase(this, it) }
    val piene = pezzi.filter { it.testo.isNotBlank() }
    piene.forEachIndexed { i, frase ->
        fun accanto(quante: Int) = piene.subList(maxOf(0, i - quante), minOf(piene.size, i + quante + 1)).filter { it !== frase }
        frase.copriLaPassword()
        if (frase.passwordInSospeso) piene.getOrNull(i + 1)?.copriSeUnaPassword()
        // Il codice sta spesso da solo, sotto o sopra la frase che lo annuncia.
        if (frase.annuncia(accanto(1)) && !frase.copriICodici()) accanto(2).forEach { it.copriSeUnCodice() }
    }
    return pezzi.joinToString("") { it.fatta() }
}

/** Una riga, o una frase dentro una riga lunga. Dopo «cod.» e «n.» la frase continua. */
private fun frasi(testo: String): List<String> = buildList {
    var da = 0
    for (i in testo.indices) {
        val fine = when {
            testo[i] == '\n' -> true
            !testo[i].isWhitespace() || i == da -> false
            i - da > LUNGA -> true
            else -> testo[i - 1] in ".!?;" && testo.substring(da, i - 1).takeLastWhile(Char::isLetter).length !in 1..3
        }
        if (fine) { add(testo.substring(da, i + 1)); da = i + 1 }
    }
    if (da < testo.length) add(testo.substring(da))
}

private class Frase(private val regole: Copertura, private val grezza: String) {
    val testo = pulito(grezza)
    private val buchi = mutableListOf<Pair<IntRange, String>>()

    /** Ciò che resta da guardare: quel che è coperto o innocuo se ne va, tenendo le posizioni. */
    private val resto = StringBuilder(testo)
    private fun via(dove: IntRange) = dove.forEach { resto.setCharAt(it, '\u0001') }
    private fun copri(dove: IntRange, con: String) { buchi += dove to con; via(dove) }
    private fun via(rx: Regex) = rx.findAll(resto.toString()).forEach { via(it.range) }

    init {
        for (dove in Copertura.link(testo)) {
            val link = testo.substring(dove)
            if (NEL_LINK.containsMatchIn(link) || regole.chiaviDeiLink.containsMatchIn(piatto(link)) && Copertura.opaco(link)) copri(dove, senzaChiave(link)) else via(dove)
        }
    }

    private val piatta = ALTRI_CODICI.replace(piatto(resto.toString())) { "\u0001".repeat(it.value.length) }
    private val forte = FORTI.containsMatchIn(piatta)
    private val nomina = forte || CODICE.containsMatchIn(piatta)
    private val parlaDiAccesso = regole.accessi.containsMatchIn(piatta) || ACCESSO.containsMatchIn(piatta)

    /** «Il tuo codice», «inserisci il codice»: senza un accesso intorno può essere quello di un articolo, e si copre solo un numero. */
    private val soloNumeri get() = !forte && !parlaDiAccesso
    val passwordInSospeso get() = regole.password.findAll(piatta).lastOrNull()?.let { IN_SOSPESO.matches(piatta.substring(it.range.last + 1)) } == true

    fun annuncia(vicine: List<Frase>) = nomina && (forte || DETTO.containsMatchIn(piatta) || parlaDiAccesso || vicine.any { it.parlaDiAccesso && !it.nomina }) && !(soloNumeri && SCONTO.containsMatchIn(piatta))

    /** → falso se qui il codice non c'è. */
    fun copriICodici(): Boolean {
        for (rx in regole.innocui + regole.unita + Copertura.PREFISSO + Copertura.CELLULARE) via(rx)
        val minimo = if (forte) 3 else 4
        var trovato = false
        for (rx in Copertura.CODICI) for (m in rx.findAll(resto.toString())) {
            if (rx === Copertura.SENZA_VOCALI || m.value.count(Char::isLetterOrDigit) < minimo || soloNumeri && !NUMERO.matches(m.value)) continue
            copri(m.range, CODICE_COPERTO)
            trovato = true
        }
        // «Il codice è KXRTPL»: di lettere sole, si riconosce solo da ciò che ha davanti.
        if (!trovato && !soloNumeri) DOPO_IL_NOME.find(piatta)?.groups?.get(1)?.range?.let { dove ->
            val parola = testo.substring(dove)
            if (parola !in regole.sigle && (parola.all(Char::isUpperCase) || Copertura.SENZA_VOCALI.matches(parola))) { copri(dove, CODICE_COPERTO); trovato = true }
        }
        return trovato
    }

    fun copriSeUnCodice() { suoPosto()?.let { if (DA_SOLO.matches(testo.substring(it))) copri(it, CODICE_COPERTO) } }

    fun copriLaPassword() {
        if (PAROLE_DI_RECUPERO.matches(piatta.trim())) suoPosto()?.let { copri(it, CODICE_COPERTO) }
        for (nome in regole.password.findAll(piatta)) {
            val dice = LA_DICE.matchAt(piatta, nome.range.last + 1) ?: ATTACCATA.matchAt(piatta, nome.range.last + 1)?.takeIf { segreta(testo.substring(it.groups[1]!!.range)) } ?: continue
            val parola = dice.groups[1]!!
            if (resto[parola.range.first] == '\u0001' || regole.dopoLaPassword.matchesAt(piatta, parola.range.first) || regole.nonCodice.any(parola.value::startsWith)) continue
            // «Password: almeno otto lettere» è un consiglio; una parola qualunque è la password se la frase finisce lì.
            val finisce = piatta.substring(parola.range.last + 1).trimStart('"', '\'', '»', '”', '!').let { it.isBlank() || it.trimStart()[0] in ".,;()-" }
            if (finisce || segreta(testo.substring(parola.range))) copri(parola.range, CODICE_COPERTO)
        }
    }

    fun copriSeUnaPassword() { suoPosto()?.let { if (segreta(testo.substring(it))) copri(it, CODICE_COPERTO) } }

    private fun segreta(parola: String) = parola.length >= 6 && parola.none(Char::isWhitespace) && parola.any(Char::isLetter) && parola.dropLast(1).any { !it.isLetter() && it !in "'’-." }

    /** Senza gli spazi attorno. Nullo se è vuota, o già coperta. */
    private fun suoPosto(): IntRange? {
        val da = testo.indexOfFirst { !it.isWhitespace() }
        return if (da < 0 || resto[da] == '\u0001' || buchi.isNotEmpty()) null else da..testo.indexOfLast { !it.isWhitespace() }
    }

    fun fatta(): String {
        if (buchi.isEmpty()) return grezza
        val esce = StringBuilder()
        var qui = 0
        for ((dove, parola) in buchi.sortedBy { it.first.first }) {
            esce.append(testo, qui, dove.first).append(parola)
            qui = dove.last + 1
        }
        return esce.append(testo, qui, testo.length).toString()
    }
}

/** Di che sito è si legge ancora. */
private fun senzaChiave(link: String): String {
    val inizio = link.indexOf("://").let { if (it < 0) 0 else it + 3 }
    val sito = link.substring(inizio).takeWhile { it !in "/?#" }.substringAfterLast('@')
    return link.substring(0, inizio) + sito + "/" + LINK_COPERTO
}

private const val LUNGA = 1_000
private const val NOME = "(?:codic[ei]|cod\\.|codes?|codigo|clave|token|pin)"
private val CODICE = Regex("\\b$NOME(?![\\p{L}\\p{N}])")
private val FORTI = Regex("\\b(?:otp|totp|passcode|puk|cvv2?|cvc2?)\\b|\\bpin\\b[^\\d.;]{0,20}\\d{4,8}\\b")

/** «Codice errore», «codice fiscale», «ZIP code», «128.000 token»: non aprono niente. */
private val ALTRI_CODICI = Regex(
    "\\b$NOME\\s+(?:(?:di|del|dello|della|per)\\s+|dell'|d')?(?:errore|error|guasto|anomalia|stato|articolo|prodotto|modello|barre|a barre|qr|cliente|fiscale|postal|sconto|promo|coupon|regalo|ordine|pratica|" +
        "spedizione|tracciamento|tracking|iban|swift|bic|ateco|sorgente|civile|penale|strada|etico|deontologico|colore|paese|corso|catastal|univoco|destinatario|tributo|identificativo)" +
        "|\\b(?:error|status|product|item|customer|zip|postal|area|country|discount|promo|coupon|gift|voucher|order|tracking|source|bar|qr|tax|color|swift|dress)\\s?codes?\\b" +
        "|\\d[\\d.,]*\\s*(?:k|mila|milioni(?:\\s+di)?)?\\s*tokens?\\b",
)
private val ACCESSO = Regex("\\b(?:sicurezza|recuper|recover|attivazione|attivare|ripristin|reimpost|sblocc)")
private val DETTO = Regex("\\b(?:tuo|suo|vostro|your|usa|usi|use|inserisci|inserire|digita|immetti|enter)\\s+(?:(?:il|lo|la|questo|the|this|seguente|following)\\s+){0,3}$NOME(?![\\p{L}\\p{N}])")
private val SCONTO = Regex("sconto|promo|coupon|discount|offerta|omaggio|%")
private val DOPO_IL_NOME = Regex("\\b$NOME[^:=]{0,60}?(?::|=|\\s(?:e'?|is)\\s)[\\s\"'«“]*(\\p{L}{4,12})(?![\\p{L}\\p{N}])")
private val NUMERO = Regex("\\p{Nd}(?:[ \\-]?\\p{Nd}){3,7}")
private val DA_SOLO = Regex("$NUMERO|(?=\\S*\\p{Nd})(?:\\p{Lu}{1,3}-)?[\\p{L}\\p{Nd}]{5,12}|(?=.*\\p{Nd})[\\p{Lu}\\p{Nd}]{2,6}(?:[ \\-][\\p{Lu}\\p{Nd}]{2,6}){1,5}")

private val LA_DICE = Regex("[^:=.?!\\u0001]{0,40}?(?:[:=]|\\s(?:e'?|is)\\s)\\s*[\"'«“]*([^\\s,;\"»”]{3,})")
/** «Password provvisoria», e poi a capo la password. */
private val IN_SOSPESO = Regex("[\\p{L}\\s]{0,30}:?\\s*")
private val ATTACCATA = Regex("(?:\\s+(?:del\\s+|per\\s+il\\s+)?wi-?fi)?\\s+[\"'«“]*([^\\s,;\"»”]{6,})")

/** Le parole che riaprono un portafoglio: da dodici a ventiquattro, corte e senza una virgola. */
private val PAROLE_DI_RECUPERO = Regex("(?:\\p{Ll}{3,8}\\s+){11,23}\\p{Ll}{3,8}")

/** Una password o un codice detti nell'indirizzo, o il nome e la password davanti al sito. */
private val NEL_LINK = Regex("[?&#;](?:password|passwd|pwd|pass|pin|otp|token|secret)=[^&\\s]|://[^/?#\\s@]+:[^/?#\\s@]+@", RegexOption.IGNORE_CASE)
