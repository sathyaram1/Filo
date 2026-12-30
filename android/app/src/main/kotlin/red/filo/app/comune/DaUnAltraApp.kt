package red.filo.app.comune

import android.content.ContentResolver
import android.net.Uri

/**
 * Un'app può nominare un file di Filo, che Filo sa leggere e lei no: finirebbe nella barra, o a un sito, come se l'avesse
 * dato lei. Con `file://` nominerebbe qualunque file di Filo.
 */
fun siPuoPrendere(da: Uri, pacchetto: String): Boolean =
    da.scheme == ContentResolver.SCHEME_CONTENT && da.authority.orEmpty().substringAfterLast('@').let { it.isNotEmpty() && it != pacchetto && !it.startsWith("$pacchetto.") }
