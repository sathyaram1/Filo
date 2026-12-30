// Si copia in android/app/src/test/kotlin/red/filo/app/aree/chiedi/VerificaGiro5Test.kt e si lancia:
// npm run android:test -- --tests '*VerificaGiro5*'
package red.filo.app.aree.chiedi

import android.app.Notification
import android.os.Process
import android.service.notification.StatusBarNotification
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import kotlinx.coroutines.flow.first
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.aree.filtro.Filtro
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.contratti.Arrivo
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.finti.AccessoFinto
import red.filo.app.finti.AccessoFinto.Companion.FRA_POCO
import red.filo.app.finti.AreaDelRegistro
import red.filo.app.finti.TendinaFinta

class ColFiltroEIlPosto : FiloApp() {
    override val elenco = listOf(
        Chiedi, AreaDelRegistro(), Filtro,
        object : Area {
            override val nome = "ingresso"
            override fun accesso(servizi: Servizi) = AccessoFinto(StatoDelPosto.Dentro(leggera = false, riparte = FRA_POCO), "sk-or-finta")
        },
    )
}

@RunWith(AndroidJUnit4::class)
@Config(application = ColFiltroEIlPosto::class, qualifiers = "w411dp-h891dp-mdpi")
class VerificaGiro5ConsensoTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    @Test
    fun `r1 a chi usa il posto la pagina prima di accendere non parla di dollari`() {
        val servizi = (schermo.activity.application as FiloApp).servizi
        schermo.runOnUiThread { servizi.navigazione.apri(Filtro.CONSENSO) }
        schermo.waitUntil(5_000) { schermo.onAllNodesWithText("Guarda prima").fetchSemanticsNodes().isNotEmpty() }
        assertEquals(0, schermo.onAllNodesWithText("$", substring = true).fetchSemanticsNodes().size)
    }
}

@RunWith(AndroidJUnit4::class)
class VerificaGiro5PaginaTest {
    @Test
    fun `r1 quando resta poco il filtro non dice che la settimana è finita`() = conBanco {
        inPiu = listOf(AreaDelRegistro(), Filtro)
        colPosto(StatoDelPosto.Dentro(leggera = true, riparte = FRA_POCO, frenata = true))
        servizi.impostazioni.scrivi(Filtro.ACCESO, true)
        val motore = Filtro.di(servizi).motore
        aspetta("acceso") { motore.riguarda("") }
        val quando = System.currentTimeMillis()
        val righe = (1..8).map { n ->
            val r = RigaNotifica(chiave = "k$n", pacchetto = "finta.chat", app = "Chat", canale = "Messaggi", conversazione = "Calcetto", mittente = "Marco Finto", titolo = null, testo = "ahah $n", coperta = false, quando = quando + n, giorno = LocalDate.now().toString(), suonata = true)
            r.copy(id = servizi.archivio.notifiche().aggiungi(r))
        }
        val sbn = StatusBarNotification("finta.chat", "finta.chat", 1, null, 10_001, 1, 0, Notification(), Process.myUserHandle(), quando)
        motore.registrata(Arrivo(sbn, righe, disturba = true, riservata = false, tendina = TendinaFinta()), righe, tolta = false)
        aspetta("che il filtro si fermi") { motore.fermo.value != null }
        val voce = servizi.aree.vociDiPagina.first { it.testo == Filtro.TITOLO }.valore.first().orEmpty()
        chiediEAspetta("che ore sono")
        assertEquals("le domande hanno ancora risposta", "Va bene.", risposta())
        assertFalse(voce, "ho finito" in voce)
    }
}
