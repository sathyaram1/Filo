package red.filo.app.aree.browser

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.net.toUri

// I link di una pagina verso altre app: numeri, posta, mappe, pagamenti.

/** Schemi che non portano a un'altra app: leggono i file del telefono, eseguono codice, o bussano a Filo. */
private val MAI = setOf("file", "content", "javascript", "data", "blob", "about", "chrome", "android.resource", "filo-evento", "filesystem", "view-source")

/** Un link `intent:` è scritto dal sito: si tiene cosa vuole aprire e si toglie ogni modo di scegliere una parte interna di un'app. */
fun versoUnAltraApp(indirizzo: String, nostro: String): Intent? {
    val schema = indirizzo.substringBefore(':', "").lowercase()
    if (schema.isEmpty() || schema in MAI) return null
    // La chiamata la fa partire l'utente: qui si scrive solo il numero.
    if (schema == "tel") return Intent(Intent.ACTION_DIAL, indirizzo.toUri()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    val intento = runCatching { if (schema == "intent") Intent.parseUri(indirizzo, Intent.URI_INTENT_SCHEME) else Intent(Intent.ACTION_VIEW, indirizzo.toUri()) }.getOrNull() ?: return null
    if (intento.`package` == nostro || intento.scheme?.lowercase() in MAI) return null
    intento.component = null
    intento.selector = null
    intento.clipData = null
    intento.flags = Intent.FLAG_ACTIVITY_NEW_TASK
    return intento.addCategory(Intent.CATEGORY_BROWSABLE)
}

/** Un link fatto per un'app che non ne nomina nessuna, e porta a una pagina del web: è un link come gli altri. */
fun paginaDi(intento: Intent): String? = intento.dataString?.takeIf { intento.action == Intent.ACTION_VIEW && intento.`package` == null && eWeb(it) }

/** Ciò che un sito ha scritto da sé, e che solo la sua pagina sa leggere. */
fun fattoDalSito(indirizzo: String): Boolean = indirizzo.substringBefore(':').lowercase() in setOf("blob", "data", "filesystem")

/** Dove andare se l'app non c'è: lo dice il sito, e può essere solo una pagina web. */
fun ripiegoDi(intento: Intent): String? = runCatching { intento.getStringExtra("browser_fallback_url") }.getOrNull()?.takeIf(::eWeb)

/** → falso se nel telefono non c'è un'app per questo. */
fun Context.esce(intento: Intent): Boolean = try {
    startActivity(Intent(intento).apply { removeExtra("browser_fallback_url") })
    true
} catch (_: ActivityNotFoundException) {
    false
} catch (_: SecurityException) {
    false
}

/** Un browser che non è Filo, per i siti che da qui non funzionano: quello predefinito se è un altro, se no il primo. */
fun Context.inUnAltroBrowser(indirizzo: String): Boolean {
    val vuoto = Intent(Intent.ACTION_VIEW, "https://".toUri()).addCategory(Intent.CATEGORY_BROWSABLE)
    val altri = packageManager.queryIntentActivities(vuoto, PackageManager.MATCH_ALL).map { it.activityInfo }.filter { it.packageName != packageName }
    val predefinito = packageManager.resolveActivity(vuoto, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName
    val scelto = altri.find { it.packageName == predefinito } ?: altri.firstOrNull() ?: return false
    return esce(Intent(Intent.ACTION_VIEW, indirizzo.toUri()).setClassName(scelto.packageName, scelto.name).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}
