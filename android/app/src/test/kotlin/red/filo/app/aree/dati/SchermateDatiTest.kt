package red.filo.app.aree.dati

import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.net.Uri
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.room.immediateTransaction
import androidx.room.useWriterConnection
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.archivio.RigaNotifica

/** Le schermate dei dati dentro la finestra vera: ciò che dicono quando nel frattempo è successo altro. */
@RunWith(AndroidJUnit4::class)
@Config(application = AppConDati::class, qualifiers = "w411dp-h891dp-mdpi")
class SchermateDatiTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private lateinit var app: AppConDati
    private lateinit var copia: File
    private val servizi get() = app.servizi
    private val lavori get() = servizi.lavoriSuiDati

    @Before
    fun prima() {
        app = schermo.activity.application as AppConDati
        copia = File(app.cacheDir, "prova/Filo.zip").apply { parentFile!!.mkdirs() }
    }

    private fun notifiche(quante: Int, da: Int = 0) = runBlocking {
        servizi.archivio.useWriterConnection {
            it.immediateTransaction {
                repeat(quante) { n ->
                    servizi.archivio.notifiche().aggiungi(
                        RigaNotifica(
                            chiave = "0|it.chat|${da + n}", pacchetto = "it.chat", canale = null, conversazione = "Calcetto", mittente = "Persona inventata",
                            titolo = null, testo = "ci sei?", coperta = false, quando = 1_790_000_000_000 + da + n,
                        ),
                    )
                }
            }
        }
    }

    private fun salva(dove: File = copia) = runBlocking { lavori.salva(Uri.fromFile(dove)); lavori.aspetta(); lavori.salvataggio.value }
    private fun inCasa() { schermo.runOnUiThread { servizi.navigazione.allaBase() }; schermo.waitForIdle() }
    private fun siVede(testo: String) = schermo.onAllNodesWithText(testo).fetchSemanticsNodes().isNotEmpty()

    private fun apriCancella() {
        schermo.runOnUiThread { servizi.navigazione.apri(SCHERMATA_CANCELLA) }
        schermo.waitForIdle()
        runBlocking { lavori.conta().join() }
        schermo.waitForIdle()
    }

    @Test
    fun `Cancella tutto dice che i dati sono salvati solo finché la copia c'è`() {
        notifiche(5_000)
        assertTrue(salva() is Salvataggio.Fatto)
        apriCancella()
        assertTrue(siVede("I dati sono già salvati"))
        inCasa()

        val salvata = copia.readBytes()
        copia.delete()
        apriCancella()
        assertTrue("l'utente ha tolto il file: deve poter salvare prima", siVede("Prima salva i dati"))
        inCasa()

        copia.writeBytes(salvata)
        runBlocking {
            launch(Dispatchers.Unconfined) { lavori.salvataggio.first { it is Salvataggio.InCorso && it.a.quanto > 0 }; lavori.fermaSalvataggio() }
            salva()
        }
        apriCancella()
        assertTrue("fermato mentre sostituiva quella di prima", siVede("Prima salva i dati"))
    }

    @Test
    fun `un salvataggio finito mentre si era in casa non si mette davanti a quello dopo`() {
        notifiche(20_000)
        schermo.runOnUiThread { servizi.navigazione.apri(SCHERMATA_SALVA) }
        schermo.waitForIdle()
        lavori.salva(Uri.fromFile(copia))
        inCasa()
        runBlocking { lavori.aspetta() }
        assertTrue(copia.length() > 0)

        notifiche(1, da = 50_000)
        apriCancella()
        schermo.onNodeWithText("Prima salva i dati").performClick()
        schermo.waitForIdle()
        assertTrue(siVede("Scegli dove salvarlo"))
    }

    @Test
    fun `l'avviso che i dati non sono salvati porta al motivo, anche dalla casa`() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        assertTrue(salva(File(app.cacheDir, "sparita/Filo.zip")) is Salvataggio.NonRiuscito)
        val avviso = shadowOf(app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).allNotifications.single()
        // Entrato e uscito prima di toccarlo: il motivo l'ha già visto passare, ma l'avviso è ancora lì.
        schermo.runOnUiThread { servizi.navigazione.apri(SCHERMATA_SALVA) }
        schermo.waitForIdle()
        inCasa()
        schermo.runOnUiThread { InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(schermo.activity, shadowOf(avviso.contentIntent).savedIntent) }
        schermo.waitForIdle()
        assertTrue(siVede("Qui non riesco a scrivere. Scegli un altro posto."))
    }
}
