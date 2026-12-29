package red.filo.app.aree.condividere

import android.content.Intent
import android.os.Bundle
import android.os.PowerManager
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.servizi

/**
 * Riceve ciò che un'altra app condivide, e il testo selezionato (`TestoSelezionato` nel manifesto). Sta sopra quell'app e
 * non nella finestra di Filo: «Indietro» riporta al punto esatto in cui si era.
 */
class AttivitaCondividi : AttivitaPrincipale() {
    override val dentroUnAltraApp get() = true
    private var siChiude: Job? = null

    /** Un permesso, o un'altra finestra aperta da qui: si torna, e chi l'ha chiesta aspetta la risposta. */
    private var aspetta = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // La provenienza scritta nell'intento la può scrivere chiunque: vale solo quella che dice Android.
        val detta = intent.hasExtra(Intent.EXTRA_REFERRER) || intent.hasExtra(Intent.EXTRA_REFERRER_NAME)
        val daFilo = callingPackage == packageName || !detta && referrer?.host == packageName
        if (savedInstanceState == null) accogli(daFilo)
        // Un testo scelto dentro Filo va nella barra che c'è già sotto.
        if (daFilo) finish() else lifecycleScope.launch { chiudiDopoLaRisposta() }
    }

    private fun accogli(daFilo: Boolean) {
        val argomenti = Condividere.argomentiDi(servizi)
        if (!daFilo) servizi.navigazione.allaBase()
        val (pronti, file) = leggiArrivo(intent, contentResolver)
        pronti.forEach(servizi.bozza::allega)
        file.forEach { (uri, tipo) -> if (siPuoPrendere(uri, packageName)) argomenti.accogli(uri, tipo) else argomenti.rifiuta("File", NON_ME_LO_LASCIA) }
        if (pronti.isEmpty() && file.isEmpty()) argomenti.rifiuta("Non è arrivato niente", NON_ME_LO_LASCIA)
    }

    /** Il permesso di leggere i file vale finché c'è questa finestra. */
    override suspend fun primaDiChiudere() = Condividere.argomentiDi(servizi).finiteLeCopie()
}
