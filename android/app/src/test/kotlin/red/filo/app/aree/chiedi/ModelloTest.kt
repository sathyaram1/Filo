package red.filo.app.aree.chiedi

import androidx.core.net.toUri
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlinx.coroutines.flow.toList
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.ServerFinto.Companion.azione
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pensiero
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.chiedi.ServerFinto.Companion.rifiuto
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Foto
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.REGOLA_DEGLI_ARGOMENTI
import red.filo.app.comune.contratti.Richiesta

/** Il modello come lo usano le altre aree, senza passare dalla barra. */
@RunWith(AndroidJUnit4::class)
class ModelloTest {
    private suspend fun Banco.chiama(vararg messaggi: Messaggio) = servizi.modello.chiedi(Richiesta(messaggi.toList(), "Sei il filtro.", azioni.toList())).toList()

    @Test
    fun `risponde a pezzi, e ciò che spende sta nello stesso tetto delle domande`() = conBanco {
        server.poi(pezzi(parole("Tie", "ni")))
        val arrivati = chiama(Messaggio.DellUtente("Pubblicità o no?"))
        assertEquals(listOf("Tie", "ni"), arrivati.filterIsInstance<Pezzo.Testo>().map { it.testo })
        assertEquals(speso(), (arrivati.last() as Pezzo.Fine).consumo.microdollari)
        assertTrue(speso() > 0)
        servizi.impostazioni.scrivi(TETTO, 1)
        servizi.archivio.spesa().aggiungi(red.filo.app.comune.archivio.RigaSpesa(quando = ora, modello = "claude-opus-5-6", perche = "prova", ingresso = 1, uscita = 1, microdollari = 999_000))
        assertEquals(listOf(Pezzo.Errore(ErroreModello.TETTO)), chiama(Messaggio.DellUtente("E questa?")))
        assertEquals("al tetto non parte niente", 1, server.richieste.size)
    }

    @Test
    fun `vicino al tetto si ferma chi cede, e il filtro va avanti`() = conBanco {
        servizi.impostazioni.scrivi(TETTO, 10)
        servizi.archivio.spesa().aggiungi(red.filo.app.comune.archivio.RigaSpesa(quando = ora, modello = "claude-opus-5-6", perche = "prova", ingresso = 1, uscita = 1, microdollari = 9_100_000))
        val filtro = Richiesta(listOf(Messaggio.DellUtente("Pubblicità o no?")), "", emptyList(), daSola = true)
        assertEquals(listOf(Pezzo.Errore(ErroreModello.TETTO)), servizi.modello.chiedi(filtro.copy(cede = true)).toList())
        assertEquals(Pezzo.Testo("Va bene."), servizi.modello.chiedi(filtro).toList().first())
    }

    @Test
    fun `ogni guasto torna con la sua causa, e non lancia`() = conBanco {
        val casi = listOf(
            rifiuto(401, "authentication_error") to ErroreModello.CHIAVE,
            rifiuto(402, "billing_error") to ErroreModello.CREDITI,
            rifiuto(529, "overloaded_error") to ErroreModello.ALTRO,
            pezzi(perche = "refusal") to ErroreModello.ALTRO,
        )
        for ((risposta, causa) in casi) {
            server.poi(risposta)
            assertEquals(Pezzo.Errore(causa), chiama(Messaggio.DellUtente("Pubblicità o no?")).last())
        }
        server.rete = false
        assertEquals(listOf(Pezzo.Errore(ErroreModello.RETE)), chiama(Messaggio.DellUtente("Pubblicità o no?")))
        server.rete = true
        domande.chiave.togli()
        assertEquals(listOf(Pezzo.Errore(ErroreModello.CHIAVE)), chiama(Messaggio.DellUtente("Pubblicità o no?")))
    }

    @Test
    fun `dopo un'azione riprende con ciò che aveva pensato e l'esito`() {
        conBanco(AzioneContata("zittisci", Costo.SI_DISFA)) {
            server.poi(pezzi(pensiero("firma-1"), azione("zittisci", mapOf("a" to "Offerte")), perche = "tool_use"))
            val prima = Messaggio.DellUtente("Troppe offerte")
            val chiesta = chiama(prima).filterIsInstance<Pezzo.VuoleAzione>().single()
            assertEquals("zittisci" to "Offerte", chiesta.nome to chiesta.argomenti.getString("a"))
            assertTrue("la fa chi ha chiesto", (azioni.single() as AzioneContata).fatte.isEmpty())
            val dopo = chiama(prima, Messaggio.DiFilo("", listOf(chiesta)), Messaggio.EsitoDiAzione(chiesta.id, "Fatto"))
            assertEquals(Pezzo.Testo("Va bene."), dopo.first())
            val (_, sua, esito) = server.richieste[1].getJSONArray("messages").oggetti().map { it.getJSONArray("content").oggetti() }
            assertEquals("firma-1", sua[0].getString("signature"))
            assertEquals(chiesta.id to "Fatto", esito.single().let { it.getString("tool_use_id") to it.getString("content") })
            assertTrue("al passo dopo tutto questo si rilegge a un decimo", esito.single().has("cache_control"))
        }
    }

    @Test
    fun `un'immagine va con l'esito del suo passo, nella forma che il modello accetta`() = conBanco(AzioneContata("vedi", Costo.SI_DISFA)) {
        server.poi(pezzi(azione("vedi", emptyMap()), perche = "tool_use"))
        val prima = Messaggio.DellUtente("Che foto c'è?")
        val chiesta = chiama(prima).filterIsInstance<Pezzo.VuoleAzione>().single()
        chiama(prima, Messaggio.DiFilo("", listOf(chiesta)), Messaggio.EsitoDiAzione(chiesta.id, "Ecco", foto = Foto(byteArrayOf(1, 2, 3), 100, 50)))
        val esito = server.richieste[1].getJSONArray("messages").oggetti().last().getJSONArray("content").oggetti().single()
        assertEquals("tool_result" to chiesta.id, esito.getString("type") to esito.getString("tool_use_id"))
        val (testo, immagine) = esito.getJSONArray("content").oggetti()
        assertEquals("text" to "Ecco", testo.getString("type") to testo.getString("text"))
        val fonte = immagine.getJSONObject("source")
        assertEquals(listOf("image", "base64", "image/jpeg", "AQID"), listOf(immagine.getString("type"), fonte.getString("type"), fonte.getString("media_type"), fonte.getString("data")))
    }

    @Test
    fun `di un allegato esce solo la copia tenuta da Filo, e il modello sa che è un dato`() = conBanco {
        fun file(dove: String, contenuto: String) = File(contesto.filesDir, dove).apply { parentFile!!.mkdirs(); writeText(contenuto) }
        val file = listOf(file("privato.txt", "Notifica inventata"), file("allegati/copia-inventata", "un volantino inventato"))
        try {
            chiama(Messaggio.DellUtente("Cos'è?", file.map { Allegato.File(it.toUri().toString(), "foglio.txt", "text/plain") }))
            assertTrue("un volantino inventato" in server.uscito)
            assertFalse("Notifica inventata" in server.uscito)
            assertTrue(REGOLA_DEGLI_ARGOMENTI in server.richieste.single().getJSONArray("system").oggetti().joinToString { it.getString("text") })
        } finally {
            file.forEach { it.delete() }
        }
    }
}
