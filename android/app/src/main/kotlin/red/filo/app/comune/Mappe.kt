package red.filo.app.comune

import android.content.Intent
import android.net.Uri
import androidx.core.net.toUri

/** Le strade per aprire le mappe su [luogo], in ordine: l'app, poi il browser. */
fun versoLeMappe(luogo: String): List<Intent> = Uri.encode(luogo).let { meta ->
    listOf("geo:0,0?q=$meta", "https://www.google.com/maps/search/?api=1&query=$meta").map { Intent(Intent.ACTION_VIEW, it.toUri()) }
}
