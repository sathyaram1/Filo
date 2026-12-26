package red.filo.app.aree.condividere

import android.os.Bundle
import androidx.activity.ComponentActivity

/** Riceve ciò che un'altra app condivide, e il testo selezionato (`TestoSelezionato` nel manifesto). Per ora si chiude. */
class AttivitaCondividi : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        finish()
    }
}
