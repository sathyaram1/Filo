package red.filo.app.comune

import java.text.Normalizer

private val PAROLA = Regex("""[\p{L}\p{N}]+""")
private val PAROLA_COI_SEGNI = Regex("""[\p{L}\p{N}][\p{L}\p{N}\p{M}]*""")

/** Minuscolo e senza accenti, un carattere per ognuno: un posto trovato qui è lo stesso nel testo di partenza. */
fun piano(testo: String): String = buildString(testo.length) {
    for (c in testo) append((if (c < '\u0080') c else senzaAccento(c)).lowercaseChar())
}

/** Solo gli accenti si tolgono: una sillaba coreana si scompone in lettere, e la prima da sola sarebbe un'altra parola. */
private fun senzaAccento(c: Char): Char {
    val scomposto = Normalizer.normalize(c.toString(), Normalizer.Form.NFD)
    return if (scomposto.drop(1).all { it.category == CharCategory.NON_SPACING_MARK }) scomposto.first() else c
}

/** Dove cominciano e finiscono le parole di [testo] che iniziano come una di [cercate]. */
fun trovate(testo: String, cercate: List<String>): List<IntRange> =
    PAROLA.findAll(piano(testo)).mapNotNull { m -> cercate.filter { m.value.startsWith(it) }.maxOfOrNull { it.length }?.let { m.range.first until m.range.first + it } }.toList()

/** Le parole di una frase cercata, come le confronta [trovate]. */
fun paroleDi(frase: String): List<String> = PAROLA.findAll(piano(Normalizer.normalize(frase, Normalizer.Form.NFC))).map { it.value }.distinct().toList()

/**
 * Le parole di una frase con gli accenti che hanno, per un indice di SQLite: quali togliere lo decide lui, con la stessa
 * regola con cui li ha tolti dal testo. Minuscole e senza altri segni: nessuna gli arriva come un comando.
 */
fun parolePerLIndice(frase: String): List<String> = PAROLA_COI_SEGNI.findAll(frase).map { it.value.lowercase() }.distinct().toList()
