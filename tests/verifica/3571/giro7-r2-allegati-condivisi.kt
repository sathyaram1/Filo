package red.filo.app.aree.chiedi

import android.net.Uri
import android.util.Base64
import androidx.core.net.toUri
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.delay
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import red.filo.app.aree.condividere.AltraApp
import red.filo.app.aree.condividere.ArgomentiVeri
import red.filo.app.comune.contratti.Allegato

@RunWith(AndroidJUnit4::class)
class Giro7R2Test {
    private fun Banco.argomenti() = servizi.argomenti as ArgomentiVeri

    /** Una cosa mandata a Filo dal menu «Condividi» di un'altra app. */
    private fun Banco.condividi(nome: String, contenuto: String, tipo: String, aspetta: CountDownLatch? = null) {
        Robolectric.buildContentProvider(AltraApp::class.java).create("altra.app")
        val uri = "content://altra.app/$nome".toUri()
        shadowOf(contesto.contentResolver).registerInputStreamSupplier(uri) { aspetta?.await(20, TimeUnit.SECONDS); contenuto.byteInputStream() }
        argomenti().accogli(uri, tipo)
    }

    private fun Banco.nellaBarra() = servizi.bozza.contenuto.value.allegati
    private fun Banco.uscito() = server.uscito.replace("\\/", "/")
    private fun inBase64(testo: String) = Base64.encodeToString(testo.toByteArray(), Base64.NO_WRAP)

    @Test
    fun `r2 di un PDF parte solo ciò che si è scelto`() = conBanco {
        conAree(ArgomentiDiProva)
        val intero = "%PDF-40 pagine inventate"
        condividi("contratto.pdf", intero, "application/pdf")
        argomenti().finiteLeCopie()
        val pdf = nellaBarra().single() as Allegato.File
        assertEquals(40, pdf.pagine)
        servizi.bozza.aggiorna(pdf.copy(da = 2, a = 3))
        chiedi("cosa dice?")
        fermo()
        assertEquals(1, server.richieste.size)
        assertFalse("scelte le pagine 2 e 3, è partito il PDF intero", inBase64(intero) in uscito())
        assertTrue("le pagine scelte non sono partite", inBase64("%PDF- solo 2..3") in uscito())
    }

    /** 400 pagine sono almeno 600.000 token: col tetto a un dollaro la domanda non deve nemmeno partire. */
    @Test
    fun `r2 un PDF di centinaia di pagine conta nel tetto prima di partire`() = conBanco {
        conAree(ArgomentiDiProva)
        servizi.impostazioni.scrivi(TETTO, 1)
        condividi("manuale.pdf", "%PDF-400 pagine inventate", "application/pdf")
        argomenti().finiteLeCopie()
        assertEquals(400, (nellaBarra().single() as Allegato.File).pagine)
        chiedi("cosa dice?")
        fermo()
        assertEquals("la domanda è partita e il tetto non l'ha fermata. Sotto: ${sotto()?.testo}", 0, server.richieste.size)
    }

    @Test
    fun `r2 una domanda mandata mentre il file si copia lo aspetta e parte`() = conBanco {
        conAree(ArgomentiDiProva)
        val via = CountDownLatch(1)
        condividi("appunti.txt", "la ricetta inventata", "text/plain", via)
        chiedi("quante uova?")
        aspetta("che la domanda sia nel filo") { cose().isNotEmpty() }
        delay(1_000)
        via.countDown()
        fermo()
        assertEquals("sotto la domanda si legge «${sotto()?.testo}»", "Va bene.", risposta())
        assertTrue("la ricetta inventata" in uscito())
    }

    @Test
    fun `r2 di una schermata lunga partono i pezzi`() = conBanco {
        conAree(ArgomentiDiProva)
        val foto = File(contesto.filesDir, "allegati").apply { mkdirs() }.resolve(UUID.randomUUID().toString()).apply { writeText("schermata inventata 3") }
        chiediEAspetta("cosa dice?", Allegato.Immagine(Uri.fromFile(foto).toString(), "image/jpeg", pezzi = 3))
        assertEquals("i pezzi partiti", 3, Regex("\"type\":\"image\"").findAll(uscito()).count())
    }
}
