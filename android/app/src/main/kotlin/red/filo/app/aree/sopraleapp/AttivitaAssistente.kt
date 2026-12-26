package red.filo.app.aree.sopraleapp

import android.os.Bundle
import androidx.activity.ComponentActivity

/** Si apre col gesto dell'assistente. Non legge lo schermo. Per ora si chiude. */
class AttivitaAssistente : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        finish()
    }
}
