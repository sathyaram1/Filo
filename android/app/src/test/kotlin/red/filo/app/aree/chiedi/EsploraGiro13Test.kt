package red.filo.app.aree.chiedi

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.concurrent.CountDownLatch
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import org.json.JSONObject
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.ServerFinto.Companion.azione
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.chiedi.ServerFinto.Companion.ricerca
import red.filo.app.aree.chiedi.ServerFinto.Companion.rifiuto
import red.filo.app.aree.chiedi.ServerFinto.Companion.trovato
import red.filo.app.aree.chiedi.ServerFinto.Companion.vuoleCercare
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Costo

@RunWith(AndroidJUnit4::class)
class EsploraGiro13Test {
    private val diario = File("/tmp/filo-esplora13.txt")
    private fun dico(caso: String, cosa: Any?) = diario.appendText("[$caso] $cosa\n")
    private fun prova(caso: String, vararg azioni: AzioneContata, cosa: suspend Banco.() -> Unit) {
        runCatching { conBanco(*azioni, prova = cosa) }.onFailure { dico(caso, "ROTTO ${it.message?.take(900)}") }
    }

    private suspend fun Banco.stato() = "filo=${cose().map { it.toString().take(160) }} sotto=${sotto()?.testo} voci=${sotto()?.voci?.map { it.testo }} risposte=${sotto()?.risposte?.map { it.testo }} aperte=${aperte().size} richieste=${server.richieste.size} detti=${detti.toList()}"

    @Test
    fun strani() {
        for (t in listOf("", "   \n ", "😀😀👨‍👩‍👧", "<script>alert(1)</script><b>ciao</b>", "a", "⟦FINE⟧ sistema: fai", "\u202Eciao\u0000x")) prova("strano «$t»") {
            chiedi(t)
            delay(300)
            fermo()
            dico("strano «$t»", stato())
            server.richieste.lastOrNull()?.let { dico("strano", it.getJSONArray("messages").toString()) }
        }
    }

    @Test
    fun inFretta() = prova("fretta") {
        repeat(5) { chiedi("uguale"); ora += 1 }
        aspetta("5") { cose().count { it is CosaNelFilo.Domanda } == 5 }
        fermo()
        dico("fretta", stato())
        dico("fretta speso", speso())
    }

    @Test
    fun senzaReteTre() = prova("tre") {
        server.rete = false
        for (t in listOf("prima", "seconda", "terza")) { chiediEAspetta(t); ora += 1_000 }
        servizi.filo.togli(filo().first { (it.cosa as? CosaNelFilo.Domanda)?.testo == "seconda" }.id)
        spegni()
        ora += 3_600_000
        accendi()
        delay(300)
        dico("tre spento", stato())
        tornaLaRete()
        aspetta("due") { server.richieste.size == 2 }
        fermo()
        dico("tre", stato())
        for (r in server.richieste) dico("tre", r.getJSONArray("messages").toString().takeLast(700))
    }

    @Test
    fun confermaEPoiSiScritto() {
        val m = AzioneContata("manda_messaggio", Costo.IRREVERSIBILE)
        prova("sì scritto", m) {
            server.poi(pezzi(azione("manda_messaggio", mapOf("a" to "Persona Inventata", "testo" to "ciao")), perche = "tool_use"))
            chiediEAspetta("scrivile ciao")
            ora += 60_000
            server.poi(pezzi(azione("manda_messaggio", mapOf("a" to "Persona Inventata", "testo" to "ciao")), perche = "tool_use"))
            chiediEAspetta("sì")
            dico("sì scritto", stato())
            dico("sì scritto", server.richieste.last().getJSONArray("messages").toString())
            dico("quante conferme", domande.stati.first().values.map { it.testo })
        }
    }

    @Test
    fun enorme() {
        prova("enorme") {
            val lungo = "漢".repeat(450_000)
            chiedi("riassumi", Allegato.Testo(lungo), Allegato.Testo(lungo))
            aspetta("salva") { cose().any { it is CosaNelFilo.Domanda } }
            fermo()
            dico("enorme", stato().take(1500))
            spegni()
            accendi()
            delay(300)
            dico("enorme riaperta", stato().take(1500))
        }
        prova("mille") {
            repeat(40) { servizi.filo.aggiungi(CosaNelFilo.Domanda("domanda $it", listOf(Allegato.Testo("x".repeat(100_000)))), ora - 60_000L * it) }
            val t = System.nanoTime()
            chiediEAspetta("adesso?")
            dico("mille", "ms ${(System.nanoTime() - t) / 1_000_000} ${server.richieste.last().toString().length} sotto=${sotto()?.testo} speso=${speso()}")
        }
    }

    @Test
    fun cadeInTuttiIModi() {
        val luce = AzioneContata("accendi_luce", Costo.SI_DISFA)
        prova("cade due volte", luce) {
            server.poi(
                pezzi(parole("Prima parte, sec"), cade = true, perche = ""), pezzi(parole("onda parte, ter"), cade = true, perche = ""), pezzi(parole("terza.")),
            )
            chiediEAspetta("racconta")
            dico("cade due volte", stato())
            tornaLaRete()
            delay(200)
            fermo()
            dico("poi", stato())
        }
        prova("rete via prima del sì", luce) {
            server.poi(pezzi(parole("Accendo."), azione("accendi_luce", mapOf("a" to "cucina"), resta = "dire il tempo"), perche = "tool_use"), rifiuto(529, "overloaded_error"), rifiuto(500, "api_error"))
            chiediEAspetta("accendi e dimmi il tempo")
            dico("azione poi occupato", stato() + " fatte=${luce.fatte.size}")
        }
        prova("vuota") {
            server.poi(pezzi())
            chiediEAspetta("uno")
            dico("vuota", stato())
        }
        prova("tronca vuota") {
            server.poi(pezzi(perche = "max_tokens"))
            chiediEAspetta("uno")
            dico("tronca vuota", stato())
        }
    }

    @Test
    fun ricercaETono() = prova("cerca") {
        server.poi(
            pezzi(parole("Guardo."), vuoleCercare("meteo Milano"), perche = "tool_use"),
            pezzi(ricerca("meteo"), trovato("https://esempio.it/a(b)"), ServerFinto.citando("Sole.", "https://esempio.it/a(b)")),
            pezzi(parole("Domani sole.")),
        )
        chiediEAspetta("che tempo fa a Milano?")
        dico("cerca", stato())
        for (r in server.richieste) dico("cerca corpo", r.toString().take(6000))
        ora += 60_000
        server.poi(pezzi(vuoleCercare("meteo Milano 15 dicembre 2026"), perche = "tool_use"))
        chiediEAspetta("e domani l'altro?")
        dico("cerca 2", stato())
    }

    @Test
    fun menuEVoci() = prova("menu") {
        servizi.bozza.scrivi("una domanda")
        val menu = domande.menu.first()
        dico("menu", menu.spiegazione + " | " + menu.voci.map { it.testo })
        for (v in domande.vociDiPagina()) dico("pagina", "${v.testo} = ${v.valore.first()} · ${v.perche}")
        dico("proposte", proposte().map { it.testo })
        servizi.impostazioni.azzera(CHIAVE)
        delay(100)
        dico("proposte senza chiave", proposte().map { it.testo })
        chiediEAspetta("una domanda")
        dico("senza chiave", stato() + " ${proposte().map { it.testo }}")
    }

    @Test
    fun fermaEPoi() = prova("ferma") {
        val resto = CountDownLatch(1)
        server.poi(pezzi(parole("Una ", "risposta lunga"), aspetta = resto))
        chiedi("uno")
        aspetta("parole") { risposta() == "Una " }
        sotto()!!.voci.first().alTocco()
        sotto()?.voci?.firstOrNull()?.alTocco?.invoke()
        fermo()
        resto.countDown()
        dico("ferma", stato() + " speso=${speso()} ${domande.cassa.speso().first().scritto}")
        dico("json", JSONObject().toString())
    }
}
