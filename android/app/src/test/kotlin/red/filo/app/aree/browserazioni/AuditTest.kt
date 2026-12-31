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
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.ModelloACopione
import red.filo.app.finti.ModelloACopione.Companion.usa
import red.filo.app.finti.PagineGuidateFinte
import red.filo.app.finti.ServiziFinti

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(AndroidJUnit4::class)
class AuditTest {
    private class Cosa(val nome: String, val genere: String = "naviga", var intorno: String = "", val scelta: Boolean = false, val valori: List<Pair<String, String>> = emptyList())

    private val cose = mutableMapOf<Int, Cosa>()
    private val premuti = mutableListOf<String>()
    private var alloScrivere: () -> Unit = {}
    private fun Cosa.detta(): JSONObject = JSONObject().put("ok", true).put("genere", genere).put("chiede", genere != "naviga").put("nome", nome).put("importo", "").put("scelta", scelta)
        .put("qui", "emma.it").put("intorno", intorno).put("valori", JSONArray(valori.map { (e, v) -> JSONObject().put("etichetta", e).put("valore", v) })).let { it.put("impronta", it.toString()) }
    private val pagine = PagineGuidateFinte { pagina, script ->
        val c = JSONObject(script.substringAfter("\",").removeSuffix(")"))
        val cosa = cose[c.optInt("rif", -1)]
        val si = JSONObject().put("ok", true)
        when (c.getString("op")) {
            "leggi" -> si.put("url", pagina.stato.value.indirizzo).put("titolo", "T").put("testo", "Pagina")
            "cerca", "scorri" -> si.put("trovato", false)
            "guarda" -> cosa!!.detta()
            "premi" -> si.also { premuti += cosa!!.nome }
            else -> si.put("valore", c.getString("testo")).also { alloScrivere() }
        }.toString()
    }

    private object Muti : Avvisi {
        override fun ci() = true
        override fun lavora(evento: Long, testo: String) = Unit
        override fun smetti() = Unit
        override fun serve(evento: Long, testo: String) = Unit
        override fun togli() = Unit
    }

    private val tempo = TestCoroutineScheduler()
    private lateinit var servizi: ServiziFinti
    private lateinit var lavori: Lavori
    private val filo get() = servizi.filo as FiloFinto

    private fun prepara(vararg battute: (String) -> List<Pezzo>) {
        OkHttp.initialize(ApplicationProvider.getApplicationContext<Context>())
        val area = object : Area {
            override val nome = "pagine"
            override fun pagineGuidate(servizi: Servizi) = pagine
        }
        val dove = StandardTestDispatcher(tempo)
        servizi = ServiziFinti(ApplicationProvider.getApplicationContext<Context>(), listOf(area, BrowserAzioni), CoroutineScope(SupervisorJob() + dove), ModelloACopione(*battute))
        servizi.permessi.stati[Permesso.AVVISI] = StatoPermesso.DATO
        lavori = Lavori(servizi, Attrezzi(MutableStateFlow(true), flowOf(Unit), Muti, { tempo.currentTime }, dove), NellaPagina { "" })
        BrowserAzioni.usa(servizi, lavori)
        pagine.apri("https://emma.it/")
    }

    private fun comincia() { servizi.ambito.launch { lavori.comincia(Compito.Richiesto("prenota", "prenota", null, true)) }; avanti() }
    private fun avanti(secondi: Int = 30) = tempo.advanceTimeBy(secondi * 1000L)
    private val sotto get() = runBlocking { lavori.sotto.first() }.values.singleOrNull()

    @After fun chiudi() { servizi.ambito.cancel(); tempo.advanceUntilIdle(); servizi.chiudi() }

    @Test fun `siti condivisi`() {
        OkHttp.initialize(ApplicationProvider.getApplicationContext<Context>())
        for (s in listOf("a.altervista.org", "a.wordpress.com", "a.blogspot.com", "a.wixsite.com", "a.github.io", "a.business.site", "a.netlify.app", "a.myshopify.com", "a.jimdofree.com", "a.webnode.it", "a.weebly.com", "a.comune.roma.it", "a.co.uk", "a.web.app", "a.square.site", "a.godaddysites.com", "a.canva.site", "a.aruba.it", "a.mystrikingly.com"))
            println("SITO $s -> ${sitoDi("https://$s/")}")
    }

    @Test fun `condizioni e paga con un conto alla rovescia`() {
        cose[1] = Cosa("Accetto le condizioni", "condizioni", scelta = true)
        val paga = Cosa("Paga", "acquisto", "Totale 10 €, scade tra 04:59").also { cose[2] = it }
        alloScrivere = { paga.intorno = "Totale 10 €, scade tra 04:50" }
        prepara({ usa(COMPILA, "campi" to """{"1":"sì"}""", "poi_premi" to 2) })
        comincia()
        var volte = 0
        while (premuti.isEmpty() && volte < 6 && sotto != null) { println("DOMANDA ${volte + 1}: ${sotto!!.testo}"); volte++; sotto!!.risposte.first { it.testo == "Sì" }.alTocco(); avanti() }
        println("SI DATI: $volte premuti=$premuti")
        assertEquals(1, volte)
    }

    @Test fun `cinque tendine senza tasto`() {
        for (i in 1..5) cose[i] = Cosa("Campo $i", "invio", scelta = true)
        prepara({ usa(COMPILA, "campi" to """{"1":"a","2":"b","3":"c","4":"d","5":"e"}""") })
        comincia()
        var volte = 0
        while (volte < 8 && sotto?.risposte?.any { it.testo == "Sì" } == true) { println("TENDINA ${volte + 1}: ${sotto!!.testo}"); volte++; sotto!!.risposte.first { it.testo == "Sì" }.alTocco(); avanti() }
        println("TENDINE SI: $volte; " + (filo.cose.last { it is CosaNelFilo.Azione } as CosaNelFilo.Azione).testo)
        assertEquals(0, volte)
    }

    @Test fun `prima scelta poi tasto in due passi`() {
        for (i in 1..2) cose[i] = Cosa("Campo $i", "invio", scelta = true)
        cose[3] = Cosa("Prenota", "invio", valori = listOf("Campo 1" to "a"))
        prepara({ usa(COMPILA, "campi" to """{"1":"a","2":"b"}""", "poi_premi" to 3) })
        comincia()
        println("INSIEME: ${sotto!!.testo}")
        sotto!!.risposte.first { it.testo == "No" }.alTocco()
        avanti()
        println("DOPO IL NO: " + (filo.cose.last { it is CosaNelFilo.Azione } as CosaNelFilo.Azione).testo)
        assertFalse(premuti.isNotEmpty())
    }
}
