package red.filo.app.aree.mani

import red.filo.app.comune.Coperto
import red.filo.app.comune.Copertura

internal const val CARTA_COPERTA = "[carta coperta]"
internal const val IBAN_COPERTO = "[IBAN coperto]"

/** Codici, carte e IBAN, tolti da tutto ciò che esce da una lettura. Un testo dove non c'è niente da coprire resta com'è, lettera per lettera. */
internal class Velo(private val copertura: Copertura) {
    /** Insieme: il codice sta spesso lontano dalle parole che lo annunciano. */
    fun su(testi: List<String?>): List<Coperto> {
        val prima = testi.map { t -> t?.let(Segreti::copri) }
        return copertura.copri(prima).first.mapIndexed { i, c -> if (c.coperto) c else Coperto(prima[i], prima[i] != testi[i]) }
    }

    fun su(testo: String): String = su(listOf(testo)).single().testo.orEmpty()

    /** «Scrivo» davanti: un numero da solo in un campo è una quantità o un CAP, non per forza un codice. */
    fun copre(scritto: String) = su(listOf("Scrivo $scritto")).single().coperto
}

/** Carte e IBAN dentro un testo qualunque, per ciò che sono e non per come li chiama la schermata. Dei codici si occupa [Copertura]. */
internal object Segreti {
    private val CIFRE = Regex("(?<![\\p{L}\\p{N}])\\p{Nd}(?:[ \\-.]?\\p{Nd}){12,22}(?!\\p{Nd})")
    private val INIZIO_IBAN = Regex("(?<![\\p{L}\\p{N}])\\p{L}{2}\\p{Nd}{2}(?=[ \\-]?[\\p{L}\\p{N}])")
    private val LUNGO_CARTA = 13..19
    private val LUNGO_IBAN = 15..34

    fun copri(testo: String): String {
        val dove = iban(testo).map { it to IBAN_COPERTO } + carte(testo).map { it to CARTA_COPERTA }
        var esce = testo
        var ultimo = Int.MAX_VALUE
        for ((tratto, parola) in dove.sortedByDescending { it.first.first }) {
            if (tratto.last >= ultimo) continue
            esce = esce.replaceRange(tratto, parola)
            ultimo = tratto.first
        }
        return esce
    }

    fun ceNe(testo: String) = carte(testo).any() || iban(testo).any()

    /** Attaccate al numero possono esserci la scadenza e le tre cifre dietro: se dentro c'è una carta, si copre tutto il tratto. */
    private fun carte(testo: String): List<IntRange> = CIFRE.findAll(testo).filter { m ->
        val cifre = m.value.filter(Char::isDigit).map(Char::digitToInt)
        LUNGO_CARTA.any { n -> n <= cifre.size && (luhn(cifre.take(n)) || luhn(cifre.takeLast(n))) }
    }.map { it.range }.toList()

    private fun luhn(cifre: List<Int>) = cifre.any { it != 0 } && cifre.reversed().withIndex().sumOf { (i, c) -> if (i % 2 == 0) c else (c * 2).let { if (it > 9) it - 9 else it } } % 10 == 0

    private fun iban(testo: String): List<IntRange> = INIZIO_IBAN.findAll(testo).mapNotNull { m ->
        val scritto = StringBuilder()
        var fine = -1
        var i = m.range.first
        while (i < testo.length && scritto.length < LUNGO_IBAN.last) {
            val c = testo[i]
            if (c in 'A'..'Z' || c in 'a'..'z' || c.isDigit()) scritto.append(if (c.isDigit()) c.digitToInt().digitToChar() else c.uppercaseChar())
            else if (c !in " -" || i + 1 < testo.length && testo[i + 1] in " -") break
            if (scritto.length in LUNGO_IBAN && c !in " -" && (giusto(scritto) || scritto.length == ITALIANO && scritto.startsWith("IT"))) fine = i
            i++
        }
        if (fine < 0) null else m.range.first..fine
    }.toList()

    /** Un IBAN italiano con una cifra sbagliata resta un IBAN. */
    private const val ITALIANO = 27

    private fun giusto(iban: CharSequence): Boolean {
        var resto = 0
        for (c in iban.drop(4).toString() + iban.take(4)) resto = (if (c.isDigit()) resto * 10 + c.digitToInt() else resto * 100 + (c - 'A' + 10)) % 97
        return resto == 1
    }
}
