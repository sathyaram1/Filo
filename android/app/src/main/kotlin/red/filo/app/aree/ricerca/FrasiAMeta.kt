package red.filo.app.aree.ricerca

import android.content.Context
import androidx.core.content.edit
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Bozza
import red.filo.app.comune.archivio.allegatiDaTesto
import red.filo.app.comune.archivio.allegatiInTesto

/**
 * Ciò che era nella barra uscendo: la barra torna vuota, e lui si ritrova toccandola. Le frasi restano finché non si
 * riprendono o si tolgono; delle lettere di una ricerca restano solo le ultime, dopo le frasi: mai al loro posto.
 */
class FrasiAMeta(contesto: Context) {
    private class Lasciata(val contenuto: Bozza.Contenuto, val lettere: Boolean)

    private val file = contesto.getSharedPreferences("ricerca", Context.MODE_PRIVATE)

    /** Dalla più recente. */
    val tutte: List<Bozza.Contenuto> get() = leggi().sortedBy { it.lettere }.map { it.contenuto }

    /** [lettere]: serviva solo a trovare una cosa. */
    fun lascia(contenuto: Bozza.Contenuto, lettere: Boolean) = scrivi(
        (listOf(Lasciata(contenuto, lettere)) + leggi().filter { it.contenuto != contenuto && !(lettere && it.lettere) }).take(QUANTE),
    )

    fun togli(contenuto: Bozza.Contenuto) = scrivi(leggi().filter { it.contenuto != contenuto })

    private fun leggi(): List<Lasciata> = runCatching {
        val righe = JSONArray(file.getString("frasi", null) ?: "[]")
        List(righe.length()) { righe.getJSONObject(it) }.map { o ->
            // Allegati che non si leggono più non si portano via la frase.
            val allegati = runCatching { allegatiDaTesto(o.getString("allegati")) }.getOrDefault(emptyList())
            Lasciata(Bozza.Contenuto(o.getString("testo"), allegati), o.getBoolean("lettere"))
        }.filter { it.contenuto.piena }
    }.getOrDefault(emptyList())

    private fun scrivi(frasi: List<Lasciata>) = file.edit {
        putString("frasi", JSONArray(frasi.map {
            JSONObject().put("testo", it.contenuto.testo).put("allegati", allegatiInTesto(it.contenuto.allegati)).put("lettere", it.lettere)
        }).toString())
    }

    private companion object {
        /** Più di quante se ne lascino in mesi senza toccarle. */
        const val QUANTE = 50
    }
}

val Bozza.Contenuto.piena get() = testo.isNotBlank() || allegati.isNotEmpty()
