package red.filo.app.aree.chiedi

import android.util.Base64
import androidx.core.net.toUri
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.delay
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.chiedi.ServerFinto.Companion.rifiuto
import red.filo.app.comune.contratti.Allegato

/** Ciò che si mette accanto a una domanda: cosa esce dal telefono, cosa no, e quanto conta nel tetto. */
@RunWith(AndroidJUnit4::class)
class AllegatiTest {
    private val fuori = File.createTempFile("altra-app", "").apply { delete(); mkdirs() }

    /** Un file di un'altra app: sta fuori dalle cose di Filo. Latino, perché i primi byte dicono che tipo è. */
    private fun allegato(nome: String, contenuto: String, tipo: String) =
        Allegato.File(File(fuori, nome).apply { writeText(contenuto, Charsets.ISO_8859_1) }.toUri().toString(), nome, tipo)
    private fun testo(contenuto: String) = allegato("appunti.txt", contenuto, "text/plain")

    @After fun pulisci() { fuori.deleteRecursively() }

    private fun inBase64(testo: String) = Base64.encodeToString(testo.toByteArray(), Base64.NO_WRAP)
    private fun Banco.uscito() = server.uscito.replace("\\/", "/")
    private fun Banco.blocchi(n: Int): List<JSONObject> = server.richieste[n].getJSONArray("messages").oggetti().filter { it.getString("role") == "user" }.flatMap { it.getJSONArray("content").oggetti() }

    @Test
    fun `un file parte anche se intanto l'altra app l'ha tolto, e la domanda dopo ce l'ha ancora`() = conBanco {
        server.rete = false
        chiediEAspetta("cos'è?", testo("la ricetta inventata"))
        assertEquals("parte appena c'è rete", sotto()!!.testo)
        assertTrue(File(fuori, "appunti.txt").delete())
        server.rete = true
        domande.motore.lavora()
        assertEquals("Va bene.", risposta())
        chiediEAspetta("e quante uova?")
        for (n in 0..1) assertTrue("la ricetta inventata" in blocchi(n).toString())
    }

    @Test
    fun `una domanda mandata mentre il file si copia lo aspetta e parte con lui`() = conBanco {
        chiediMentreSiCopia("quante uova?", "appunti.txt", "la ricetta inventata")
        assertEquals("Va bene.", risposta())
        assertTrue("la ricetta inventata" in uscito())
    }

    private suspend fun Banco.chiediMentreSiCopia(domanda: String, nome: String, contenuto: String) {
        val via = CountDownLatch(1)
        val uri = "content://altra.app/$nome".toUri()
        shadowOf(contesto.contentResolver).registerInputStreamSupplier(uri) { via.await(20, TimeUnit.SECONDS); contenuto.byteInputStream(Charsets.ISO_8859_1) }
        argomenti.accogli(uri, null)
        chiedi(domanda)
        aspetta("che la domanda sia nel filo") { cose().isNotEmpty() }
        delay(300)
        assertEquals(0, server.richieste.size)
        via.countDown()
        fermo()
    }

    @Test
    fun `di un PDF partono le pagine scelte, e il tetto conta quelle`() = conBanco {
        servizi.impostazioni.scrivi(TETTO, 1)
        chiediEAspetta("cosa dice?", allegato("manuale.pdf", "%PDF-400 pagine inventate", "application/pdf"))
        assertEquals("tutto costerebbe più di un dollaro", 0, server.richieste.size)
        val contratto = "%PDF-40 pagine inventate"
        servizi.bozza.allega(allegato("contratto.pdf", contratto, "application/pdf"))
        aspetta("la copia") { argomenti.finiteLeCopie(); (servizi.bozza.contenuto.value.allegati.single() as Allegato.File).pagine == 40 }
        servizi.bozza.aggiorna((servizi.bozza.contenuto.value.allegati.single() as Allegato.File).copy(da = 2, a = 3))
        chiedi("cosa dice?")
        fermo()
        assertEquals(1, server.richieste.size)
        assertTrue(inBase64("%PDF- solo 2..3") in uscito())
        assertFalse(inBase64(contratto) in uscito())
    }

    @Test
    fun `un file che Filo ha fermato non esce nemmeno con le domande dopo, e il modello sa che manca`() {
        val segreto = "Notifica inventata, codice 000000"
        val casi = listOf(
            allegato("rovinata.jpg", "\u00FF\u00D8\u00FF$segreto", "image/jpeg"),
            allegato("cedolino.pdf", "%PDF-rovinato $segreto", "application/pdf"),
            allegato("archivio.zip", "PK\u0003\u0004$segreto", "application/zip"),
        )
        for (fermato in casi) conBanco {
            chiediEAspetta("cosa c'è scritto?", fermato)
            assertTrue(fermato.nome, "che non ricevi, perché non si legge" in blocchi(0).toString())
            chiediEAspetta("che ore sono a Tokyo")
            assertEquals(2, server.richieste.size)
            assertEquals("Va bene.", risposta())
            assertFalse(fermato.nome, segreto in uscito() || "\"base64\"" in uscito())
        }
    }

    /** Un PDF cifrato si apre sul telefono e non dal servizio: finché lui non l'ha letto, un allegato non rovina le altre domande. */
    @Test
    fun `un allegato che il servizio non ha letto si dice qual è, e non fa fallire le domande dopo`() {
        val dentro = "Cedolino inventato"
        fun Banco.ultima() = server.richieste.last().toString()
        suspend fun Banco.dopo() {
            ora += 1_000
            chiediEAspetta("che ore sono a Tokyo")
            assertEquals("Va bene.", risposta())
            assertFalse("è partito di nuovo", dentro in ultima())
        }
        conBanco {
            repeat(2) { server.poi(rifiuto(400, "invalid_request_error")) }
            chiediEAspetta("quanto prendo?", testo(dentro))
            assertEquals("Non ci sono riuscito, forse per «appunti.txt» · Cambia la domanda", sotto()!!.testo)
            dopo()
        }
        // Ferma prima che si sappia se va bene: poi parte, e da lì torna come gli altri.
        conBanco {
            server.poi(rifiuto(402, "billing_error"))
            chiediEAspetta("quanto prendo?", testo(dentro))
            dopo()
            assertTrue("Un allegato che non hai più davanti: appunti.txt" in ultima())
            tocca("")
            assertEquals(emptyList<Any>(), aperte())
            chiediEAspetta("e di netto?")
            assertTrue(dentro in ultima())
        }
        conBanco {
            val resto = CountDownLatch(1)
            server.poi(pezzi(parole("Mille."), aspetta = resto, dopo = -1))
            chiedi("quanto prendo?", testo(dentro))
            aspetta("che si possa fermare") { server.richieste.size == 1 && sotto()?.voci?.any { it.testo == "Ferma" } == true }
            sotto()!!.voci.single { it.testo == "Ferma" }.alTocco()
            fermo()
            resto.countDown()
            assertEquals("non è partita · Riprova", sotto()!!.testo)
            dopo()
        }
        // Ancora in corso: con la domanda dopo va, ma se quella viene rifiutata riparte senza.
        conBanco {
            val resto = CountDownLatch(1)
            server.poi(pezzi(parole("Mille."), aspetta = resto, dopo = -1), rifiuto(400, "invalid_request_error"))
            chiedi("quanto prendo?", testo(dentro))
            aspetta("che la prima sia in corso") { server.richieste.size == 1 }
            ora += 1_000
            chiedi("che ore sono a Tokyo")
            aspetta("che la seconda abbia risposta") { risposta() == "Va bene." }
            resto.countDown()
            fermo()
            assertEquals(listOf(true, true, false), server.richieste.map { dentro in it.toString() })
            assertTrue("la ricerca non c'entra", "\"web_search\"" in ultima())
            assertEquals(emptyList<Any>(), aperte())
        }
    }

    @Test
    fun `la seconda domanda su un documento lungo lo ha ancora davanti, e di uno troppo lungo si sa che non c'è più`() = conBanco {
        fun contratto(pezzi: Int) = Allegato.Testo("Articolo inventato. ".repeat(pezzi) + "La penale è di 300 euro.")
        chiediEAspetta("riassumi questo contratto", contratto(5_000))
        chiediEAspetta("e la penale quant'è?")
        assertTrue("La penale è di 300 euro" in blocchi(1).toString())
        ora += 4L * 24 * 3_600_000
        chiediEAspetta("riassumi questo", contratto(6_000))
        chiediEAspetta("e la penale?")
        assertTrue("La penale è di 300 euro" in blocchi(2).toString())
        assertFalse("La penale è di 300 euro" in blocchi(3).toString())
        assertTrue("Un allegato che non hai più davanti: Articolo inventato." in blocchi(3).toString())
        assertTrue("chiedi di allegarlo di nuovo" in server.richieste[3].getJSONArray("system").toString())
    }
}
