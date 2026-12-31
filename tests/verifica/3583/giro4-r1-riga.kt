package red.filo.app.aree.browserazioni

// Verifica #3583, giro 4, r1. Si copia in android/app/src/test/kotlin/red/filo/app/aree/browserazioni/Giro4Test.kt e si lancia con
// `npm run android:test -- --tests '*Giro4Test*'`. Rossa finché il rilievo resta.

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
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestCoroutineScheduler
import okhttp3.OkHttp
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.ModelloACopione
import red.filo.app.finti.ModelloACopione.Companion.usa
import red.filo.app.finti.PagineGuidateFinte
import red.filo.app.finti.ServiziFinti

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(AndroidJUnit4::class)
class Giro4Test {
    private val premuti = mutableListOf<String>()
    private var testo = "Prenotazione di sabato 14"
    private val tempo = TestCoroutineScheduler()

    /** Il sito al tocco apre il suo «Sei sicuro?»: finché l'utente non risponde lo script di Filo non torna, e dopo tre secondi il browser lo dà per perso. */
    private val pagine = PagineGuidateFinte { pagina, script ->
        val c = JSONObject(script.substringAfter("\",").removeSuffix(")"))
        fun si() = JSONObject().put("ok", true)
        when (c.getString("op")) {
            "leggi" -> si().put("url", pagina.stato.value.indirizzo).put("titolo", "T").put("testo", testo).toString()
            "cerca" -> si().put("trovato", c.getString("testo") in testo).toString()
            "guarda" -> si().put("genere", "cancella").put("chiede", true).put("nome", "Disdici").put("impronta", "uno").toString()
            "premi" -> { premuti += "Disdici"; pagina.stato.update { it.copy(ferma = true) }; null }
            else -> si().toString()
        }
    }
    private lateinit var servizi: ServiziFinti

    @After
    fun chiudi() {
        servizi.ambito.cancel()
        tempo.advanceUntilIdle()
        servizi.chiudi()
    }

    @Test
    fun `r1 se il sito chiede «Sei sicuro» dopo il tocco, alla fine non dice che non è partito niente`() {
        OkHttp.initialize(ApplicationProvider.getApplicationContext<Context>())
        val modello = ModelloACopione({ usa(TOCCA, "rif" to 1) }, { usa(FINITO, "risposta" to "Disdetta", "conferma" to "Prenotazione disdetta") })
        val pagineFinte = object : Area {
            override val nome = "pagine"
            override fun pagineGuidate(servizi: Servizi) = pagine
        }
        val dove = StandardTestDispatcher(tempo)
        servizi = ServiziFinti(ApplicationProvider.getApplicationContext<Context>(), listOf(pagineFinte, BrowserAzioni), CoroutineScope(SupervisorJob() + dove), modello)
        servizi.permessi.stati[Permesso.AVVISI] = StatoPermesso.DATO
        val avvisi = object : Avvisi {
            override fun ci() = true
            override fun lavora(evento: Long, testo: String) = Unit
            override fun smetti() = Unit
            override fun serve(evento: Long, testo: String) = Unit
            override fun togli() = Unit
        }
        val lavori = Lavori(servizi, Attrezzi(MutableStateFlow(true), flowOf(Unit), avvisi, { tempo.currentTime }, dove), NellaPagina { "" })
        BrowserAzioni.usa(servizi, lavori)
        val pagina = pagine.apri("https://trattoriadaemma.it/")
        servizi.ambito.launch { lavori.comincia(Compito.Richiesto("disdici la prenotazione", "disdici la prenotazione", null, true)) }
        tempo.advanceTimeBy(30_000)
        runBlocking { lavori.sotto.first() }.values.single().risposte.first { it.testo == "Sì" }.alTocco()
        tempo.advanceTimeBy(5_000)
        // L'utente risponde sì al sito, e la disdetta parte.
        testo = "Prenotazione disdetta"
        pagina.stato.update { it.copy(ferma = false) }
        tempo.advanceTimeBy(30_000)

        assertEquals(listOf("Disdici"), premuti)
        val fine = ((servizi.filo as FiloFinto).cose.last { it is CosaNelFilo.Azione } as CosaNelFilo.Azione).testo
        println("RIGA: $fine")
        println("AL MODELLO: ${(modello.richieste[1].messaggi.last() as Messaggio.EsitoDiAzione).testo}")
        assertFalse(fine, "non ho mandato, pagato o cancellato niente" in fine)
    }
}
