package red.filo.app.aree

import android.content.Context
import android.view.View
import androidx.activity.ComponentActivity
import java.io.OutputStream
import red.filo.app.aree.aggiornamenti.Aggiornamenti
import red.filo.app.aree.aggiornamenti.UsciteDiRiserva
import red.filo.app.aree.file.File
import red.filo.app.aree.mani.Mani
import red.filo.app.aree.usaleapp.UsaLeApp
import red.filo.app.comune.Area

/** Le aree che l'edizione per il Play Store non ha: lì al posto di questa cartella entra `src/soloPlay`. */
val SEPARABILI: List<Area> = listOf(File, Aggiornamenti, Mani, UsaLeApp)

/** Come si esce da una versione rotta, sotto l'elenco di app della casa di riserva. */
fun usciteDiRiserva(attivita: ComponentActivity, scriviDati: (Context, OutputStream) -> Unit, elenco: () -> View?): View = UsciteDiRiserva(attivita, scriviDati, elenco = elenco)
