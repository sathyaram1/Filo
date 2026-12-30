package red.filo.app.aree.browser

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import red.filo.app.comune.contratti.Permesso

/** Ciò che un sito può chiedere del telefono. [vuole]: come lo si legge nella domanda. Il nome del valore si salva. */
enum class DelSito(val vuole: String, val nome: String, val serve: String, val permessi: List<Permesso>) {
    FOTOCAMERA("la fotocamera", "Fotocamera", "Il sito vede ciò che inquadri finché la pagina resta aperta.", listOf(Permesso.FOTOCAMERA)),
    MICROFONO("il microfono", "Microfono", "Il sito sente ciò che dici finché la pagina resta aperta.", listOf(Permesso.MICROFONO)),
    POSIZIONE("sapere dove sei", "Posizione", "Il sito riceve il punto in cui ti trovi adesso.", listOf(Permesso.POSIZIONE)),
}

/** Le scelte fatte per ogni sito: ciò che può usare, e dove la pubblicità passa. Quelle fatte in incognito non arrivano qui. */
class Siti(contesto: Context) {
    private val scritte: SharedPreferences = contesto.getSharedPreferences("browser_siti", Context.MODE_PRIVATE)
    private val _cambi = MutableStateFlow(0)
    val cambi: StateFlow<Int> = _cambi

    /** Nullo se non si è mai scelto. [origine]: schema, nome e porta, perché lo stesso nome senza protezione è un altro sito. */
    fun puo(origine: String, cosa: DelSito): Boolean? = "$origine|${cosa.name}".let { if (it in scritte) scritte.getBoolean(it, false) else null }

    fun scrivi(origine: String, cosa: DelSito, si: Boolean?) = cambia { if (si == null) remove("$origine|${cosa.name}") else putBoolean("$origine|${cosa.name}", si) }

    fun conPubblicita(): Set<String> = scritte.getStringSet(PUBBLICITA, null).orEmpty()

    /** Il sì di un sito vale per ogni sua parte: per fermarla in una si toglie a chi l'ha dato. */
    fun lasciaPassare(ospite: String, si: Boolean) = cambia { putStringSet(PUBBLICITA, if (si) conPubblicita() + ospite else conPubblicita() - suffissi(ospite).toSet()) }

    fun dimentica(origine: String) = cambia { DelSito.entries.forEach { remove("$origine|${it.name}") } }

    private fun cambia(come: SharedPreferences.Editor.() -> Unit) {
        scritte.edit().apply(come).apply()
        _cambi.value++
    }

    private companion object {
        const val PUBBLICITA = "pubblicita"
    }
}
