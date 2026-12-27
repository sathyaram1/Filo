package red.filo.app.aree.chiedi

import android.util.Base64
import androidx.core.net.toUri
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.concurrent.CountDownLatch
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.chiedi.ServerFinto.Companion.rifiuto
import red.filo.app.comune.contratti.Allegato

/** Ciò che si mette accanto a una domanda: cosa esce dal telefono, cosa no, e cosa resta sul disco. Foto e PDF veri: ChiediSulTelefonoTest. */
@RunWith(AndroidJUnit4::class)
class AllegatiTest {
    private val fuori = mutableListOf<File>()

    /** Un file di un'altra app: sta fuori dalle cose di Filo. */
    private fun file(nome: String, scrivi: File.() -> Unit) = File.createTempFile("altra-app", nome).apply(scrivi).also { fuori += it }
    private fun testo(contenuto: String) = file("appunti.txt") { writeText(contenuto) }.let { Allegato.File(it.toUri().toString(), "appunti.txt", "text/plain") }

    @After fun pulisci() = fuori.forEach { it.delete() }

    private fun Banco.copie() = File(contesto.filesDir, "allegati").listFiles().orEmpty().toList()
    private fun Banco.blocchi(n: Int): List<JSONObject> = server.richieste[n].getJSONArray("messages").oggetti().filter { it.getString("role") == "user" }.flatMap { it.getJSONArray("content").oggetti() }

    @Test
    fun `un file parte anche se intanto l'altra app l'ha tolto, e la domanda dopo ce l'ha ancora`() = conBanco {
        server.rete = false
        chiediEAspetta("cos'è?", testo("la ricetta inventata"))
        assertEquals("parte appena c'è rete", sotto()!!.testo)
        assertTrue(fuori.single().delete())
        server.rete = true
        domande.motore.lavora()
        assertEquals("Va bene.", risposta())
        chiediEAspetta("e quante uova?")
        for (n in 0..1) assertTrue("la ricetta inventata" in blocchi(n).toString())
    }

    @Test
    fun `un file che Filo ha fermato non esce nemmeno con le domande dopo`() {
        val segreto = "Notifica inventata, codice 000000"
        val casi: List<(Banco) -> Pair<Allegato, String>> = listOf(
            { b -> File(b.contesto.filesDir, "privato.txt").apply { parentFile!!.mkdirs(); writeText(segreto) }.also { fuori += it }.let { Allegato.File(it.toUri().toString(), "privato.txt", "text/plain") } to "Non riesco ad aprire «privato.txt»" },
            { _ -> file("rovinata.jpg") { writeText(segreto) }.let { Allegato.Immagine(it.toUri().toString(), "image/jpeg") } to "Non riesco ad aprire «Immagine»" },
            { _ -> file("cedolino.pdf") { writeText("%PDF-1.4 $segreto") }.let { Allegato.File(it.toUri().toString(), "cedolino.pdf", "application/pdf") } to "Non riesco ad aprire «cedolino.pdf»: se ha una password, toglila prima" },
            { _ -> file("archivio.zip") { writeText(segreto) }.let { Allegato.File(it.toUri().toString(), "archivio.zip", "application/zip") } to "Non so leggere «archivio.zip»: capisco testi, foto e PDF" },
        )
        for (caso in casi) conBanco {
            val (allegato, frase) = caso(this)
            chiediEAspetta("cosa c'è scritto?", allegato)
            assertEquals("$frase · Cambia la domanda", sotto()!!.testo)
            assertEquals(0, server.richieste.size)
            chiediEAspetta("che ore sono a Tokyo")
            // Senza la riga della domanda ferma resta solo il controllo su ogni file che esce.
            servizi.archivio.frasi().togli(aperte().single().id)
            chiediEAspetta("e a Roma")
            assertEquals(2, server.richieste.size)
            assertEquals("Va bene.", risposta())
            val uscito = server.uscito.replace("\\/", "/")
            assertFalse(frase, segreto in uscito || Base64.encodeToString(segreto.toByteArray(), Base64.NO_WRAP).take(24) in uscito)
            assertFalse(frase, server.richieste.any { r -> listOf("\"type\":\"document\"", "\"type\":\"image\"").any { it in r.toString() } })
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
    fun `il limite di un testo è uno solo, in caratteri, e sotto quello il file parte`() = conBanco {
        chiediEAspetta("riassumi", testo("a".repeat(2 * 1024 * 1024)))
        assertEquals("«appunti.txt» è troppo lungo per una domanda sola: al massimo 300.000 caratteri · Cambia la domanda", sotto()!!.testo)
        chiediEAspetta("riassumi ancora", testo("a".repeat(400_000)))
        assertEquals("È troppo lungo per una domanda sola: 400.015 caratteri, al massimo 300.000 · Cambia la domanda", sotto()!!.testo)
        assertEquals(0, server.richieste.size)
        // Due byte a lettera: contati come caratteri sarebbero il doppio.
        chiediEAspetta("riassumi adesso", testo("ж".repeat(280_000)))
        assertEquals("Va bene.", risposta())
    }

    @Test
    fun `la seconda domanda su un documento lungo lo ha ancora davanti, e di uno troppo lungo si sa che non c'è più`() = conBanco {
        fun contratto(pezzi: Int) = Allegato.Testo("Articolo inventato. ".repeat(pezzi) + "La penale è di 300 euro.")
        chiediEAspetta("riassumi questo contratto", contratto(11_000))
        chiediEAspetta("e la penale quant'è?")
        assertTrue("La penale è di 300 euro" in blocchi(1).toString())
        ora += 4L * 24 * 3_600_000
        chiediEAspetta("riassumi questo", contratto(14_500))
        chiediEAspetta("e la penale?")
        assertTrue("La penale è di 300 euro" in blocchi(2).toString())
        assertFalse("La penale è di 300 euro" in blocchi(3).toString())
        assertTrue("Un allegato che non hai più davanti: Articolo inventato." in blocchi(3).toString())
        assertTrue("chiedi di allegarlo di nuovo" in server.richieste[3].getJSONArray("system").toString())
    }

    @Test
    fun `le copie vecchie che nessuno nomina se ne vanno, quelle nel filo e nella barra restano`() = conBanco {
        for (n in 1..3) chiediEAspetta("leggi $n", testo("appunti $n"))
        val diChi = filo().map { it.cosa }.filterIsInstance<red.filo.app.comune.contratti.CosaNelFilo.Domanda>().associate { it.testo to it.allegati.single() }
        assertEquals(3, copie().size)
        servizi.filo.togli(filo().first { (it.cosa as? red.filo.app.comune.contratti.CosaNelFilo.Domanda)?.testo == "leggi 1" }.id)
        servizi.filo.togli(filo().first { (it.cosa as? red.filo.app.comune.contratti.CosaNelFilo.Domanda)?.testo == "leggi 2" }.id)
        servizi.bozza.allega(diChi.getValue("leggi 2"))
        kotlinx.coroutines.delay(200)
        copie().forEach { it.setLastModified(ora - 48 * 3_600_000L) }
        spegni()
        accendi()
        domande.motore.lavora()
        assertEquals(setOf("appunti 2", "appunti 3"), copie().map { it.readText() }.toSet())
    }
}
