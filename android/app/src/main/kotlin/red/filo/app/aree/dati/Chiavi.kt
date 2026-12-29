package red.filo.app.aree.dati

import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CHIAVE_TOLTA
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.senzaChiavi

/** Toglie le chiavi da ogni testo che va nel file. [segrete]: quelle che l'app conosce, di qualunque forma siano. */
internal class SenzaChiavi(private val segrete: List<String>) {
    fun pulito(testo: String): String {
        var senza = testo
        for (chiave in segrete) senza = senza.replace(chiave, CHIAVE_TOLTA)
        return senzaChiavi(senza)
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
