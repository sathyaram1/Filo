package red.filo.app.comune

import android.app.Application
import android.content.Intent
import android.content.pm.PackageManager
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.test.core.app.takeScreenshot
import androidx.test.core.graphics.writeToTestStorage
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.archivio.Archivio
import red.filo.app.comune.archivio.RigaFrase
import red.filo.app.comune.archivio.comeSempre
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.SCRIVI_A_FILO
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu

/** Ciò che le prove sul computer imitano: SQLite compilato per il telefono, il tasto casa, un dito vero. */
@RunWith(AndroidJUnit4::class)
class ComuneSulTelefonoTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app = ApplicationProvider.getApplicationContext<Application>()

    @Test
    fun ciòCheSiSalvaSiRitrovaAllaRiapertura() = runBlocking {
        // Un file suo: quello vero lo tiene aperto l'app.
        fun apri() = Room.databaseBuilder(app, Archivio::class.java, "prova.db").comeSempre().build()
        app.deleteDatabase("prova.db")
        try {
            apri().run { frasi().aggiungi(RigaFrase(testo = "ricordami il latte", allegati = "[]", scritta = 1, evento = null, perche = ErroreModello.RETE)); close() }
            val ritrovate = apri().run { frasi().tutte().first().also { close() } }
            assertEquals(listOf("ricordami il latte"), ritrovate.map { it.testo })
        } finally {
            app.deleteDatabase("prova.db")
        }
        Unit
    }

    @Test
    fun filoSiProponeComeCasaSoloDopoCheÈAccesa() {
        val casa = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).setPackage(app.packageName)
        fun siPropone() = app.packageManager.queryIntentActivities(casa, PackageManager.MATCH_DEFAULT_ONLY).isNotEmpty()
        val componenti = ComponentiAndroid(app)
        val prima = componenti.acceso(Componente.CASA)
        try {
            componenti.spegni(Componente.CASA)
            assertEquals(false, siPropone())
            componenti.accendi(Componente.CASA)
            assertEquals(true, siPropone())
        } finally {
            if (!prima) componenti.spegni(Componente.CASA)
        }
    }

    @Test
    fun tenutaPremutaApreIlMenuETrascinataSullaBarraDiventaLArgomento() {
        val bozza = Bozza()
        val menu = Menu("Bussola", voci = listOf(VoceDiMenu("Informazioni") {}), cosa = CosaTrascinabile("Bussola", Allegato.Testo("Bussola")))
        schermo.runOnUiThread {
            schermo.activity.setContent {
                AmbienteFilo(bozza) {
                    Column(Modifier.fillMaxSize().padding(top = 300.dp)) {
                        RigaDiTesto("Riga di prova", menu = menu) {}
                        Barra(bozza, {})
                    }
                }
            }
        }
        val riga = schermo.onNodeWithText("Riga di prova")
        val barra = schermo.onNodeWithContentDescription(SCRIVI_A_FILO).fetchSemanticsNode().boundsInRoot
        val strada = barra.center - riga.fetchSemanticsNode().boundsInRoot.center
        riga.performTouchInput {
            down(center)
            advanceEventTime(viewConfiguration.longPressTimeoutMillis + 100)
            moveBy(Offset(0f, strada.y / 2))
            moveBy(Offset(0f, strada.y / 2))
            up()
        }
        schermo.waitForIdle()
        assertEquals(listOf(Allegato.Testo("Bussola")), bozza.contenuto.value.allegati)
        riga.performTouchInput { longClick() }
        schermo.onNodeWithText("Informazioni").assertIsDisplayed()
        takeScreenshot().writeToTestStorage("menu")
    }
}
