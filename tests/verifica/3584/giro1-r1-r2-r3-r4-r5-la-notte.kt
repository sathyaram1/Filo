package red.filo.app.aree.riflessione

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.diventarecasa.DiventareCasa
import red.filo.app.aree.ricerca.Motore
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaRiletta
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.archivio.RigaScelta.Dove
import red.filo.app.comune.archivio.RigaScelta.Gesto
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Consumo
import red.filo.app.comune.contratti.Correzione
import red.filo.app.comune.contratti.CorrezioniDelleNotifiche
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.comune.segui
import red.filo.app.finti.ServiziFinti

/** Va in `android/app/src/test/kotlin/red/filo/app/aree/riflessione/`. */
@RunWith(AndroidJUnit4::class)
class Giro1Notte {
    private class Finto(var risponde: suspend (String) -> String) : Modello {
        val lette = mutableListOf<String>()
        override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
            val testo = (richiesta.messaggi.single() as Messaggio.DellUtente).testo
            lette += testo
            emit(Pezzo.Testo(risponde(testo)))
            emit(Pezzo.Fine(Consumo("finto", 100, 20, 1_000)))
        }
    }

    private class FiltroFinto : CorrezioniDelleNotifiche {
        override val acceso = MutableStateFlow(true)
        override suspend fun daRileggere() = emptyList<Correzione>()
    }

    private val conIlFiltro = object : Area {
        override val nome = "filtro"
        override fun correzioni(servizi: Servizi) = FiltroFinto()
    }
    private val modello = Finto { FINE }
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val servizi = ServiziFinti(contesto, listOf(Riflessione, conIlFiltro), modello = modello)
    private val zona = ZoneId.systemDefault()
    private val alleTre = LocalDate.of(2026, 3, 11).atTime(3, 0).atZone(zona).toInstant().toEpochMilli()
    private val laSera = alleTre - 5 * 3_600_000L

    private fun app(nome: String, pacchetto: String) = VoceDiRicerca("app", "$pacchetto/Principale", TipoDiVoce.APP, nome, apri = Apertura.App(pacchetto, "Principale"))
    private fun persona(nome: String) = VoceDiRicerca("persone", nome.lowercase(), TipoDiVoce.PERSONA, nome, apri = Apertura.Intento("intent:#Intent;end"))

    @Before
    fun prepara() = runBlocking {
        servizi.ricerca.scrivi("app", listOf(app("Voltaria", "finta.voltaria"), app("Turnario", "finta.turnario")))
        servizi.ricerca.scrivi("persone", listOf(persona("Giulia Inventata"), persona("Dario Inventato")))
        servizi.archivio.riflessione().segnaRilette(servizi.ricerca.leggi().map { RigaRiletta("ricerche", "app:${it.chiave}", 0) })
    }

    @After
    fun chiudi() = servizi.chiudi()

    private suspend fun cerca(frase: String, poi: String? = null, quando: Long = laSera) {
        servizi.archivio.scelte().aggiungi(RigaScelta(quando = quando, dove = Dove.RICERCA, scelta = Gesto.CHIESTA, cosa = "", frase = frase))
        if (poi != null) servizi.archivio.scelte().aggiungi(RigaScelta(quando = quando + 30_000, dove = Dove.RICERCA, scelta = Gesto.APERTA, cosa = poi, frase = "altro"))
    }

    private suspend fun lavora() = Notte(servizi, { alleTre }, zona).lavora()
    private suspend fun trova(parola: String) = Motore(servizi.ricerca.leggi()).cerca(parola).risultati.map { it.voce.nome }
    private suspend fun imparate() = servizi.archivio.riflessione().imparate().first()
    private suspend fun righe() = servizi.filo.flusso().first().mapNotNull { e -> (e.cosa as? CosaNelFilo.Azione)?.let { e.id to it } }
    private fun String.codice(nome: String) = lines().first { nome in it }.substringBefore(' ')
    private fun String.impara(dove: String, parola: String) =
        """{"trova":"${codice(dove)}","cercata":"${codice("«$parola»")}","parole":{"$parola":3},"perche":"Una prova"}"""

    @Test
    fun `r1 le spiegazioni della pagina di Filo non promettono che resti tutto sul telefono ciò che la notte manda`() {
        val intera = ServiziFinti(contesto, listOf(DiventareCasa, Riflessione))
        try {
            val voci = intera.aree.vociDiPagina
            val persone = voci.first { it.testo == "Cerca fra le persone" }.spiegazione
            assertFalse(persone, "restano sul telefono" in persone)
            val uso = voci.first { it.testo == "Vede quali app usi" }.spiegazione
            assertFalse(uso, "Resta tutto sul telefono" in uso)
        } finally { intera.chiudi() }
    }

    @Test
    fun `r2 chiesto a Filo, una persona a cui Filo ha scritto subito dopo arriva alla notte`() = runBlocking {
        cerca("scrivi a mio fratello che arrivo")
        servizi.archivio.scelte().aggiungi(RigaScelta(quando = laSera + 40_000, dove = Dove.AZIONI, scelta = Gesto.APERTA, cosa = "persona dario inventato"))
        lavora()
        assertTrue(modello.lette.single(), "Dario" in modello.lette.single())
    }

    @Test
    fun `r3 riacceso un argomento solo, l'altro resta spento`() = runBlocking {
        val voci = Riflessione.vociDiPagina(servizi)
        voci.first().alTocco()
        voci.single { it.testo == "Parole con cui cerchi" }.alTocco()
        assertEquals("Spento", voci.single { it.testo == "Notifiche che correggi" }.valore.first())
    }

    @Test
    fun `r4 Annulla tutto e poi Rimetti tutto non riporta la parola sbagliata tolta prima da sola`() = runBlocking {
        cerca("bolletta", poi = "app/finta.voltaria/Principale")
        cerca("turni", poi = "app/finta.turnario/Principale", quando = laSera + 600_000)
        modello.risponde = { it.impara("Voltaria", "bolletta") + "\n" + it.impara("Voltaria", "turni") + "\n" + FINE }
        lavora()
        servizi.annulla(imparate().filter { it.testo == "turni" }, annullata = true)
        val (id, riga) = righe().single()
        servizi.segui(id, riga.seguiti.single { it.testo == "Annulla tutto" })
        servizi.segui(id, righe().single().second.seguiti.single { it.testo == "Rimetti tutto" })
        assertTrue("Voltaria" in trova("bolletta"))
        assertFalse("Voltaria" in trova("turni"))
    }

    @Test
    fun `r5 dentro una frase la parola imparata si vede come un nome`() = runBlocking {
        cerca("bolletta", poi = "app/finta.voltaria/Principale")
        modello.risponde = { it.impara("Voltaria", "bolletta") + "\n" + FINE }
        lavora()
        assertTrue("Voltaria" in trova("apri voltaria"))
        assertTrue("Voltaria" in trova("la bolletta"))
        assertTrue("Voltaria" in trova("apri la bolletta"))
    }

    private companion object {
        const val FINE = """{"fine":true}"""
    }
}
