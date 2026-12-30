package red.filo.app.aree.ingresso

// Un invito arriva come link, come codice, o dentro il messaggio che lo accompagna: le stesse regole del PC (`wallet.js`).

/** Senza le lettere e le cifre che si scambiano fra loro: 0 e O, 1 e I. */
private const val LETTERE = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
private const val LUNGO = 8

private val LINK = listOf(Regex("""filo\.red/i/([a-z0-9-]+)""", RegexOption.IGNORE_CASE), Regex("""filo:/*invito/([a-z0-9-]+)""", RegexOption.IGNORE_CASE))
private val BLOCCHI = Regex("""(?<![A-Za-z0-9])([A-Za-z0-9]{4})([\s-]*)([A-Za-z0-9]{4})(?![A-Za-z0-9])""")
private val PARLA_DI_INVITI = Regex("""\binvit[oaie]""", RegexOption.IGNORE_CASE)

/** Ciò che l'app apre da sola: il codice arriva qui come se si fosse toccato il link. */
internal const val LINK_DI_FILO = "filo://invito/"

/** Com'è sul server, senza trattini. */
private fun normale(testo: String) = testo.trim().substringAfterLast('/').uppercase().filter { it in 'A'..'Z' || it in '0'..'9' }

private fun valido(codice: String) = codice.length == LUNGO && codice.all { it in LETTERE }

internal fun scritto(codice: String) = codice.chunked(4).joinToString("-")

private fun daiLink(testo: String) = LINK.flatMap { it.findAll(testo) }.map { normale(it.groupValues[1]) }

private class Blocco(val codice: String, val peso: Int, val dove: Int)

private fun blocchi(testo: String): List<Blocco> {
    val trovati = mutableListOf<Blocco>()
    var da = 0
    while (true) {
        // Due parole di quattro lettere accanto non devono nascondere il codice che comincia dalla seconda.
        val m = BLOCCHI.find(testo, da) ?: break
        da = m.range.first + 1
        val (a, fra, b) = m.destructured
        val peso = (if ('-' in fra) 4 else 0) + (if ((a + b).any(Char::isDigit)) 2 else 0) + (if ((a + b).none(Char::isLowerCase)) 1 else 0)
        trovati += Blocco(normale(a + b), peso, m.range.first)
    }
    return trovati.sortedByDescending { it.peso }
}

/** I codici che può esserci in [testo], dal più probabile. */
internal fun codiciDa(testo: String): List<String> = (listOf(normale(testo)) + daiLink(testo) + blocchi(testo).map { it.codice }).filter(::valido).distinct().take(5)

/**
 * Solo ciò che è un invito senza dubbi: per il resto della vita la barra serve ad altro, e «ciao come» non lo è. Un link, un
 * codice da solo, o col trattino vicino alla parola «invito». Tutto maiuscolo basta un segno (trattino o cifra); la tastiera
 * però scrive minuscolo, e lì ne servono due, o uno solo se [inAttesa] di un posto: una domanda non avrebbe comunque risposta.
 */
internal fun invitoEvidente(testo: String, inAttesa: Boolean = false): List<String> {
    val link = daiLink(testo).filter(::valido)
    if (link.isNotEmpty()) return link.distinct()
    val solo = testo.trim()
    val intero = normale(solo).takeIf { valido(it) && '/' !in solo && solo.length <= LUNGO + 1 }
    val segni = listOf('-' in solo, solo.any(Char::isDigit) && solo.any(Char::isLetter)).count { it }
    if (intero != null && segni >= if (inAttesa || solo.none(Char::isLowerCase)) 1 else 2) return listOf(intero)
    if (!PARLA_DI_INVITI.containsMatchIn(testo)) return emptyList()
    return blocchi(testo).filter { it.peso >= 4 && valido(it.codice) }.map { it.codice }.distinct().take(5)
}
