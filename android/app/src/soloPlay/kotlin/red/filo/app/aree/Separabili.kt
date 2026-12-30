package red.filo.app.aree

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.core.net.toUri
import java.io.OutputStream
import red.filo.app.comune.Area
import red.filo.app.comune.componenti.comandoNudo

val SEPARABILI: List<Area> = emptyList()

/** Google vieta a un'app del Play Store di aggiornarsi da sola: una versione corretta si cerca lì. */
@Suppress("UNUSED_PARAMETER") // La stessa firma dell'altra edizione.
fun usciteDiRiserva(attivita: ComponentActivity, scriviDati: (Context, OutputStream) -> Unit, elenco: () -> View?): View =
    attivita.comandoNudo("Cerca una versione corretta nel Play Store") {
        try {
            attivita.startActivity(Intent(Intent.ACTION_VIEW, "market://details?id=${attivita.packageName}".toUri()))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(attivita, "Qui il Play Store non si apre: cercalo fra le app", Toast.LENGTH_LONG).show()
        }
    }
