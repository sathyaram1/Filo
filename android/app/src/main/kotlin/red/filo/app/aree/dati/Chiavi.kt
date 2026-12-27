package red.filo.app.aree.dati

import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Impostazione

internal const val CHIAVE_TOLTA = "[chiave tolta]"

/**
 * Le forme note di una chiave: le stesse di `FORME_CHIAVE` in src/shared/guardianoStatico.js, da tenere uguali. Una chiave
 * può essere finita in una frase o in una notifica, e lì nessuno sa più che lo era.
 */
private val FORME = Regex(
    listOf(
        "sk-[A-Za-z0-9_-]{16,}",
        "(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{10,}",
        "gh[pousr]_[A-Za-z0-9]{20,}",
        "github_pat_[A-Za-z0-9_]{20,}",
        "xox[baprs]-[A-Za-z0-9-]{10,}",
        "AIza[A-Za-z0-9_-]{20,}",
        "AKIA[A-Z0-9]{12,}",
        "glpat-[A-Za-z0-9_-]{20,}",
        "tvly-[A-Za-z0-9_-]{16,}",
        "eyJ[A-Za-z0-9_-]{10,}\\.eyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}",
    ).joinToString("|", "\\b(?:", ")"),
)

/** Toglie le chiavi da ogni testo che va nel file. [segrete]: quelle che l'app conosce, di qualunque forma siano. */
internal class SenzaChiavi(private val segrete: List<String>) {
    fun pulito(testo: String): String {
        var senza = testo
        for (chiave in segrete) senza = senza.replace(chiave, CHIAVE_TOLTA)
        return FORME.replace(senza, CHIAVE_TOLTA)
    }

    /** Un testo alla volta: tolta dal JSON intero, una chiave lunga uguale al nome di un campo lo romperebbe. */
    fun pulito(valore: Any?): Any? = when (valore) {
        is String -> pulito(valore)
        is JSONObject -> valore.also { o -> o.keys().asSequence().toList().forEach { o.put(it, pulito(o.get(it))) } }
        is JSONArray -> valore.also { a -> repeat(a.length()) { a.put(it, pulito(a.get(it))) } }
        else -> valore
    }
}

/** Più corta di così una parola segreta sta anche dentro altre parole, e toglierla rovinerebbe il testo. */
private const val CHIAVE_PIU_CORTA = 8

internal fun Servizi.senzaChiavi() = SenzaChiavi(
    aree.impostazioni.filter { it.segreta }.map { inTesto(it) }.filter { it.length >= CHIAVE_PIU_CORTA }.sortedByDescending { it.length },
)

internal fun <T : Any> Servizi.inTesto(impostazione: Impostazione<T>): String = impostazione.inTesto(impostazioni.leggi(impostazione))
