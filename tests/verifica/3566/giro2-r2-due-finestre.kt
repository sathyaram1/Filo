package red.filo.app.verifica

import android.Manifest
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.contratti.Permesso

/** La casa sta in una finestra, una notifica o l'icona ne aprono un'altra: chiusa quella si torna alla prima. */
@RunWith(AndroidJUnit4::class)
class DueFinestre {
    @Test
    fun `r2 chiusa la seconda finestra la casa sa ancora chiedere un permesso`() {
        val permessi = ApplicationProvider.getApplicationContext<FiloApp>().servizi.permessi
        val casa = Robolectric.buildActivity(AttivitaPrincipale::class.java).setup()
        val seconda = Robolectric.buildActivity(AttivitaPrincipale::class.java)
        casa.pause()
        seconda.setup()
        seconda.pause()
        casa.resume()
        seconda.stop().destroy()
        CoroutineScope(Dispatchers.Main.immediate).async(start = CoroutineStart.UNDISPATCHED) { permessi.chiedi(Permesso.PERSONE) }
        assertEquals(listOf(Manifest.permission.READ_CONTACTS), shadowOf(casa.get()).lastRequestedPermission?.requestedPermissions?.toList())
    }
}
