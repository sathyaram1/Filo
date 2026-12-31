package red.filo.app.aree.azioni

import java.text.Normalizer

private val SEGNI = Regex("""\p{M}+""")
internal fun senzaAccenti(testo: String): String = Normalizer.normalize(testo.lowercase(), Normalizer.Form.NFD).replace(SEGNI, "")

internal fun String.maiuscola() = replaceFirstChar(Char::uppercase)

private val NON_LETTERE = Regex("""[^\p{L}\p{N}]+""")

/** Un nome ridotto a ciò che conta per confrontarlo: minuscole senza accenti e segni, uno spazio fra le parole. */
internal fun chiave(nome: String): String = senzaAccenti(nome).replace(NON_LETTERE, " ").trim()
