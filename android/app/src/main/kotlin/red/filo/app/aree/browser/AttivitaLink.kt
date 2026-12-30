package red.filo.app.aree.browser

import android.content.Intent
import android.os.Bundle
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.servizi

/**
 * Riceve i link aperti dalle altre app, quando Filo è il browser del telefono. Sta sopra quell'app: «Indietro» dalla prima
 * pagina riporta lì. Di ciò che arriva si guarda solo l'indirizzo, e solo se è una pagina web.
 */
class AttivitaLink : AttivitaPrincipale() {
    override val dentroUnAltraApp get() = true

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // La provenienza scritta nell'intento la può scrivere chiunque: vale solo quella che dice Android.
        val detta = intent.hasExtra(Intent.EXTRA_REFERRER) || intent.hasExtra(Intent.EXTRA_REFERRER_NAME)
        val daFilo = !detta && referrer?.host == packageName
        if (savedInstanceState == null) {
            val indirizzo = intent.dataString?.takeIf(::eWeb) ?: return finish()
            if (!daFilo) servizi.navigazione.allaBase()
            Browser.apri(servizi, indirizzo)
        }
        if (daFilo) finish() else lifecycleScope.launch { chiudiUscendoDallaPagina() }
    }

    private suspend fun chiudiUscendoDallaPagina() {
        var dentro = false
        servizi.navigazione.pila.collect { pila ->
            if (dentro && pila.size == 1) finish()
            dentro = pila.size > 1
        }
    }
}
