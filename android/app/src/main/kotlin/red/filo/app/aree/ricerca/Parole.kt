package red.filo.app.aree.ricerca

import red.filo.app.comune.erroriAllInizio
import red.filo.app.comune.erroriAmmessi
import red.filo.app.comune.normalizza

private val CAMBIO_DI_MAIUSCOLA = Regex("(?<=\\p{Ll})(?=\\p{Lu})")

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
