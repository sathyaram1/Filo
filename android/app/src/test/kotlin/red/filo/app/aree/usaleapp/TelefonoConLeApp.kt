package red.filo.app.aree.usaleapp

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestCoroutineScheduler
import org.json.JSONObject
import red.filo.app.aree.mani.AppCheRisponde
import red.filo.app.aree.mani.Gesto
import red.filo.app.aree.mani.Grezzo
import red.filo.app.aree.mani.Guidate
import red.filo.app.aree.mani.InsegnaFinta
import red.filo.app.aree.mani.Motore
import red.filo.app.aree.mani.Portiere
import red.filo.app.aree.mani.Regole
import red.filo.app.aree.mani.Scelta
import red.filo.app.aree.mani.Stato
import red.filo.app.aree.mani.TelefonoFinto
import red.filo.app.aree.mani.Velo
import red.filo.app.aree.mani.schermata
import red.filo.app.comune.Area
import red.filo.app.comune.Copertura
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.AppGuidate
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.PULITA
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.SCRITTA
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.lavoro.Attrezzi
import red.filo.app.comune.lavoro.Avvisi
import red.filo.app.finti.AppFinte
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.ModelloACopione
import red.filo.app.finti.ModelloACopione.Companion.usa
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

/** Un'app inventata, che cambia davvero quando la si tocca: è qui che si guarda se un compito è riuscito. */
internal abstract class AppInventata(val nome: String) {
    val pacchetto = "finta.${nome.lowercase().filter(Char::isLetterOrDigit)}"
    abstract fun mostra(): List<Grezzo>
    open fun tocca(cosa: String) {}
    open fun scrive(dove: String, testo: String) {}
    open fun scorre() {}
    open fun indietro() {}
}

/**
 * Compiti interi: la chat, il giro, le difese e il motore sono quelli veri; finti sono il telefono, le app e il modello, che segue
 * un copione. [risponde]: cosa tocca l'utente quando la striscia chiede. [chieste]: ciò che gli è stato chiesto.
 */
@OptIn(ExperimentalCoroutinesApi::class)
internal class TelefonoConLeApp(private vararg val app: AppInventata, battute: List<(String) -> List<Pezzo>>, val risponde: (Stato) -> Any? = { true }) {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    val tempo = TestCoroutineScheduler()
    private val dove = StandardTestDispatcher(tempo)
    private val copertura = Copertura.da(contesto)
    private val regole = Regole.da(contesto, copertura)
    val scelte = app.associate { it.pacchetto to Scelta.USA }.toMutableMap()
    val modello = ModelloACopione(*battute.toTypedArray())
    val accese = MutableStateFlow(true)
    val chieste = mutableListOf<Stato>()
    val tornati = mutableListOf<Long>()
    val telefono = TelefonoFinto("casa", schermata())

    private val portiere = object : Portiere {
        override fun nome(pacchetto: String) = app.find { it.pacchetto == pacchetto }?.nome ?: pacchetto
        override fun giudizio(pacchetto: String) = regole.giudica(pacchetto, nome(pacchetto), "red.filo.app", false, scelte)
        override fun scegli(pacchetto: String, scelta: Scelta) { scelte[pacchetto] = scelta }
        override fun casa(pacchetto: String) = pacchetto == "casa"
    }
    private val ambito = CoroutineScope(SupervisorJob() + dove)
    val motore = Motore(telefono, InsegnaFinta(), portiere, regole, Velo(copertura), ambito, { tempo.currentTime })
    var pagineAperte = 0

    private val mani = object : Area {
        override val nome = "mani"
        private var guide: AppGuidate? = null
        override fun appGuidate(servizi: Servizi) = guide ?: object : AppGuidate by Guidate(servizi, MutableStateFlow(motore), portiere) {
            override val accese = this@TelefonoConLeApp.accese
            override fun apriLaPagina() { pagineAperte++ }
        }.also { guide = it }
    }
    val servizi = ServiziFinti(contesto, listOf(mani, UsaLeApp), ambito, modello, AppFinte(app.map { appFinta(it.nome) }))
    val filo get() = servizi.filo as FiloFinto
    val compiti: Compiti

    init {
        telefono.app = object : AppCheRisponde {
            private val davanti get() = app.find { it.pacchetto == telefono.davanti }
            override fun fai(elemento: Grezzo, gesto: Gesto) {
                val a = davanti ?: return
                when (gesto) {
                    is Gesto.Scrivi -> a.scrive(elemento.suggerimento.orEmpty(), gesto.testo)
                    is Gesto.Scorri -> a.scorre()
                    else -> a.tocca(elemento.testo.orEmpty())
                }
                ridisegna()
            }
            override fun indietro() { davanti?.indietro(); ridisegna() }
            override fun apri(pacchetto: String) = ridisegna()
        }
        // `Turno` tiene un ambito suo: chi ferma le prove è l'orologio, che nessuno manda più avanti.
        compiti = Compiti(servizi, Attrezzi(MutableStateFlow(true), flowOf(Unit), Avvisi.Nessuno, { tempo.currentTime }, dove), servizi.aree.appGuidate!!, { tornati += it }, { tempo.currentTime })
        UsaLeApp.usa(servizi, compiti)
        servizi.aree.avvia()
    }

    fun ridisegna() { app.find { it.pacchetto == telefono.davanti }?.let { telefono.schermata = schermata(*it.mostra().toTypedArray()) } }

    /** Va avanti finché c'è da fare, e a ogni domanda sulla striscia risponde come [risponde]. Nullo: lascia aspettare. */
    fun avanti(secondi: Int = 60) {
        repeat(secondi * 5) {
            tempo.advanceTimeBy(200)
            val s = motore.stato.value
            if ((s is Stato.Domanda || s is Stato.AltraApp || s is Stato.AppNuova) && chieste.none { it === s }) {
                chieste += s
                tempo.advanceTimeBy(Motore.SVELTO + 1)
                risponde(s)?.let { motore.rispondi(s, it) }
            }
        }
        tempo.runCurrent()
    }

    /** L'utente lo scrive nella barra, e il modello della chat sceglie l'azione. */
    fun chiede(parole: String, vararg argomenti: Pair<String, String>, fare: String = "comincia", pulita: Boolean = true, avanti: Boolean = true): EsitoAzione {
        var esito: EsitoAzione? = null
        servizi.ambito.launch {
            val domanda = filo.aggiungi(CosaNelFilo.Domanda(parole), tempo.currentTime + 1)
            val o = JSONObject(argomenti.toMap()).put("fare", fare).put(SCRITTA, domanda.quando).put(PULITA, pulita)
            if (!o.has("compito") && fare == "comincia") o.put("compito", parole)
            esito = azione.esegui(o)
        }
        if (avanti) avanti() else tempo.advanceTimeBy(100)
        return finche { esito }
    }

    /** L'archivio risponde coi suoi tempi, che l'orologio delle prove non comanda. */
    private fun finche(esito: () -> EsitoAzione?): EsitoAzione {
        esito()?.let { return it }
        repeat(200) { if (esito() == null) { Thread.sleep(10); avanti(1) } }
        avanti()
        return esito()!!
    }

    private val azione: Azione get() = servizi.aree.azioni.single { it.nome == UsaApp.NOME }

    /** Il tocco su una parola della riga di fine lavoro. */
    fun tocca(parola: String, su: CosaNelFilo.Azione = fine) {
        servizi.ambito.launch { azione.esegui(JSONObject(su.seguiti.single { it.testo == parola }.argomenti)) }
        avanti()
    }

    /** Lo stesso, per ciò che la chat ha appena risposto. */
    fun segui(seguito: Seguito): EsitoAzione {
        var esito: EsitoAzione? = null
        servizi.ambito.launch { esito = azione.esegui(JSONObject(seguito.argomenti)) }
        avanti()
        return finche { esito }
    }

    val fine get() = filo.cose.last { it is CosaNelFilo.Azione } as CosaNelFilo.Azione
    val sotto get() = runBlocking { compiti.sotto.first() }.values.singleOrNull()
    val conferme get() = chieste.filterIsInstance<Stato.Domanda>().map { it.richiesta }
    fun toccaSotto(voce: String) { sotto!!.risposte.first { it.testo == voce }.alTocco(); avanti() }
}

/** Il numero di ciò che si chiama così nell'ultima schermata letta. */
internal fun String.rif(nome: String): Int = Regex("\\[(\\d+)] [^«\\n]*«${Regex.escape(nome)}»").find(this)?.groupValues?.get(1)?.toInt() ?: error("«$nome» non è fra:\n$this")
internal fun tocca(nome: String, vararg altro: Pair<String, Any>): (String) -> List<Pezzo> = { usa(TOCCA, "rif" to it.rif(nome), *altro) }

/** [campi]: nome del campo e testo. */
internal fun compila(vararg campi: Pair<String, String>, poi: String? = null, frasi: Map<String, String> = emptyMap(), pesa: Boolean = false): (String) -> List<Pezzo> = { s ->
    val o = JSONObject(campi.associate { (n, t) -> "${s.rif(n)}" to t })
    val f = JSONObject(frasi.map { (n, t) -> "${s.rif(n)}" to t }.toMap())
    usa(COMPILA, "campi" to "$o", "frasi" to "$f", "poi_tocca" to (poi?.let(s::rif) ?: ""), "pesa" to pesa)
}
internal fun finisce(risposta: String, conferma: String = "", vararg altro: Pair<String, Any>): (String) -> List<Pezzo> = { usa(FINITO, "risposta" to risposta, "conferma" to conferma, *altro) }
internal fun fa(strumento: String, vararg altro: Pair<String, Any>): (String) -> List<Pezzo> = { usa(strumento, *altro) }
