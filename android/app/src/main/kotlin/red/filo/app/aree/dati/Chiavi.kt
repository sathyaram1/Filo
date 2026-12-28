package red.filo.app.aree.dati

import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Impostazione

internal const val CHIAVE_TOLTA = "[chiave tolta]"

// Una chiave può essere finita in una frase o in una notifica, e lì nessuno sa più che lo era: si riconosce dalla forma. I
// due elenchi sono quelli di src/shared/guardianoStatico.js (sentinella in tests/unit/android.test.mjs).
private val FORME_CHIAVE = listOf(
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
)

/** Come comincia una chiave privata a cui manca l'intestazione. */
private val INIZI_CHIAVE = listOf(
    "MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg",
    "MEECAQAwEwYHKoZIzj0CAQYIKoZIzj0DAQcEJzAlAgEBBC[A-D]",
    "MIG2AgEAMBAGByqGSM49AgEGBSuBBAAiBIGeMIGbAgEBBD[A-D]",
    "MIHuAgEAMBAGByqGSM49AgEGBSuBBAAjBIHWMIHTAgEBBE[I-L]",
    "MIGEAgEAMBAGByqGSM49AgEGBSuBBAAKBG0wawIBAQQg",
    "MII[A-Za-z0-9+/]{3}IBADANBgkqhkiG9w0BAQEFAASC[A-Za-z0-9+/]{3}wg[A-Za-z0-9+/]{3}AgEAAo[GI]",
    "MC4CAQAwBQYDK2VwBCIEI",
    "MII[A-Za-z0-9+/]{2}[AQgw]IBAAK[BC]",
    "MH[cQ]CAQEEI", "MIGkAgEBBD[A-D]", "MIHcAgEBBE[I-L]",
    "b3BlbnNzaC1rZXktdjEA",
)

/** A capo, anche come lo scrive un JSON incollato. */
private const val A_CAPO = """(?:\r?\n|\\n)"""

/**
 * I gruppi ripetuti non tornano indietro (`*+`): su un testo lunghissimo finirebbero la pila. Di una chiave con l'intestazione
 * va via tutto fino alla sua fine, o, se il testo è tagliato prima, tutte le sue righe.
 */
private val CHIAVI = Regex(
    """-----BEGIN [A-Z ]{0,64}PRIVATE KEY-----(?:[\s\S]{0,20000}?-----END [A-Z ]{0,64}PRIVATE KEY-----|(?:(?:\s|\\n)*+[A-Za-z0-9+/=]{16,}+)*+)""" +
        INIZI_CHIAVE.joinToString("|", """|\b(?:""", """)(?=[A-Za-z0-9+/\r\n\\]{20})[A-Za-z0-9+/]*+(?:$A_CAPO[A-Za-z0-9+/]++)*+=*+""") +
        FORME_CHIAVE.joinToString("|", """|\b(?:""", ")"),
)

/** Toglie le chiavi da ogni testo che va nel file. [segrete]: quelle che l'app conosce, di qualunque forma siano. */
internal class SenzaChiavi(private val segrete: List<String>) {
    fun pulito(testo: String): String {
        var senza = testo
        for (chiave in segrete) senza = senza.replace(chiave, CHIAVE_TOLTA)
        return CHIAVI.replace(senza, CHIAVE_TOLTA)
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

internal fun Servizi.senzaChiavi() = senzaChiavi(aree.impostazioni.filter { it.segreta }.map { inTesto(it) })

internal fun senzaChiavi(segrete: List<String>) = SenzaChiavi(segrete.filter { it.length >= CHIAVE_PIU_CORTA }.sortedByDescending { it.length })

internal fun <T : Any> Servizi.inTesto(impostazione: Impostazione<T>): String = impostazione.inTesto(impostazioni.leggi(impostazione))
