package red.filo.app.finti

import android.content.Context
import androidx.room.Room
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.job
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import red.filo.app.comune.Area
import red.filo.app.comune.Aree
import red.filo.app.comune.Bozza
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.Archivio
import red.filo.app.comune.archivio.comeSempre
import red.filo.app.comune.contratti.Argomenti
import red.filo.app.comune.contratti.Filo
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.TabellaDiRicerca

/**
 * Tutti i servizi, finti, per provare un'area da sola: `ServiziFinti(contesto, listOf(LaMiaArea))`. L'archivio è quello vero,
 * in memoria: chi scrive in una tabella prova le domande vere.
 */
class ServiziFinti(
    override val contesto: Context,
    aree: List<Area> = emptyList(),
    override val ambito: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Default),
    modello: Modello? = null,
    override val app: AppFinte = AppFinte(),
) : Servizi {
    override val aree = Aree(aree, this)
    override val archivio: Archivio by lazy { Room.inMemoryDatabaseBuilder(contesto, Archivio::class.java).comeSempre().build() }
    override val filo: Filo = FiloFinto(azioni = { this.aree.azioni })
    override val ricerca: TabellaDiRicerca = RicercaFinta()
    override val modello: Modello by lazy { modello ?: this.aree.modello ?: ModelloFinto.cheRisponde("Va bene.") }
    override val argomenti: Argomenti by lazy { this.aree.argomenti ?: ArgomentiFinti() }
    override val componenti = ComponentiFinti()
    override val permessi = PermessiFinti(componenti = componenti)
    override val impostazioni = ImpostazioniFinte()
    override val navigazione = Navigazione()
    override val bozza = Bozza()

    /** Prima i lavori in sottofondo, poi l'archivio: chiuso sotto una lettura in corso, SQLite fa cadere l'intero processo. */
    fun chiudi() {
        runBlocking { withTimeout(10_000) { ambito.coroutineContext.job.cancelAndJoin() } }
        archivio.close()
    }
}
