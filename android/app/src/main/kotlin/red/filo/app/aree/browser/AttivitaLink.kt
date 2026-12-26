package red.filo.app.aree.browser

import android.os.Bundle
import androidx.activity.ComponentActivity

/** Riceve i link aperti dalle altre app. Per ora si chiude. */
class AttivitaLink : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        finish()
    }
}
