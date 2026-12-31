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
import red.filo.app.comune.contratti.Consumo
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.PULITA
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.SCRITTA
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.ModelloACopione
import red.filo.app.finti.ModelloACopione.Companion.usa
import red.filo.app.finti.ModelloFinto
import red.filo.app.finti.PagineGuidateFinte
import red.filo.app.finti.ServiziFinti

private const val EMMA = "https://trattoriadaemma.it/"

/** Un compito intero, col tempo finto e una pagina che risponde come il motore: conta ciò che arriva al sito. */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(AndroidJUnit4::class)
class CompitoGiro2Test {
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
    fun `r3 chi chiede un'informazione la legge anche se per arrivarci ha detto un sì`() {
        cose[1] = Cosa("Cena", "invio")
        prepara({ usa(TOCCA, "rif" to 1) }, { usa(FINITO, "risposta" to "Il primo tavolo libero è alle 21:30") })
        davantiA(EMMA)
        chiede("a che ora c'è posto a cena?")
        tocca("Sì")
        println("FINE: $fine")
        assertTrue(fine, "21:30" in fine)
    }

    @Test
    fun `r5 una risposta che si capisce solo dal filo arriva al lavoro com'è stata capita`() {
        cose[1] = Cosa("Nome")
        prepara({ usa(CHIEDI, "domanda" to "A che nome?") }, { letto -> usa(COMPILA, "campi" to JSONObject().put("1", if ("Verdi" in letto) "Verdi" else "?").toString()) })
        davantiA(EMMA)
        chiede("prenota")
        chiede("il solito", compito = "Verdi", fare = "continua")
        println("MSG: ${modello.richieste.last().messaggi.takeLast(3)}")
        assertEquals("Verdi", scritti["Nome"])
    }
}
