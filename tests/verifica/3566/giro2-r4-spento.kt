package red.filo.app.verifica

import android.content.ComponentName
import android.provider.Settings
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.FiloApp
import red.filo.app.comune.Componente
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

@RunWith(AndroidJUnit4::class)
class AscoltoSpento {
    private val app = ApplicationProvider.getApplicationContext<FiloApp>()
    private val permessi = app.servizi.permessi
    private val componenti = app.servizi.componenti

    private fun chiAscolta(nomi: String) = Settings.Secure.putString(app.contentResolver, "enabled_notification_listeners", nomi)

    @After
    fun nessunoAscolta() {
        chiAscolta("")
        permessi.stato(Permesso.NOTIFICHE)
    }

    @Test
    fun `r4 spento l'ascolto, le notifiche non risultano più lette`() {
        chiAscolta(ComponentName(app.packageName, "red.filo.app.${Componente.ASCOLTO.classe}").flattenToString())
        componenti.accendi(Componente.ASCOLTO)
        assertEquals(StatoPermesso.DATO, permessi.stato(Permesso.NOTIFICHE))
        componenti.spegni(Componente.ASCOLTO)
        assertNotEquals(StatoPermesso.DATO, permessi.stato(Permesso.NOTIFICHE))
    }
}
