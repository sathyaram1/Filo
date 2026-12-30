package red.filo.app.comune.contratti

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.runTest
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.Componente
import red.filo.app.finti.AzioneFinta
import red.filo.app.finti.ComponentiFinti
import red.filo.app.finti.FonteDiProposteFinta
import red.filo.app.finti.ModelloFinto
import red.filo.app.finti.PermessiFinti
import red.filo.app.finti.propostaFinta

/** I contratti che non salvano niente, provati con la loro versione finta. JSONObject vuole Android: per questo Robolectric. */
@RunWith(AndroidJUnit4::class)
class ContrattiTest {
    @Test
    fun `un'azione si esegue, dà la frase e si annulla con la sua ricevuta`() = runTest {
        val luce = AzioneFinta()
        val fatta = luce.esegui(JSONObject().put("stanza", "cucina")) as EsitoAzione.Fatta
        assertEquals("Luce accesa in cucina", fatta.frase)
        assertTrue(luce.accesa)
        assertTrue(luce.annulla(fatta.ricevuta!!))
        assertFalse(luce.accesa)
        assertEquals(EsitoAzione.NonRiuscita("Non so in quale stanza"), luce.esegui(JSONObject()))
    }

    @Test
    fun `il modello riceve l'azione col suo schema`() {
        val azione = object : Azione by AzioneFinta() {
            override val parametri = listOf(
                Parametro("stanza", "Quale stanza", scelte = listOf("cucina", "sala")),
                Parametro("minuti", "Per quanto", Parametro.Tipo.INTERO, obbligatorio = false),
            )
        }
        val atteso = """{"name":"accendi_luce","description":"Accende la luce di una stanza","input_schema":{"type":"object",
            "properties":{"stanza":{"type":"string","description":"Quale stanza","enum":["cucina","sala"]},"minuti":{"type":"integer","description":"Per quanto"}},
            "required":["stanza"]}}"""
        assertEquals(JSONObject(atteso).toString(), azione.perIlModello().toString())
    }

    @Test
    fun `il peso di un'azione va da 0 a 4`() = assertEquals((0..4).toList(), Costo.entries.map { it.ordinal })

    @Test
    fun `la risposta arriva a pezzi e finisce col suo costo`() = runTest {
        val modello = ModelloFinto.cheRisponde("Sono le dieci")
        val richiesta = Richiesta(listOf(Messaggio.DellUtente("Che ore sono?")), azioni = listOf(AzioneFinta()))
        val pezzi = modello.chiedi(richiesta).toList()
        assertEquals("Sono le dieci", pezzi.filterIsInstance<Pezzo.Testo>().joinToString("") { it.testo })
        assertEquals(3, pezzi.filterIsInstance<Pezzo.Testo>().size)
        assertEquals(Pezzo.Fine(ModelloFinto.CONSUMO), pezzi.last())
        assertEquals(listOf(richiesta), modello.richieste)
    }

    @Test
    fun `ogni errore arriva come pezzo con la sua causa, e il testo di prima resta`() = runTest {
        assertEquals(setOf("RETE", "CHIAVE", "CREDITI", "TETTO", "POSTO", "LIMITE", "ALTRO"), ErroreModello.entries.map { it.name }.toSet())
        for (causa in ErroreModello.entries) {
            assertEquals(listOf(Pezzo.Testo("Sono "), Pezzo.Errore(causa)), ModelloFinto.cheNonPuo(causa, prima = "Sono ").chiedi(Richiesta(emptyList())).toList())
            assertTrue(causa.frase.isNotBlank())
        }
    }

    @Test
    fun `la riga prende le proposte nell'ordine del disegno e lascia fuori le scadute`() = runTest {
        var toccata = false
        val fonte = FonteDiProposteFinta(
            listOf(
                propostaFinta("passo", Proposta.Ordine.PRIMO_AVVIO),
                propostaFinta("per te", Proposta.Ordine.PER_TE),
                propostaFinta("dopo", Proposta.Ordine.SCADE, scade = 300),
                propostaFinta("scaduta", Proposta.Ordine.SCADE, scade = 100),
                propostaFinta("prima", Proposta.Ordine.SCADE, scade = 200),
                propostaFinta("crediti", Proposta.Ordine.FILO_NON_RISPONDE),
                propostaFinta("codice inquadrato", Proposta.Ordine.ADESSO) { toccata = true },
            ),
        )
        val riga = fonte.proposte.first().perLaRiga(adesso = 100)
        assertEquals(listOf("codice inquadrato", "crediti", "prima","dopo", "per te", "passo"), riga.map { it.testo })
        assertFalse("niente parte prima del tocco", toccata)
        riga.first().alTocco()
        assertTrue(toccata)
    }

    @Test
    fun `il menu ha Chiedi a Filo dopo le sue voci, solo se la cosa si trascina, e sotto ciò che la toglie`() {
        val cosa = CosaTrascinabile("Bussola", Allegato.Testo("Bussola"))
        var chiesta: CosaTrascinabile? = null
        val voci = Menu("Bussola", voci = listOf(VoceDiMenu("Apri") {}), cosa = cosa, inFondo = listOf(VoceDiMenu("Togli") {})).vociConChiedi { chiesta = it }
        assertEquals(listOf("Apri", CHIEDI_A_FILO, "Togli"), voci.map { it.testo })
        voci[1].alTocco()
        assertEquals(cosa, chiesta)
        assertEquals(emptyList<VoceDiMenu>(), Menu("Vuoto").vociConChiedi {})
    }

    @Test
    fun `ogni allegato ha un nome da mostrare`() {
        val nomi = listOf(
            Allegato.Testo("  ciao \n a tutti"), Allegato.Link("https://www.esempio.it/a?b", " "), Allegato.Link("https://esempio.it", "Esempio"),
            Allegato.Immagine("content://foto/1", "image/png", "IMG_20261222_0931.jpg"), Allegato.File("content://file/2", "conto.pdf", "application/pdf"),
        ).map { it.nomeBreve }
        assertEquals(listOf("ciao a tutti", "esempio.it", "Esempio", "Foto", "conto.pdf"), nomi)
    }

    @Test
    fun `un permesso si chiede una volta, e chi l'ha già non si disturba`() = runTest {
        val permessi = PermessiFinti(dati = setOf(Permesso.FOTOCAMERA), risposta = StatoPermesso.NEGATO)
        assertEquals(StatoPermesso.DATO, permessi.chiedi(Permesso.FOTOCAMERA))
        assertEquals(StatoPermesso.MAI_CHIESTO, permessi.stato(Permesso.PERSONE))
        assertEquals(StatoPermesso.NEGATO, permessi.chiedi(Permesso.PERSONE))
        assertEquals(StatoPermesso.NEGATO, permessi.stato(Permesso.PERSONE))
        assertEquals(listOf(Permesso.PERSONE), permessi.chiesti)
        assertTrue(Permesso.entries.all { it.motivo.isNotBlank() })
    }

    @Test
    fun `il componente legato a un permesso si accende col sì e si spegne col no, senza che ci pensi l'area`() = runTest {
        val componenti = ComponentiFinti()
        val permessi = PermessiFinti(componenti = componenti)
        permessi.chiedi(Permesso.CASA)
        permessi.chiedi(Permesso.PERSONE)
        assertEquals(setOf(Componente.CASA), componenti.accesi)
        permessi.risposta = StatoPermesso.NEGATO
        componenti.accendi(Componente.ASCOLTO)
        permessi.chiedi(Permesso.NOTIFICHE)
        assertEquals(setOf(Componente.CASA), componenti.accesi)
    }
}
