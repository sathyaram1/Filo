package red.filo.app.aree.browserazioni

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestCoroutineScheduler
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
import red.filo.app.comune.PRIMA_DEL_TOCCO
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.SCRITTA
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.ModelloACopione
import red.filo.app.finti.ModelloACopione.Companion.usa
import red.filo.app.finti.PagineGuidateFinte
import red.filo.app.finti.ServiziFinti

/** Un compito intero, col tempo finto e una pagina che risponde come il motore: conta ciò che arriva al sito. */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(AndroidJUnit4::class)
class CompitoTest {
    /** Ciò che si tocca in una pagina, col suo numero. */
    private class Cosa(var nome: String, var genere: String = "naviga", var importo: String = "", var valori: List<Pair<String, String>> = emptyList(), val riservato: Boolean = false, val link: String = "", val scelta: Boolean = false, val porta: String? = null) {
        val chiede get() = genere != "naviga" && genere != "carrello"
        fun detta() = JSONObject().put("ok", true).put("genere", genere).put("chiede", chiede).put("nome", nome).put("importo", importo).put("riservato", riservato).put("link", link).put("scelta", scelta)
            .put("valori", JSONArray(valori.map { (e, v) -> JSONObject().put("etichetta", e).put("valore", v) })).let { it.put("impronta", it.toString()) }
    }

    private val tempo = TestCoroutineScheduler()
    private val cose = mutableMapOf<Int, Cosa>()
    private var testo = "Pagina"

    /** Cosa ha ricevuto il sito. */
    private val premuti = mutableListOf<String>()
    private val scritti = mutableMapOf<String, String>()
    private val pagine = PagineGuidateFinte { pagina, script ->
        val c = JSONObject(script.substringAfter("\",").removeSuffix(")"))
        val cosa = cose[c.optInt("rif", -1)]
        when (c.getString("op")) {
            "leggi" -> JSONObject().put("ok", true).put("url", pagina.stato.value.indirizzo).put("titolo", "T").put("testo", testo)
            "cerca" -> JSONObject().put("ok", true).put("trovato", c.getString("testo") in testo)
            "scorri" -> JSONObject().put("ok", true)
            else if cosa == null -> JSONObject().put("ok", false).put("errore", "rif")
            "guarda" -> cosa!!.detta()
            else if cosa!!.chiede && c.optString("impronta") != cosa.detta().getString("impronta") -> JSONObject().put("ok", false).put("cambiata", true).put("ora", cosa.detta())
            "premi" -> { premuti += cosa.nome; cosa.porta?.let(pagina::vai); JSONObject().put("ok", true) }
            else -> { scritti[cosa.nome] = c.getString("testo"); JSONObject().put("ok", true).put("valore", c.getString("testo")) }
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
        override fun togli() {}
    }

    private val davanti = MutableStateFlow(true)
    private val avvisi = AvvisiFinti()
    private lateinit var modello: ModelloACopione
    private lateinit var servizi: ServiziFinti
    private lateinit var lavori: Lavori
    private val filo get() = servizi.filo as FiloFinto

    private fun prepara(vararg battute: (String) -> List<Pezzo>, prima: (ServiziFinti) -> Unit = {}) {
        modello = ModelloACopione(*battute)
        val aree = object : Area {
            override val nome = "pagine"
            override fun pagineGuidate(servizi: Servizi) = pagine
        }
        val dove = StandardTestDispatcher(tempo)
        servizi = ServiziFinti(ApplicationProvider.getApplicationContext<Context>(), listOf(aree, BrowserAzioni), CoroutineScope(SupervisorJob() + dove), modello)
        servizi.permessi.stati[Permesso.AVVISI] = red.filo.app.comune.contratti.StatoPermesso.DATO
        prima(servizi)
        lavori = Lavori(servizi, Attrezzi(davanti, flowOf(Unit), avvisi, { tempo.currentTime }, dove), NellaPagina { "" })
        BrowserAzioni.usa(servizi, lavori)
    }

    /** L'utente lo scrive nella barra, e il modello della chat sceglie l'azione. */
    private fun chiede(parole: String, indirizzo: String? = null, compito: String = parole, fare: String = "comincia"): EsitoAzione {
        var esito: EsitoAzione? = null
        servizi.ambito.launchDiProva {
            val domanda = filo.aggiungi(CosaNelFilo.Domanda(parole), tempo.currentTime + 1)
            esito = servizi.aree.azioni.single { it.nome == LavoraNelSito.NOME }.esegui(JSONObject().put("fare", fare).put("compito", compito).put("indirizzo", indirizzo).put(SCRITTA, domanda.quando))
        }
        avanti()
        return esito!!
    }

    private fun CoroutineScope.launchDiProva(cosa: suspend () -> Unit) { kotlinx.coroutines.CoroutineScope(coroutineContext).let { s -> kotlinx.coroutines.launch(s) { cosa() } } }
    private fun kotlinx.coroutines.launch(s: CoroutineScope, cosa: suspend () -> Unit) = Unit

    private fun avanti(secondi: Int = 30) = tempo.advanceTimeBy(secondi * 1000L)
    private var sotto = emptyMap<Long, red.filo.app.comune.contratti.SottoIlMessaggio>()

    @After
    fun chiudi() = servizi.chiudi()
}
