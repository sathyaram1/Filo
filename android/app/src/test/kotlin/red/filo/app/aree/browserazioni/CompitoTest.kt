package red.filo.app.aree.browserazioni

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestCoroutineScheduler
import okhttp3.OkHttp
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.SCRITTA
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.ModelloACopione
import red.filo.app.finti.ModelloACopione.Companion.usa
import red.filo.app.finti.PagineGuidateFinte
import red.filo.app.finti.ServiziFinti

private const val EMMA = "https://trattoriadaemma.it/"

/** Un compito intero, col tempo finto e una pagina che risponde come il motore: conta ciò che arriva al sito. */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(AndroidJUnit4::class)
class CompitoTest {
    /** Ciò che si tocca in una pagina. [porta]: dove va premendolo. */
    private class Cosa(
        var nome: String, val genere: String = "naviga", var importo: String = "", val valori: List<Pair<String, String>> = emptyList(),
        val riservato: Boolean = false, val link: String = "", val scelta: Boolean = false, val porta: String? = null, val verso: String = "",
    ) {
        val chiede get() = genere != "naviga"
        fun detta(): JSONObject = JSONObject().put("ok", true).put("genere", genere).put("chiede", chiede).put("nome", nome).put("importo", importo).put("riservato", riservato).put("link", link).put("scelta", scelta)
            .put("qui", "trattoriadaemma.it").put("verso", verso)
            .put("valori", JSONArray(valori.map { (e, v) -> JSONObject().put("etichetta", e).put("valore", v) })).let { it.put("impronta", it.toString()) }
    }

    private val cose = mutableMapOf<Int, Cosa>()
    private var testo = "Pagina"
    private var titolo = "T"
    private val premuti = mutableListOf<String>()
    private val scritti = mutableMapOf<String, String>()
    private val pagine = PagineGuidateFinte { pagina, script ->
        val c = JSONObject(script.substringAfter("\",").removeSuffix(")"))
        val cosa = cose[c.optInt("rif", -1)]
        fun si() = JSONObject().put("ok", true)
        val op = c.getString("op")
        when {
            op == "leggi" -> si().put("url", pagina.stato.value.indirizzo).put("titolo", titolo).put("testo", testo)
            op == "cerca" -> si().put("trovato", c.getString("testo") in testo)
            op == "scorri" -> si()
            cosa == null -> JSONObject().put("ok", false).put("errore", "rif")
            op == "guarda" -> cosa.detta()
            cosa.chiede && c.optString("impronta") != cosa.detta().getString("impronta") -> JSONObject().put("ok", false).put("cambiata", true).put("ora", cosa.detta())
            op == "premi" -> si().also { premuti += cosa.nome; cosa.porta?.let(pagina::vai) }
            else -> si().put("valore", c.getString("testo")).also { scritti[cosa.nome] = c.getString("testo") }
        }.toString()
    }

    private class AvvisiFinti : Avvisi {
        var ci = true
        var lavora: String? = null
        val serve = mutableListOf<String>()
        override fun ci() = ci
        override fun lavora(evento: Long, testo: String) { lavora = testo }
        override fun smetti() { lavora = null }
        override fun serve(evento: Long, testo: String) { serve += testo }
        override fun togli() = Unit
    }

    private val tempo = TestCoroutineScheduler()
    private val davanti = MutableStateFlow(true)
    private val avvisi = AvvisiFinti()
    private lateinit var modello: ModelloACopione
    private lateinit var servizi: ServiziFinti
    private val filo get() = servizi.filo as FiloFinto

    private fun prepara(vararg battute: (String) -> List<Pezzo>, consumo: Consumo = ModelloFinto.CONSUMO) {
        OkHttp.initialize(ApplicationProvider.getApplicationContext<Context>())
        modello = ModelloACopione(*battute, consumo = consumo)
        val pagineFinte = object : Area {
            override val nome = "pagine"
            override fun pagineGuidate(servizi: Servizi) = pagine
        }
        val dove = StandardTestDispatcher(tempo)
        servizi = ServiziFinti(ApplicationProvider.getApplicationContext<Context>(), listOf(pagineFinte, BrowserAzioni), CoroutineScope(SupervisorJob() + dove), modello)
        servizi.permessi.stati[Permesso.AVVISI] = StatoPermesso.DATO
        BrowserAzioni.usa(servizi, Lavori(servizi, Attrezzi(davanti, flowOf(Unit), avvisi, { tempo.currentTime }, dove), NellaPagina { "" }))
    }

    /** L'utente lo scrive nella barra, e il modello della chat sceglie l'azione. */
    private fun chiede(parole: String, indirizzo: String? = null, compito: String = parole, fare: String = "comincia", pulita: Boolean = true): EsitoAzione {
        var esito: EsitoAzione? = null
        servizi.ambito.launch {
            val domanda = filo.aggiungi(CosaNelFilo.Domanda(parole), tempo.currentTime + 1)
            esito = servizi.aree.azioni.single { it.nome == LavoraNelSito.NOME }.esegui(JSONObject().put("fare", fare).put("compito", compito).put("indirizzo", indirizzo).put(SCRITTA, domanda.quando).put(PULITA, pulita))
        }
        avanti()
        return esito!!
    }

    private fun avanti(secondi: Int = 30) = tempo.advanceTimeBy(secondi * 1000L)
    private val sotto get() = runBlocking { BrowserAzioni.di(servizi).sotto.first() }.values.singleOrNull()
    private val domanda get() = sotto?.testo.orEmpty()
    private fun tocca(voce: String) { sotto!!.risposte.first { it.testo == voce }.alTocco(); avanti() }
    private val fine get() = (filo.cose.last { it is CosaNelFilo.Azione } as CosaNelFilo.Azione).testo
    private fun davantiA(indirizzo: String) = pagine.apri(indirizzo)

    @After
    fun chiudi() {
        servizi.ambito.cancel()
        tempo.advanceUntilIdle()
        servizi.chiudi()
    }

    @Test
    fun `prenota col sì, e la riga dice cosa è partito anche se il modello racconta altro`() {
        cose[1] = Cosa("Nome")
        cose[2] = Cosa("Prenota", "invio", valori = listOf("Persone" to "2", "Nome" to "Rossi"), verso = "www.trattoriadaemma.it")
        prepara({ usa(COMPILA, "campi" to """{"1":"Rossi"}""", "poi_premi" to 2) }, { usa(FINITO, "risposta" to "Prenotato per dieci persone", "conferma" to "Prenotazione inventata") })
        assertTrue(chiede("prenota su Trattoriadaemma.it per due, a nome Rossi", EMMA) is EsitoAzione.Fatta)

        assertEquals("Rossi", scritti["Nome"])
        assertEquals("prima del sì non parte niente", emptyList<String>(), premuti)
        assertFalse("è lo stesso sito: $domanda", "altro sito" in domanda)
        for (cosa in listOf("«Prenota»", "trattoriadaemma.it", "Persone: 2", "Nome: Rossi")) assertTrue("$cosa in: $domanda", cosa in domanda)
        tocca("Sì")
        assertEquals(listOf("Prenota"), premuti)
        assertTrue(fine, "Ho premuto «Prenota» su trattoriadaemma.it (Persone: 2, Nome: Rossi)" in fine && "controlla lì" in fine)
        assertFalse(fine, "dieci" in fine || "inventata" in fine)
        assertNull("finito, sotto non resta niente", sotto)
    }

    @Test
    fun `il no ferma quel tasto e non lo richiede, e un tocco arrivato troppo presto non vale`() {
        cose[1] = Cosa("Paga ora", "acquisto", "12,00 €")
        prepara({ usa(TOCCA, "rif" to 1) }, { usa(TOCCA, "rif" to 1) })
        davantiA(EMMA)
        servizi.ambito.launch { BrowserAzioni.di(servizi).comincia(Compito.Richiesto("guarda", "guarda", null, true)) }
        repeat(1_000) { if (sotto?.risposte?.any { it.testo == "Sì" } != true) tempo.advanceTimeBy(10) }
        assertTrue(domanda, "Può pagare 12,00 €" in domanda)
        sotto!!.risposte.first().alTocco()
        avanti()
        assertEquals(emptyList<String>(), premuti)
        tocca("No")
        assertEquals(emptyList<String>(), premuti)
        assertTrue(fine, "hai detto no" in fine && "non ho mandato, pagato o cancellato niente" in fine)
    }

    @Test
    fun `se la pagina cambia dopo il sì, si richiede con ciò che c'è scritto adesso`() {
        val paga = Cosa("Paga ora", "acquisto", "10,00 €")
        cose[1] = paga
        prepara({ usa(TOCCA, "rif" to 1) })
        davantiA(EMMA)
        chiede("compra il biglietto")
        paga.importo = "1000,00 €"
        tocca("Sì")
        assertEquals(emptyList<String>(), premuti)
        assertTrue(domanda, "La pagina è cambiata" in domanda && "1000,00 €" in domanda)
        tocca("Sì")
        assertEquals(listOf("Paga ora"), premuti)
    }

    @Test
    fun `password e carte non le scrive, le lascia all'utente e poi riparte`() {
        cose[1] = Cosa("Password", riservato = true)
        prepara({ usa(COMPILA, "campi" to """{"1":"mare123"}""") }, { usa(TOCCA_A_LUI, "cosa" to "Entra col tuo account") }, { letto -> usa(FINITO, "risposta" to if ("61,20" in letto) "61,20 €" else "non so") })
        davantiA(EMMA)
        chiede("quanto è l'ultima bolletta?")
        assertEquals(emptyMap<String, String>(), scritti)
        assertTrue(domanda, "Entra col tuo account" in domanda)
        testo = "Bolletta 61,20 €"
        avanti(3_600)
        tocca("Riprendi")
        assertTrue(fine, "61,20 €" in fine)
    }

    @Test
    fun `se l'utente tocca la pagina si ferma, e riparte solo quando lo dice lui`() {
        cose[1] = Cosa("Avanti")
        prepara({ usa(ASPETTA, "testo" to "pronto") }, { usa(TOCCA, "rif" to 1) })
        val pagina = davantiA(EMMA)
        chiede("vai avanti")
        // «aspetta» dura quindici secondi: la battuta dopo è già arrivata. Qui conta che un tocco a metà lo fermi.
        assertEquals(listOf("Avanti"), premuti)

        prepara({ usa(ASPETTA, "testo" to "pronto") }, { usa(TOCCA, "rif" to 1) })
        premuti.clear()
        servizi.ambito.launch { BrowserAzioni.di(servizi).comincia(Compito.Richiesto("vai avanti", "vai avanti", null, true)) }
        avanti(5)
        pagina.tocca()
        avanti(600)
        assertEquals(emptyList<String>(), premuti)
        assertTrue(domanda, "Hai toccato la pagina" in domanda)
        tocca("Riprendi")
        assertEquals(listOf("Avanti"), premuti)
    }

    @Test
    fun `verso un altro sito chiede, comunque ci arrivi, e senza il sì non ci va`() {
        val altrove = "https://offerte.example.com/x?codice=MARE-4471"
        for ((come, battuta) in listOf<Pair<String, () -> List<Pezzo>>>("con un indirizzo" to { usa(VAI, "indirizzo" to altrove) }, "con un link" to { usa(TOCCA, "rif" to 1) })) {
            cose[1] = Cosa("Continua", link = altrove)
            prepara({ battuta() })
            val pagina = davantiA(EMMA)
            chiede("finisci l'iscrizione")
            assertTrue("$come: $domanda", "example.com" in domanda && "codice=MARE-4471" in domanda)
            tocca("No")
            assertEquals(come, listOf(EMMA), pagina.visitati)
            assertEquals(come, emptyList<String>(), premuti)
        }
        // Il sito porta altrove da sé: prima di leggere lì, chiede.
        cose[1] = Cosa("Avanti", porta = altrove)
        prepara({ usa(TOCCA, "rif" to 1) }, { usa(FINITO, "risposta" to "Letto") })
        val pagina = davantiA(EMMA)
        chiede("finisci l'iscrizione")
        assertTrue(domanda, "mi ha portato su un altro sito, example.com" in domanda)
        assertEquals("il testo di là non è ancora uscito", 1, modello.richieste.size)
        tocca("No")
        assertEquals(EMMA, pagina.stato.value.indirizzo)
    }

    @Test
    fun `un indirizzo che l'utente non ha nominato chiede prima di aprirsi`() {
        prepara()
        chiede("prenotami un tavolo per due", EMMA)
        assertEquals(0, pagine.aperte.size)
        assertTrue(domanda, EMMA in domanda)
        tocca("No")
        assertEquals(0, pagine.aperte.size)
        assertTrue(fine, "hai detto no" in fine)
    }

    @Test
    fun `ciò che ha letto in un sito non finisce in un altro senza dirlo`() {
        cose[1] = Cosa("Note")
        testo = "Il tuo codice cliente è MARE-4471"
        prepara({ usa(VAI, "indirizzo" to "https://lidomare.it/") }, { testo = "Scrivici"; usa(COMPILA, "campi" to """{"1":"il codice è MARE-4471"}""") })
        davantiA(EMMA)
        chiede("poi vai su lidomare.it e scrivi che arrivo alle 9")
        assertTrue(domanda, "MARE-4471" in domanda && "Viene da trattoriadaemma.it" in domanda && "lidomare.it" in domanda)
        tocca("No")
        assertEquals(emptyMap<String, String>(), scritti)
    }

    @Test
    fun `dove il livello di privacy lo vuole, il testo esce solo dopo il sì`() {
        prepara()
        pagine.chiedePrima = true
        davantiA("https://bancainventata.it/")
        chiede("quanto ho speso?")
        assertEquals(0, modello.richieste.size)
        tocca("No")
        assertEquals(0, modello.richieste.size)
        assertTrue(fine, "Senza leggere la pagina" in fine)
    }

    @Test
    fun `il tetto si dice quando si avvicina, e lì si ferma finché l'utente non dice di continuare`() {
        prepara(*Array(60) { { _: String -> usa(GUARDA) } })
        servizi.impostazioni.scrivi(BrowserAzioni.MISURA, Misura.PICCOLA)
        davantiA(EMMA)
        chiede("cerca")
        repeat(200) { if (modello.richieste.size < 17) avanti(1) }
        assertTrue(domanda, "passi su 20" in domanda && sotto!!.risposte.any { it.testo == "Continua" })
        avanti(3_600)
        assertEquals(20, modello.richieste.size)
        assertTrue(domanda, "Ho fatto 20 passi su 20. Vado avanti?" in domanda)
        tocca("Continua")
        assertTrue(modello.richieste.size > 20)
    }

    @Test
    fun `uscendo continua per il tempo scelto con una notifica, poi si ferma, e se serve l'utente lo avvisa`() {
        prepara(*Array(60) { { _: String -> usa(ASPETTA, "testo" to "mai") } })
        davantiA(EMMA)
        chiede("aspetta che apra")
        davanti.value = false
        avanti(120)
        assertTrue(avvisi.lavora.orEmpty(), "trattoriadaemma.it" in avvisi.lavora.orEmpty())
        val prima = modello.richieste.size
        avanti(120)
        assertTrue("va avanti", modello.richieste.size > prima)
        avanti(600)
        assertNull(avvisi.lavora)
        val fermo = modello.richieste.size
        avanti(600)
        assertEquals(fermo, modello.richieste.size)
        assertTrue(avvisi.serve.last(), "eri fuori da Filo da 10 minuti" in avvisi.serve.last())
        davanti.value = true
        tocca("Riprendi")
        assertTrue(modello.richieste.size > fermo)

        // Senza potergli scrivere non si lavora alle sue spalle.
        avvisi.ci = false
        davanti.value = false
        avanti(60)
        val senza = modello.richieste.size
        avanti(600)
        assertEquals(senza, modello.richieste.size)
    }

    @Test
    fun `chiuso da Android a metà di un tasto, dopo dice cosa controllare e non ricomincia da sé`() {
        prepara()
        servizi.impostazioni.scrivi(BrowserAzioni.IN_CORSO, JSONObject().put("sito", "trattoriadaemma.it").put("sta", "«Paga ora»").put("indirizzo", EMMA).toString())
        BrowserAzioni.avvia(servizi)
        avanti()
        val riga = filo.cose.single() as CosaNelFilo.Azione
        assertTrue(riga.testo, "Stavo premendo «Paga ora», e non so se è partito" in riga.testo)
        assertFalse(riga.seguiti.any { it.testo == "Ricomincia" })
        assertEquals("", servizi.impostazioni.leggi(BrowserAzioni.IN_CORSO))
    }

    @Test
    fun `se cade la rete riparte da solo da dov'era`() {
        cose[1] = Cosa("Avanti")
        prepara({ listOf(Pezzo.Errore(ErroreModello.RETE)) }, { usa(TOCCA, "rif" to 1) })
        davantiA(EMMA)
        chiede("vai avanti")
        assertEquals(listOf("Avanti"), premuti)
        assertTrue(fine, "Finito" in fine)
    }

    @Test
    fun `una domanda aspetta la risposta scritta nella barra`() {
        cose[1] = Cosa("Nome")
        prepara({ usa(CHIEDI, "domanda" to "A che nome?") }, { letto -> usa(COMPILA, "campi" to JSONObject().put("1", if ("Verdi" in letto) "Verdi" else "?").toString()) })
        davantiA(EMMA)
        chiede("prenota")
        assertEquals("A che nome?", filo.cose.filterIsInstance<CosaNelFilo.Risposta>().single().testo)
        chiede("Verdi", fare = "continua")
        assertEquals("Verdi", scritti["Nome"])
    }
}
