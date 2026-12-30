package red.filo.app.aree.browser

import red.filo.app.comune.Copertura
import red.filo.app.comune.contratti.senzaChiavi
import red.filo.app.comune.copriPagina

// Un numero di carta non esce mai, nemmeno col sì. La carta si cerca dentro la fila di cifre: accanto può esserci la scadenza,
// il codice o il numero d'ordine, e tutti insieme non darebbero la cifra di controllo.

/** Un gruppo di cifre attaccate, da [da] ad [a] escluso. [prima]: come sta attaccato a quello di prima. */
private class Gruppo(val da: Int, val a: Int, val prima: Legame) { val lungo get() = a - da }

/** [SEMPLICE]: uno spazio o un trattino. [STRETTO]: come la scrive un sito. [A_CAPO]: una colonna o una riga nuova. */
private enum class Legame { NESSUNO, A_CAPO, STRETTO, SEMPLICE }

private const val UNITI = " .-\u00a0\u202f\u2010\u2011\u2012\u2013\u2212\u00ad\u2060\ufeff"

private fun legame(testo: String, da: Int, a: Int): Legame = when {
    a - da == 1 && testo[da] in " -" -> Legame.SEMPLICE
    a - da <= 3 && (da until a).all { testo[it] in UNITI || testo[it] in '\u2000'..'\u200b' } -> Legame.STRETTO
    a - da <= 12 && (da until a).all { testo[it].isWhitespace() } -> Legame.A_CAPO
    else -> Legame.NESSUNO
}

private fun gruppi(testo: String): List<Gruppo> = buildList {
    var i = 0
    while (i < testo.length) {
        if (!testo[i].isDigit()) { i++; continue }
        val da = i
        while (i < testo.length && testo[i].isDigit()) i++
        add(Gruppo(da, i, lastOrNull()?.let { legame(testo, it.a, da) } ?: Legame.NESSUNO))
    }
}

/** Quante cifre hanno le carte che cominciano così: la prima è la misura di quasi tutte. Vuoto: nessuna comincia così. */
private fun lunghezze(cifre: String): List<Int> {
    val quattro = cifre.take(4).toInt()
    val due = quattro / 100
    return when {
        cifre[0] == '4' -> listOf(16, 13, 19)
        due in 51..55 || quattro in 2221..2720 -> listOf(16)
        due == 34 || due == 37 -> listOf(15)
        due == 36 || due == 38 || quattro in 3000..3059 -> listOf(14, 16, 19)
        quattro in 3528..3589 || quattro == 6011 || due == 65 || quattro in 6440..6499 || due == 62 -> listOf(16, 17, 18, 19)
        due == 50 || due in 56..69 -> (13..19).toList()
        else -> emptyList()
    }
}

private fun controlla(cifre: String): Boolean {
    if (cifre.length !in 13..19 || cifre.all { it == cifre[0] }) return false
    return cifre.reversed().mapIndexed { i, c -> c.digitToInt().let { if (i % 2 == 0) it else if (it > 4) it * 2 - 9 else it * 2 } }.sum() % 10 == 0
}

private fun eUnaCarta(cifre: String) = controlla(cifre) && cifre.length in lunghezze(cifre)

/** Le forme in cui un numero spezzato su più righe o colonne è una carta, e non una tabella. */
private val FORME = listOf(listOf(4, 4, 4, 4), listOf(4, 6, 5))

private fun cifreDi(testo: String, da: Int, a: Int) = buildString { for (i in da until a) if (testo[i].isDigit()) append(testo[i].digitToInt()) }

fun senzaCarte(testo: String): String {
    val tutti = gruppi(testo)

    /** La carta che comincia dal gruppo [da], col gruppo che viene dopo. */
    fun carta(da: Int): Pair<IntRange, Int>? {
        var quante = 0
        var semplice = true
        var aCapo = false
        var trovata: Pair<IntRange, Int>? = null
        for (i in da until tutti.size) {
            val g = tutti[i]
            if (i > da) {
                if (g.prima == Legame.NESSUNO) break
                if (g.prima != Legame.SEMPLICE) semplice = false
                if (g.prima == Legame.A_CAPO) aCapo = true
            }
            quante += g.lungo
            if (quante > 19) break
            if (quante < 13) continue
            val suoi = tutti.subList(da, i + 1)
            // Tutta la fila, con spazi o trattini semplici: qui basta la cifra di controllo, chiunque l'abbia fatta.
            val intera = semplice && tutti[da].prima != Legame.SEMPLICE && tutti.getOrNull(i + 1)?.prima != Legame.SEMPLICE
            val scritta = if (aCapo) suoi.map { it.lungo } in FORME else suoi.all { it.lungo >= 3 }
            if (!intera && !scritta) continue
            val cifre = cifreDi(testo, tutti[da].da, g.a)
            if (intera && controlla(cifre) || scritta && eUnaCarta(cifre)) trovata = tutti[da].da until g.a to i + 1
        }
        if (trovata != null) return trovata
        // Attaccata ad altre cifre: in cima o in fondo al gruppo.
        val g = tutti[da]
        if (g.lungo < 15) return null
        val cifre = cifreDi(testo, g.da, g.a)
        lunghezze(cifre).firstOrNull()?.takeIf { it < cifre.length && eUnaCarta(cifre.take(it)) }?.let { return (g.da until g.da + it) to da + 1 }
        val fine = (14..16).firstOrNull { it < cifre.length && cifre.takeLast(it).let { c -> eUnaCarta(c) && lunghezze(c).first() == it } } ?: return null
        return (g.a - fine until g.a) to da + 1
    }

    val pulito = StringBuilder()
    var scritto = 0
    var i = 0
    while (i < tutti.size) {
        val trovata = carta(i)
        if (trovata != null) {
            pulito.append(testo, scritto, trovata.first.first).append("[numero di carta tolto]")
            scritto = trovata.first.last + 1
        }
        i = trovata?.second ?: (i + 1)
    }
    return pulito.append(testo, scritto, testo.length).toString()
}

/** Ciò che di una pagina può partire: senza chiavi, carte, password e codici d'accesso. */
internal fun Copertura.senzaSegreti(testo: String): String = copriPagina(senzaCarte(senzaChiavi(testo)))

/** Ciò che una pagina manda al modello: di chi è, e il suo testo. */
internal fun Copertura.comeParte(titolo: String, indirizzo: String, testo: String): String = senzaSegreti("Pagina web: $titolo\nIndirizzo: $indirizzo\n\n$testo")
