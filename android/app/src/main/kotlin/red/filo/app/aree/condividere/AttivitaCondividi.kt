package red.filo.app.aree.condividere

import android.content.Intent
import android.os.Bundle
import red.filo.app.comune.DentroUnAltraApp
import red.filo.app.comune.servizi
import red.filo.app.comune.siPuoPrendere

/**
 * Riceve ciò che un'altra app condivide, e il testo selezionato (`TestoSelezionato` nel manifesto). Sta sopra quell'app e
 * non nella finestra di Filo: «Indietro» riporta al punto esatto in cui si era.
 */
class AttivitaCondividi : DentroUnAltraApp() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // La provenienza scritta nell'intento la può scrivere chiunque: vale solo quella che dice Android.
        val detta = intent.hasExtra(Intent.EXTRA_REFERRER) || intent.hasExtra(Intent.EXTRA_REFERRER_NAME)
        val daFilo = callingPackage == packageName || !detta && referrer?.host == packageName
        if (savedInstanceState == null) accogli(daFilo)
        // Un testo scelto dentro Filo va nella barra che c'è già sotto.
        if (daFilo) finish() else chiudiTornandoAllaBase()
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
