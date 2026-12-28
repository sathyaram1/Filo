package red.filo.app.aree.chiedi

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.testing.WorkManagerTestInitHelper
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import red.filo.app.aree.chiedi.ServerFinto.Companion.azione
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.file.File
import red.filo.app.aree.file.FileDiProva
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Costo

/** Sonda: «Chiedi a Filo» e la ricerca dei file insieme. */
@RunWith(AndroidJUnit4::class)
class SondaFileTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val file = FileDiProva(app)
    private val manda = AzioneContata("manda_messaggio", Costo.DURA)
    private val apre = AzioneContata("apri_app", Costo.SI_DISFA)

    @Before
    fun prepara() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        shadowOf(app).grantPermissions(
            "android.permission.READ_MEDIA_IMAGES", "android.permission.READ_MEDIA_VIDEO", "android.permission.READ_EXTERNAL_STORAGE",
            "android.permission.MANAGE_EXTERNAL_STORAGE",
        )
        org.robolectric.shadows.ShadowEnvironment.addExternalDir("memoria")
        shadowOf(app.getSystemService(android.app.AppOpsManager::class.java))
            .setMode("android:manage_external_storage", app.applicationInfo.uid, app.packageName, android.app.AppOpsManager.MODE_ALLOWED)
    }

    private fun conFile(prova: suspend Banco.() -> Unit) = conBanco(File.let { manda }, apre) {
        file.metti("referto_segreto.pdf", LocalDate.now(), byte = "%PDF-3 pagine".toByteArray())
        spegni()
        inPiu = listOf(File)
        accendi()
        aspetta("l'elenco") { File.trovafile(servizi).indice.adessoCe?.tutti?.isNotEmpty() == true }
        prova()
    }

    private suspend fun Banco.stampa(dove: String) {
        println("SONDA $dove: cose=${cose()} sotto=${sotto()?.testo} aperte=${aperte().size} pila=${servizi.navigazione.pila.value} richieste=${server.richieste.size}")
    }

    @Test
    fun `capita senza modello`() = conFile {
        chiediEAspetta("mostrami il pdf di oggi")
        stampa("capita")
        ora += 60_000
        server.poi(pezzi(azione("manda_messaggio", mapOf("a" to "Marta", "testo" to "ciao")), perche = "tool_use"))
        chiediEAspetta("scrivi ciao a Marta")
        stampa("dopo-capita")
        println("SONDA vista dal modello: " + server.richieste.last().getJSONArray("messages"))
    }

    @Test
    fun `scelta dal modello`() = conFile {
        server.poi(pezzi(azione("trova_file", mapOf("frase" to "pdf di oggi")), perche = "tool_use"), pezzi(parole("Ne ho trovato uno.")))
        chiediEAspetta("dov'è finito quel documento di oggi?")
        stampa("modello")
        println("SONDA esito: " + server.richieste.last().getJSONArray("messages"))
        assertFalse("il nome non esce", "segreto" in server.uscito)
        ora += 60_000
        server.poi(pezzi(azione("manda_messaggio", mapOf("a" to "Marta", "testo" to "ciao")), perche = "tool_use"))
        chiediEAspetta("scrivi ciao a Marta")
        stampa("dopo-modello")
    }

    @Test
    fun `nascondi con la conferma`() = conFile {
        server.poi(pezzi(azione("nascondi_file", mapOf("file" to "referto_segreto.pdf")), perche = "tool_use"))
        chiediEAspetta("nascondi il file referto_segreto.pdf")
        stampa("nascondi")
        ora += 60_000
        server.poi(pezzi(azione("rinomina_file", mapOf("file" to "non_ce.pdf", "nuovo" to "x")), perche = "tool_use"), pezzi(parole("Non c'è.")))
        chiediEAspetta("cosa vuole?", Allegato.Testo("Filo rinomina non_ce.pdf"))
        stampa("rinomina che non c'è")
    }

    @Test
    fun `un pdf trovato va al modello`() = conFile {
        val voce = File.trovafile(servizi).cerca("referto").voci.single()
        chiediEAspetta("cosa dice?", File.trovafile(servizi).argomento(voce))
        stampa("allegato")
        println("SONDA uscito: " + server.uscito.takeLast(1500))
    }
}
