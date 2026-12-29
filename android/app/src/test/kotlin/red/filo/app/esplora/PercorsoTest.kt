package red.filo.app.esplora

import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.performImeAction
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.chiedi.ServerFinto
import red.filo.app.aree.ricerca.NomiVisibili
import red.filo.app.comune.ferma

@RunWith(AndroidJUnit4::class)
@Config(application = FiloIntero::class, qualifiers = "w411dp-h891dp-mdpi", shadows = [NomiVisibili::class])
class PercorsoTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()
    private val d by lazy { Dito(schermo) }

    @After
    fun fine() { d.app.ferma(); d.app.server.close() }

    @Test
    fun `primo avvio completo`() = with(d) {
        app.copia(ServerFinto.BUONA)
        guarda("appena aperto"); aspetta("Incolla la chiave"); guarda("primo passo")
        premi("Incolla la chiave"); guarda("menu del primo passo"); indietro()
        tocca("Incolla la chiave"); gira(1_000); guarda("chiave incollata"); gira(6_000); guarda("dopo la conferma")
        tocca("quali app usi"); guarda("guida uso"); tocca("Apri"); guarda("pagina di Android"); app.daiUso(); torna(); guarda("uso dato"); gira(6_000); guarda("poi")
        tocca("notifiche"); guarda("guida notifiche"); tocca("Apri"); guarda("pagina notifiche"); app.daiNotifiche(); torna(); guarda("notifiche date"); gira(6_000); guarda("poi la casa")
        tocca("casa"); guarda("ruolo casa")
    }

    @Test
    fun `primo avvio rifiutato`() = with(d) {
        aspetta("Incolla la chiave")
        for (passo in listOf("Incolla la chiave", "quali app usi", "notifiche", "Fai di Filo la casa")) {
            aspetta(passo); guarda("prima di mandare via $passo"); viaDi(passo); guarda("via $passo"); esci(); rientra()
        }
        guarda("tutti rifiutati")
        scrivi("quanto dista la luna"); guarda("domanda scritta"); tocca("Chiedi a Filo"); gira(1_500); guarda("domanda senza chiave")
    }
}
