package red.filo.app.comune

import android.content.Intent
import android.net.Uri
import androidx.core.net.toUri

/** Le strade per aprire le mappe su [luogo], in ordine: l'app, poi il browser. [punto]: le coordinate, se si sanno. */
fun versoLeMappe(luogo: String, punto: String? = null): List<Intent> = listOf(
    "geo:${punto ?: "0,0"}?q=${Uri.encode(luogo)}", "https://www.google.com/maps/search/?api=1&query=${Uri.encode(punto ?: luogo)}",
).map { Intent(Intent.ACTION_VIEW, it.toUri()) }
