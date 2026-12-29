package red.filo.app.comune

import android.content.Context
import androidx.core.content.edit
import org.json.JSONArray
import org.json.JSONObject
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

    /** Senza le lettere di una ricerca. */
    val frasi: List<Bozza.Contenuto> get() = leggi().filter { !it.lettere }.map { it.contenuto }

    /** [lettere]: serviva solo a trovare una cosa. Senza un tetto, che toglierebbe una frase di nascosto. */
    fun lascia(com: Bozza.Contenuto, lettere: Boolean) {
        val contenuto = com.senzaLeChiavi()
        if (contenuto.piena) cambia { mie -> listOf(Lasciata(contenuto, lettere)) + mie.filter { it.contenuto != contenuto && !(lettere && it.lettere) } }
    }

    /** Frasi di un altro giorno: dopo quelle di qui, che sono più recenti. */
    fun aggiungi(frasi: List<Bozza.Contenuto>) = cambia { mie -> mie + (frasi - mie.map { it.contenuto }.toSet()).map { Lasciata(it, lettere = false) } }

    fun togli(contenuto: Bozza.Contenuto) = cambia { mie -> mie.filter { it.contenuto != contenuto } }

    /** La ricerca scrive mentre si usa la barra, una copia rimessa mentre lavora in sottofondo. */
    private fun cambia(come: (List<Lasciata>) -> List<Lasciata>) = synchronized(turno) { val p = leggi(); val d = come(p); println("CAMBIA ${p.map { it.contenuto }} -> ${d.map { it.contenuto }} " + Throwable().stackTrace.drop(1).filter { "red.filo" in it.className }.take(6)); scrivi(d) }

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
        val turno = Any()
    }
}

val Bozza.Contenuto.piena get() = testo.isNotBlank() || allegati.isNotEmpty()

/** Ogni frase scritta e non mandata, nella barra o messa da parte. Dai file: la chiede anche la casa di riserva. */
fun frasiNonMandate(contesto: Context): List<Bozza.Contenuto> {
    val (nellaBarra, lasciate) = bozzaSalvata(contesto)
    return (listOf(nellaBarra) + FrasiAMeta(contesto).frasi + lasciate.map { it.contenuto }).filter { it.piena }.distinct()
}
