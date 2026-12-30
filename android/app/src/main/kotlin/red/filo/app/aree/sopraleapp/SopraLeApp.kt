package red.filo.app.aree.sopraleapp

import android.app.Activity
import android.app.Application
import android.os.Bundle
import androidx.lifecycle.Lifecycle
import java.lang.ref.WeakReference
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca

/** La barra sopra un'altra app, col gesto dell'assistente o col tasto nella tendina (6.16). Lo schermo di quell'app non si legge. */
object SopraLeApp : Area {
    override val nome = "sopraleapp"

    override fun avvia(servizi: Servizi) = (servizi.contesto as Application).registerActivityLifecycleCallbacks(Finestre)
    override fun vociDiPagina(servizi: Servizi) = listOf(voceAssistente(servizi), voceTasto(servizi))
    override fun fonti(servizi: Servizi): List<FonteDiRicerca> = listOf(LeVoci)
}

/** Filo non propone mai di diventare l'assistente: chi lo vuole scrive «assistente» nella barra. */
private object LeVoci : FonteDiRicerca {
    override val nome = "sopraleapp"

    override suspend fun aggiorna(tabella: TabellaDiRicerca) = tabella.scrivi(
        nome,
        listOf(ASSISTENTE to listOf("assistente", "chiama Filo"), TASTO to listOf("tendina", "tasti rapidi")).map { (voce, altre) ->
            VoceDiRicerca(
                nome, voce, TipoDiVoce.IMPOSTAZIONE, voce, "Pagina di Filo",
                parole = (listOf(voce) + altre).map { Parola(it, Origine.NOME) }, apri = Apertura.Schermata(Navigazione.PAGINA_DI_FILO),
            )
        },
    )
}

/** Le finestre di Filo viste da fuori. */
internal object Finestre : Application.ActivityLifecycleCallbacks {
    private var ultima = WeakReference<AttivitaPrincipale>(null)
    private val _ritorni = MutableStateFlow(0)

    /** Cresce quando Filo torna davanti: assistente e tasto si cambiano fuori da Filo, e Android non avvisa. */
    val ritorni: StateFlow<Int> = _ritorni.asStateFlow()

    /** Quella coperta appena adesso dalla barra, se sotto c'è Filo e non un'altra app. */
    fun sotto(app: Application): AttivitaPrincipale? = ultima.get()?.takeIf { it.application === app && it.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED) && !it.isFinishing }

    fun segna() = _ritorni.update { it + 1 }

    /** Lancia [esci], che apre una pagina di Android, e aspetta che l'utente torni. */
    suspend fun dopo(esci: () -> Boolean) {
        val prima = ritorni.value
        if (esci()) ritorni.first { it != prima }
    }

    override fun onActivityStarted(attivita: Activity) {
        if (attivita is AttivitaPrincipale) ultima = WeakReference(attivita)
    }

    override fun onActivityResumed(attivita: Activity) = segna()
    override fun onActivityCreated(attivita: Activity, salvato: Bundle?) {}
    override fun onActivityPaused(attivita: Activity) {}
    override fun onActivityStopped(attivita: Activity) {}
    override fun onActivitySaveInstanceState(attivita: Activity, salvato: Bundle) {}
    override fun onActivityDestroyed(attivita: Activity) {}
}
