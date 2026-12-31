package red.filo.app.comune

import kotlin.math.abs
import kotlin.math.min
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Origine

// Quale app vuole dire chi la nomina: uguale per chi la apre e per chi la usa al posto dell'utente.

/** Un errore di battitura: una lettera in più, in meno, sbagliata, o due vicine scambiate. */
internal fun unaLetteraDiDifferenza(a: String, b: String): Boolean {
    if (a == b || abs(a.length - b.length) > 1) return false
    val i = a.indices.find { it >= b.length || a[it] != b[it] } ?: return true
    if (a.length != b.length) return if (a.length > b.length) a.substring(i + 1) == b.substring(i) else a.substring(i) == b.substring(i + 1)
    if (a.substring(i + 1) == b.substring(i + 1)) return true
    return i + 1 < min(a.length, b.length) && a[i] == b[i + 1] && a[i + 1] == b[i] && a.substring(i + 2) == b.substring(i + 2)
}

/**
 * [scritta] è [giusta] con un errore di battitura. In italiano cambiare l'ultima lettera, o la prima, fa spesso un'altra
 * parola («spegne», «veglia»): quello non è un errore.
 */
internal fun storpiata(scritta: String, giusta: String): Boolean =
    scritta.length >= 4 && giusta.length >= 5 && scritta[0] == giusta[0] && unaLetteraDiDifferenza(scritta, giusta) &&
        !(scritta.length == giusta.length && scritta.dropLast(1) == giusta.dropLast(1))

private fun attaccate(nome: String) = nome.replace(" ", "")

/** Solo un nome lungo: fra due corti una lettera cambia l'app. Entrambi già passati da [normalizza]. */
private fun storpiato(detto: String, nome: String) = nome.length >= 6 && storpiata(detto, nome)

/** [frase] nomina l'app che si chiama [nome]: tutto il nome, anche attaccato o con un errore di battitura. */
internal fun nominaApp(frase: String, nome: String): Boolean {
    val cercata = normalizza(nome).ifEmpty { return false }
    val parole = normalizza(frase).split(' ')
    return parole.windowed(cercata.count { it == ' ' } + 1).any { p -> p.joinToString(" ").let { it == cercata || storpiato(it, cercata) } } || attaccate(cercata) in parole
}

/** Il più usato, se ce n'è uno: fra due alla pari sceglierebbe il caso, e allora si chiede. */
internal suspend fun <T> List<T>.piuUsato(uso: suspend (T) -> Int): T? {
    if (size < 2) return firstOrNull()
    val conti = map { it to uso(it) }.sortedByDescending { it.second }
    return conti[0].first.takeIf { conti[0].second > conti[1].second }
}

/** Cerca fra [tutte] le app quella che qualcuno ha nominato. */
internal class NomiDiApp<A>(private val servizi: Servizi, private val nome: (A) -> String, private val pacchetto: (A) -> String) {
    /** Quelle che si chiamano proprio così, o che l'utente ha imparato a Filo a chiamare così. */
    suspend fun chiamate(detto: String, tutte: List<A>): List<A> {
        val cercata = normalizza(detto).ifEmpty { return emptyList() }
        return tutte.filter { normalizza(nome(it)) == cercata }.ifEmpty { tutte.filter { attaccate(normalizza(nome(it))) == attaccate(cercata) } }.ifEmpty {
            val imparate = servizi.ricerca.leggi().filter { v -> v.parole.any { it.origine != Origine.NOME && normalizza(it.testo) == cercata } }
                .mapNotNull { (it.apri as? Apertura.App)?.pacchetto }
            tutte.filter { pacchetto(it) in imparate }
        }
    }

    fun storpiate(detto: String, tutte: List<A>): List<A> = normalizza(detto).let { d -> tutte.filter { storpiato(d, normalizza(nome(it))) } }

    suspend fun cerca(detto: String, tutte: List<A>): List<A> {
        val parole = normalizza(detto).split(' ').filter { it.isNotEmpty() }
        return chiamate(detto, tutte).ifEmpty { storpiate(detto, tutte) }.ifEmpty {
            tutte.filter { app -> parole.isNotEmpty() && normalizza(nome(app)).split(' ').let { sue -> parole.all { p -> sue.any { it == p || p.length >= 3 && it.startsWith(p) } } } }
        }
    }
}
