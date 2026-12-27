package red.filo.app.comune

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.runTest
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.FiloApp
import red.filo.app.ServiziVeri
import red.filo.app.aree.AREE
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.finti.AzioneFinta
import red.filo.app.finti.FonteDiProposteFinta
import red.filo.app.finti.FonteFinta
import red.filo.app.finti.ModelloFinto
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.propostaFinta

/** Un'area intera scritta in un posto solo: è ciò che fa chi ne costruisce una. */
private object AreaDiProva : Area {
    val volume = Impostazione.intero("prova.volume", 5, 0..10)
    var partita = 0

    override val nome = "prova"
    override val impostazioni = listOf(volume)
    override fun fonti(servizi: Servizi) = listOf(FonteFinta())
    override fun azioni(servizi: Servizi) = listOf(AzioneFinta())
    override fun proposte(servizi: Servizi) = listOf(FonteDiProposteFinta(listOf(propostaFinta("Riprendi") { servizi.navigazione.apri("prova") })))
    override fun schermate(servizi: Servizi) = listOf(Schermata("prova") {})
    override fun vociDiPagina(servizi: Servizi) = listOf(
        VoceDiPagina(VoceDiPagina.Posto.ASPETTO, "Sfondo", "Cosa c'è dietro") {},
        VoceDiPagina(VoceDiPagina.Posto.CASA, "Filo è la casa", "Il tasto casa apre Filo") {},
    )
    override fun avvia(servizi: Servizi) { partita++ }
}

@RunWith(AndroidJUnit4::class)
class AreeTest {
    private val app = ApplicationProvider.getApplicationContext<FiloApp>()

    @Test
    fun `un'area aggiunta all'elenco porta la sua fonte, la sua azione e la sua proposta`() = runTest {
        val servizi = ServiziFinti(app, listOf(AreaDiProva))
        servizi.aree.avvia()
        assertEquals(1, AreaDiProva.partita)

        servizi.aree.fonti.forEach { it.aggiorna(servizi.ricerca) }
        assertTrue(servizi.ricerca.leggi().any { it.nome == "Bussola" })

        val azione = servizi.aree.azioni.single { it.nome == "accendi_luce" }
        val fatta = azione.esegui(JSONObject().put("stanza", "cucina")) as EsitoAzione.Fatta
        servizi.filo.aggiungi(CosaNelFilo.Azione(fatta.frase))
        assertEquals("Luce accesa in cucina", (servizi.filo.flusso().first().single().cosa as CosaNelFilo.Azione).testo)

        servizi.aree.proposte.flatMap { it.proposte.first() }.single { it.testo == "Riprendi" }.alTocco()
        assertEquals("prova", servizi.navigazione.pila.value.last().schermata)

        assertEquals(5, servizi.impostazioni.leggi(AreaDiProva.volume))
        assertEquals("l'ordine è quello della pagina", listOf("Filo è la casa", "Sfondo"), servizi.aree.vociDiPagina.map { it.testo })
    }

    @Test
    fun `due aree che danno lo stesso nome a due cose si fermano subito`() {
        val gemella = object : Area by AreaDiProva { override val nome = "gemella" }
        val aree = ServiziFinti(app, listOf(AreaDiProva, gemella)).aree
        val tutte = listOf<() -> Any>({ aree.fonti }, { aree.azioni }, { aree.schermate }, { aree.impostazioni })
        tutte.forEach { assertThrows(IllegalStateException::class.java) { it() } }
    }

    @Test
    fun `il modello lo porta un'area sola`() {
        class ConModello(override val nome: String) : Area { override fun modello(servizi: Servizi) = ModelloFinto.cheRisponde(nome) }
        val una = ConModello("una")
        assertTrue(ServiziFinti(app, listOf(una)).aree.modello != null)
        assertThrows(IllegalStateException::class.java) { ServiziFinti(app, listOf(una, ConModello("due"))).aree.modello }
    }

    // Si montano senza avviarle: una prova così breve finirebbe prima dei loro lavori, che cadrebbero sulla prova dopo.
    @Test
    fun `le aree vere stanno insieme, ognuna col nome della sua cartella`() {
        for (area in AREE) assertEquals("red.filo.app.aree.${area.nome}", area.javaClass.packageName)
        assertEquals(AREE.size, AREE.map { it.nome }.toSet().size)
        with(ServiziVeri(app, AREE).aree) { listOf(fonti, azioni, proposte, schermate, vociDiPagina, impostazioni) }
    }

    @Test
    fun `senza chiave l'app funziona, e alla domanda dice che le serve`() = runTest {
        assertEquals(listOf(Pezzo.Errore(ErroreModello.CHIAVE)), ServiziVeri(app, emptyList()).modello.chiedi(Richiesta(emptyList())).toList())
    }
}
