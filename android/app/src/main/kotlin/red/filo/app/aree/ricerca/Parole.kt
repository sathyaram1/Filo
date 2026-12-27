package red.filo.app.aree.ricerca

import java.text.Normalizer
import java.util.Locale

private val SEGNI = Regex("\\p{M}+")
private val NON_LETTERE = Regex("[^\\p{L}\\p{N}]+")
private val CAMBIO_DI_MAIUSCOLA = Regex("(?<=\\p{Ll})(?=\\p{Lu})")

/** Minuscolo, senza accenti e segni, con uno spazio fra le parole. Un nome di soli simboli resta com'è: si cerca così. */
fun normalizza(testo: String): String {
    val senzaAccenti = SEGNI.replace(Normalizer.normalize(testo, Normalizer.Form.NFKD), "").lowercase(Locale.ROOT).replace("ß", "ss")
    return NON_LETTERE.replace(senzaAccenti, " ").trim().ifEmpty { testo.trim() }
}

/** Un nome pronto da confrontare: [attaccato] trova «youtube» in «You Tube», [pezzi] trova «tube» in «YouTube». */
class Nome(originale: String) {
    val intero = normalizza(originale)
    val parole = intero.split(' ').filter { it.isNotEmpty() }
    val attaccato = parole.joinToString("")
    val pezzi = originale.split(' ').flatMap { parola -> parola.split(CAMBIO_DI_MAIUSCOLA).let { if (it.size > 1) it.map(::normalizza) else emptyList() } }.filter { it.isNotEmpty() }
    val iniziali = (if (parole.size > 1) parole else pezzi).joinToString("") { it.take(1) }

    /** Il nome attaccato a partire da ogni parola dopo la prima: «dangelo» trova «Beatrice D'Angelo». */
    val code = (1 until parole.size).map { parole.drop(it).joinToString("") }

    class Corretto(val errori: Int, val dallInizio: Boolean)

    /** Ogni parola di [cercate] comincia una parola diversa di questo nome. → la prima parola presa dalla prima cercata, o -1. */
    fun cominciano(cercate: List<String>): Int = appaia(cercate.size) { i, j -> parole[j].startsWith(cercate[i]) }

    /** Come [cominciano], perdonando gli errori. Nullo se non somiglia, o se di errori non ce ne sono. */
    fun correggendo(cercate: List<String>): Corretto? {
        var errori = 0
        var prima = -1
        val usate = BooleanArray(parole.size)
        for (cercata in cercate) {
            var quale = -1
            var meno = erroriAmmessi(cercata.length) + 1
            for (j in parole.indices) if (!usate[j]) {
                val quanti = erroriAllInizio(cercata, parole[j], meno - 1)
                if (quanti in 0 until meno) { meno = quanti; quale = j }
            }
            if (quale < 0) return null
            if (prima < 0) prima = quale
            usate[quale] = true
            errori += meno
        }
        return if (errori == 0) null else Corretto(errori, prima == 0)
    }

    private fun appaia(quante: Int, vanno: (Int, Int) -> Boolean): Int {
        if (quante > parole.size) return -1
        val usate = BooleanArray(parole.size)
        fun prova(i: Int): Boolean = i == quante || parole.indices.any { j ->
            !usate[j] && vanno(i, j) && run { usate[j] = true; prova(i + 1) || run { usate[j] = false; false } }
        }
        for (j in parole.indices) if (vanno(0, j)) {
            usate[j] = true
            if (prova(1)) return j
            usate[j] = false
        }
        return -1
    }
}

/** Quanti errori si perdonano: con tre lettere una correzione trova quasi tutto, e se ne tiene conto in `Motore`. */
fun erroriAmmessi(lettere: Int): Int = when {
    lettere < 3 -> 0
    lettere < 6 -> 1
    lettere < 10 -> 2
    else -> 3
}

/**
 * Quanti errori fra [cercata] e l'inizio di [parola] che le somiglia di più: una lettera saltata, in più, sbagliata o
 * scambiata con la vicina vale uno. Oltre [massimo], -1.
 */
fun erroriAllInizio(cercata: String, parola: String, massimo: Int): Int {
    if (massimo < 0 || parola.length < cercata.length - massimo) return -1
    // Su parole corte la prima lettera deve reggere, giusta o scambiata con la seconda: se no ogni parola somiglia a tutte.
    val scambiate = cercata.length > 1 && parola.length > 1 && parola[0] == cercata[1] && parola[1] == cercata[0]
    if (cercata.length < 5 && parola[0] != cercata[0] && !scambiate) return -1
    val fino = minOf(parola.length, cercata.length + massimo)
    var dueFa = IntArray(fino + 1)
    var prima = IntArray(fino + 1) { it }
    for (i in 1..cercata.length) {
        val riga = IntArray(fino + 1)
        riga[0] = i
        var minimo = i
        for (j in 1..fino) {
            var costo = minOf(prima[j] + 1, riga[j - 1] + 1, prima[j - 1] + if (cercata[i - 1] == parola[j - 1]) 0 else 1)
            if (i > 1 && j > 1 && cercata[i - 1] == parola[j - 2] && cercata[i - 2] == parola[j - 1]) costo = minOf(costo, dueFa[j - 2] + 1)
            riga[j] = costo
            minimo = minOf(minimo, costo)
        }
        if (minimo > massimo) return -1
        dueFa = prima
        prima = riga
    }
    return prima.min().takeIf { it <= massimo } ?: -1
}
