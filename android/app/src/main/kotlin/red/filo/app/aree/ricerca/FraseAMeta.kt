package red.filo.app.aree.ricerca

import android.content.Context
import androidx.core.content.edit
import red.filo.app.comune.Bozza
import red.filo.app.comune.archivio.allegatiDaTesto
import red.filo.app.comune.archivio.allegatiInTesto

/** La frase lasciata nella barra uscendo: la barra torna vuota, e lei si ritrova toccandola. Ce n'è una sola, l'ultima. */
class FraseAMeta(contesto: Context) {
    private val file = contesto.getSharedPreferences("ricerca", Context.MODE_PRIVATE)

    var contenuto: Bozza.Contenuto?
        get() = Bozza.Contenuto(
            file.getString("testo", null).orEmpty(),
            // Allegati che non si leggono più non si portano via la frase.
            runCatching { allegatiDaTesto(file.getString("allegati", null) ?: "[]") }.getOrDefault(emptyList()),
        ).takeIf { it.piena }
        set(nuovo) = file.edit {
            putString("testo", nuovo?.testo)
            putString("allegati", nuovo?.let { allegatiInTesto(it.allegati) })
        }
}

val Bozza.Contenuto.piena get() = testo.isNotBlank() || allegati.isNotEmpty()
