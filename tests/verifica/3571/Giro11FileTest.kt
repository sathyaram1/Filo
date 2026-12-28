package red.filo.app.aree.chiedi

import android.app.AppOpsManager
import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.testing.WorkManagerTestInitHelper
import java.time.LocalDate
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowEnvironment
import red.filo.app.aree.chiedi.ServerFinto.Companion.azione
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.file.File
import red.filo.app.aree.file.FileDiProva
import red.filo.app.comune.contratti.Costo

/** «Chiedi a Filo» e la ricerca dei file del telefono, insieme. */
@RunWith(AndroidJUnit4::class)
class Giro11FileTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val file = FileDiProva(app)

    @Before
    fun permessi() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        ShadowEnvironment.addExternalDir("memoria")
        shadowOf(app.getSystemService(AppOpsManager::class.java)).setMode("android:manage_external_storage", app.applicationInfo.uid, app.packageName, AppOpsManager.MODE_ALLOWED)
    }

    private fun conFile(prova: suspend Banco.() -> Unit) = conBanco(AzioneContata("manda_messaggio", Costo.DURA)) {
        file.metti("bolletta.pdf", LocalDate.now())
        spegni()
        inPiu = listOf(File)
        accendi()
        aspetta("l'elenco dei file") { File.trovafile(servizi).indice.adessoCe?.tutti?.isNotEmpty() == true }
        prova()
    }

    @Test
    fun `r1 una ricerca di file capita senza modello lascia nel filo cosa ha trovato`() = conFile {
        chiediEAspetta("mostrami il pdf di oggi")
        assertTrue("nel filo c'è solo la domanda: ${cose()}", "Trovato 1 file" in cose().drop(1).toString())
    }

    @Test
    fun `r2 dopo una ricerca di file la conferma non parla di un testo scritto da altri`() = conFile {
        server.poi(pezzi(azione("trova_file", mapOf("frase" to "pdf di oggi")), perche = "tool_use"), pezzi(parole("Ne ho trovato uno.")))
        chiediEAspetta("dov'è finito quel documento di oggi?")
        ora += 60_000
        server.poi(pezzi(azione("manda_messaggio", mapOf("a" to "Marta", "testo" to "ciao")), perche = "tool_use"))
        chiediEAspetta("scrivi ciao a Marta")
        assertFalse(sotto()!!.testo, "scritto da altri" in sotto()!!.testo!!)
    }
}
