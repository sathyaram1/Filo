package red.filo.app.comune

import java.text.Normalizer

private val PAROLA = Regex("""[\p{L}\p{N}]+""")

/** Minuscolo e senza accenti, un carattere per ognuno: un posto trovato qui è lo stesso nel testo di partenza. */
fun piano(testo: String): String = buildString(testo.length) {
    for (c in testo) append(if (c < '\u0080') c.lowercaseChar() else Normalizer.normalize(c.toString(), Normalizer.Form.NFD).first().lowercaseChar())
}

/** Dove cominciano e finiscono le parole di [testo] che iniziano come una di [cercate]. */
fun trovate(testo: String, cercate: List<String>): List<IntRange> =
    PAROLA.findAll(piano(testo)).mapNotNull { m -> cercate.filter { m.value.startsWith(it) }.maxOfOrNull { it.length }?.let { m.range.first until m.range.first + it } }.toList()

/** Le parole di una frase cercata, come le confronta [trovate]. */
fun paroleDi(frase: String): List<String> = PAROLA.findAll(piano(Normalizer.normalize(frase, Normalizer.Form.NFC))).map { it.value }.distinct().toList()
