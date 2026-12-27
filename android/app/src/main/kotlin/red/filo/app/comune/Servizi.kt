package red.filo.app.comune

import android.content.Context
import kotlinx.coroutines.CoroutineScope
import red.filo.app.comune.archivio.Archivio
<<<<<<< origin/main
import red.filo.app.comune.contratti.AppDelTelefono
=======
import red.filo.app.comune.contratti.Argomenti
>>>>>>> cfd36e950a849af1339e3a742141de4c24a37239
import red.filo.app.comune.contratti.Filo
import red.filo.app.comune.contratti.Impostazioni
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Permessi
import red.filo.app.comune.contratti.TabellaDiRicerca

/** Ciò che ogni area trova già fatto. Nelle prove c'è `ServiziFinti`. */
interface Servizi {
    /** Quello dell'app: vale anche dove nessuna schermata è aperta. */
    val contesto: Context

    /** Vive quanto l'app: un lavoro lanciato qui continua quando si esce dalla schermata. */
    val ambito: CoroutineScope
    val aree: Aree
    val archivio: Archivio
    val filo: Filo
    val ricerca: TabellaDiRicerca
    val modello: Modello
    val argomenti: Argomenti
    val permessi: Permessi
    val impostazioni: Impostazioni
    val componenti: Componenti
    val navigazione: Navigazione
    val bozza: Bozza
    val app: AppDelTelefono
}

/** Si va altrove con una frase a metà. La tiene chi porta i risultati, che è chi la fa ritrovare; senza, la bozza. */
fun Servizi.mettiDaParte() = aree.risultati?.mettiDaParte() ?: bozza.mettiDaParte()

/** I servizi da dovunque arrivi il sistema: un'attività, un servizio, un lavoro in sottofondo. */
val Context.servizi: Servizi get() = (applicationContext as ConServizi).servizi

interface ConServizi {
    val servizi: Servizi
}
