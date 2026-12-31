package red.filo.app.aree.impegni

import android.app.TimePickerDialog
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import java.time.LocalTime
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import red.filo.app.comune.servizi

/** L'orologio di Android sopra ciò che c'era, per correggere l'ora di un impegno: il giorno resta quello. */
class CambiaOra : ComponentActivity() {
    private var orologio: TimePickerDialog? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val chiave = intent.getStringExtra(CHI) ?: return finish()
        val mosse = Impegni.di(servizi).mosse
        lifecycleScope.launch {
            val r = mosse.agenda.leggi(chiave) ?: return@launch finish()
            val ora = (r.nuovo ?: r.quando).locale()
            orologio = TimePickerDialog(this@CambiaOra, { _, h, m ->
                servizi.ambito.launch { if (!mosse.cambiaOra(chiave, LocalTime.of(h, m))) passata(applicationContext) }
            }, ora.hour, ora.minute, true).apply { setOnDismissListener { finish() }; show() }
        }
    }

    override fun onDestroy() {
        orologio?.setOnDismissListener(null)
        orologio?.dismiss()
        super.onDestroy()
    }

    companion object {
        private const val CHI = "chiave"
        internal suspend fun passata(contesto: Context) = withContext(Dispatchers.Main) { Toast.makeText(contesto, "È già passata", Toast.LENGTH_LONG).show() }
        fun apri(contesto: Context, chiave: String) = contesto.startActivity(Intent(contesto, CambiaOra::class.java).putExtra(CHI, chiave).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
