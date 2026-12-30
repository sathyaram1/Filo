package red.filo.app.comune.contratti

/** Al posto di una chiave resta scritto che c'era: mai un taglio muto. */
const val CHIAVE_TOLTA = "[chiave tolta]"

/** Quella che fa rispondere Filo: è l'unica che si può usare. */
val CHIAVE_DI_ANTHROPIC = Regex("""sk-ant-[A-Za-z0-9_-]{16,}""")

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

fun haChiavi(testo: String): Boolean = CHIAVI in testo

/** Ciò che esce dal telefono o si scrive in un file passa di qui. */
fun senzaChiavi(testo: String): String = CHIAVI.replace(testo, CHIAVE_TOLTA)

/** Oltre alla chiave non c'è niente. */
fun soloChiavi(testo: String): Boolean = haChiavi(testo) && CHIAVI.replace(testo, "").isBlank()

/** Le parole che un allegato porta con sé, dove può esserci una chiave. */
val Allegato.scritto: String get() = when (this) {
    is Allegato.Testo -> testo
    is Allegato.Link -> "$indirizzo ${titolo.orEmpty()}"
    is Allegato.File -> "$indirizzo $nome"
    is Allegato.Immagine -> indirizzo
}

/** Gli allegati com'erano, senza chiavi. Uno che era solo la chiave se ne va con lei, e così un file che ce l'ha nell'indirizzo: cambiato non si aprirebbe. */
fun senzaChiavi(allegati: List<Allegato>): List<Allegato> = allegati.mapNotNull { a ->
    when {
        !haChiavi(a.scritto) -> a
        soloChiavi(a.scritto) -> null
        a is Allegato.Testo -> Allegato.Testo(senzaChiavi(a.testo))
        a is Allegato.Link -> Allegato.Link(senzaChiavi(a.indirizzo), a.titolo?.let(::senzaChiavi))
        a is Allegato.File -> a.copy(nome = senzaChiavi(a.nome)).takeIf { !haChiavi(a.indirizzo) }
        else -> null
    }
}
