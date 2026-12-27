package red.filo.app.verifica

import androidx.lifecycle.lifecycleScope
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.Componente
import red.filo.app.comune.contratti.Permesso

/** La pagina di Android è aperta, lo schermo gira, l'utente torna indietro senza aver detto sì. */
@RunWith(AndroidJUnit4::class)
class DomandaInterrotta {
    @Test
    fun `r3 girato lo schermo durante la domanda, dopo un no il componente è spento`() {
        val servizi = ApplicationProvider.getApplicationContext<FiloApp>().servizi
        ActivityScenario.launch(AttivitaPrincipale::class.java).use { scena ->
            scena.onActivity { it.lifecycleScope.launch(Dispatchers.Main.immediate) { servizi.permessi.chiedi(Permesso.NOTIFICHE) } }
            assertTrue(servizi.componenti.acceso(Componente.ASCOLTO))
            var domanda = 0
            scena.onActivity { domanda = shadowOf(it).nextStartedActivityForResult.requestCode }
            scena.recreate()
            scena.onActivity { it.activityResultRegistry.dispatchResult(domanda, 0, null) }
            assertFalse(servizi.componenti.acceso(Componente.ASCOLTO))
        }
    }
}
