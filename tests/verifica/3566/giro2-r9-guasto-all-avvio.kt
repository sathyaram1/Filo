package red.filo.app.verifica

import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi

private object AreaGuasta : Area {
    override val nome = "guasta"
    override fun avvia(servizi: Servizi): Unit = throw IllegalStateException("guasto inventato")
}

class AppConUnGuasto : FiloApp() {
    override val elenco = listOf<Area>(AreaGuasta)
}

@RunWith(AndroidJUnit4::class)
@Config(application = AppConUnGuasto::class)
class GuastoAllAvvio {
    @Test
    fun `r9 un'area che si rompe quando parte l'app non lascia il telefono senza casa`() {
        ActivityScenario.launch(AttivitaPrincipale::class.java).use { scena -> scena.onActivity { assertFalse(it.isFinishing) } }
    }
}
