package red.filo.app.aree.casa

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.PowerManager
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.Icone
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.AppInstallata
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.EsitoAnnulla
import red.filo.app.comune.contratti.EsitoApertura
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.PassoDiAvvio
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.RIMETTI
import red.filo.app.comune.contratti.Scorciatoia
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.VoceDiMenu

/** Ciò che la casa tiene anche quando non si vede, e cosa succede quando si tocca qualcosa. */
class StatoDellaCasa(
    val servizi: Servizi,
    private val memoria: Memoria = memoriaDiAndroid(servizi.contesto),
    private val schermoAcceso: () -> Boolean = { servizi.contesto.getSystemService(PowerManager::class.java).isInteractive },
    private val adesso: () -> Long = System::currentTimeMillis,
) {
    private val ricordo by lazy { servizi.contesto.getSharedPreferences("casa", Context.MODE_PRIVATE) }
    val uso by lazy { Uso(servizi, memoria, ricordo, adesso) }
    val quattro by lazy { LeQuattro(servizi, uso, ricordo, schermoAcceso, adesso) }
    val riga by lazy { LaRiga(servizi, ricordo, adesso) }

    fun avvia() {
        val schermo = object : BroadcastReceiver() {
            override fun onReceive(contesto: Context, intent: Intent) = if (intent.action == Intent.ACTION_SCREEN_OFF) quattro.schermoSpento() else quattro.siAccende()
        }
        val quando = IntentFilter(Intent.ACTION_SCREEN_OFF).apply { addAction(Intent.ACTION_SCREEN_ON) }
        ContextCompat.registerReceiver(servizi.contesto, schermo, quando, ContextCompat.RECEIVER_NOT_EXPORTED)
        ascoltaCuffie(servizi.contesto) { quattro.cuffie(it) }
        riga.avvia()
        servizi.ambito.launch { servizi.app.aperte.collect { uso.apertaDaFilo(it) } }
        servizi.ambito.launch { quattro.avvia() }
        servizi.ambito.launch(Dispatchers.IO) {
            Icone.prepara(servizi.contesto, quattro.appAdesso().mapNotNull { it?.icona })
            // Poi tutte le altre: la prima volta che si apre l'elenco sono già lì.
            servizi.app.tutte.filterNotNull().collect { tutte -> Icone.prepara(servizi.contesto, tutte.map { it.icona }) }
        }
    }

    private var vedevaLUso: Boolean? = null

    fun comparsa() {
        quattro.casaComparsa()
        riga.riguarda()
        usoDaChiedere.value = daChiedere()
        // Il permesso si dà anche dal primo avvio e dalla pagina di Filo: la scelta dopo deve già tenerne conto.
        val vede = uso.siVede
        if (vede && vedevaLUso == false) servizi.ambito.launch { quattro.prepara() }
        vedevaLUso = vede
    }

    fun apri(app: AppInstallata) = when (servizi.app.apri(app)) {
        EsitoApertura.APERTA -> Unit
        EsitoApertura.SI_RIACCENDE -> riga.avvisa("Riaccendo le app di lavoro")
        EsitoApertura.SI_RIACCENDE_DALLE_IMPOSTAZIONI -> dillo("Le app di lavoro sono spente: si riaccendono dalle impostazioni del telefono")
        EsitoApertura.NON_SI_APRE -> dillo("${app.nome} adesso non si apre")
    }

    /** L'elenco copre la riga: ciò che si deve leggere si legge in casa. */
    private fun dillo(testo: String) {
        servizi.navigazione.allaBase()
        riga.avvisa(testo)
    }

    /** Fa una cosa alle quattro app, la scrive nel filo e la dice nella riga, con come tornare indietro in tutti e due i posti. */
    private fun fai(app: AppInstallata, cosa: suspend LeQuattro.() -> LeQuattro.Fatto?) {
        // Il nome intero sta nel filo: qui, coi caratteri grandi, si porterebbe via la parola che rimette a posto.
        val breve = if (app.nome.length > 18) app.nome.take(17).trimEnd() + "…" else app.nome
        servizi.navigazione.allaBase()
        servizi.ambito.launch {
            val fatto = quattro.cosa() ?: return@launch riga.avvisa("Hai già fermato tutte e quattro le app")
            val evento = servizi.filo.aggiungi(CosaNelFilo.Azione(fatto.frase, Disfa(AppInCasa.NOME, fatto.ricevuta, RIMETTI)))
            riga.avvisa("$breve${fatto.frase.removePrefix(app.nome)} · $RIMETTI") {
                riga.zittisci()
                if (servizi.filo.annulla(evento.id) == EsitoAnnulla.NON_RIUSCITA) riga.avvisa("Non riesco a rimettere com'era: un'app non c'è più")
            }
        }
    }

    /** Lasciata col dito su un posto. Sul suo non è uno spostamento: ha cambiato idea. */
    fun lasciata(app: AppInstallata, posto: Int) {
        if (quattro.appAdesso()[posto]?.chiave != app.chiave) fai(app) { tieni(app, posto) } else servizi.navigazione.allaBase()
    }

    /** [posto]: dov'è fra le quattro, se c'è. [inCasa]: il menu è quello dell'icona in casa, non della riga nell'elenco. */
    fun menu(app: AppInstallata, posto: Int?, inCasa: Boolean, ferme: Map<Int, String>, escluse: Set<String>, scorciatoie: List<Scorciatoia>): Menu {
        fun MutableList<VoceDiMenu>.voce(testo: String, tocco: () -> Unit) = add(VoceDiMenu(testo, tocco))
        val voci = buildList {
            scorciatoie.forEach { s -> voce(s.nome) { if (!servizi.app.apri(s)) dillo("${s.nome} adesso non si apre") } }
            when {
                app.chiave in ferme.values -> voce("Lasciala libera") { fai(app) { libera(app) } }
                app.chiave in escluse -> voce("Può tornare fra le quattro") { fai(app) { riammetti(app) } }
                app.altraCasa -> Unit
                inCasa || posto != null || ferme.size < QUANTE -> voce(if (inCasa) "Tienila qui" else "Tienila in casa") { fai(app) { tieni(app) } }
            }
            if (posto != null) voce("Non metterla qui") { fai(app) { escludi(app) } }
            voce("Informazioni") { servizi.app.informazioni(app) }
            if (app.siDisinstalla) voce("Disinstalla") { servizi.app.disinstalla(app) }
        }
        return Menu(app.nome, if (app.lavoro) "lavoro" else null, voci, CosaTrascinabile(app.nome, Allegato.Testo(app.nome), origine = app))
    }

    /** Ciò che è scritto nella barra va a chi risponde. Senza nessuno, la frase non si perde. */
    fun manda() {
        val domande = servizi.aree.domande
        if (domande == null) {
            servizi.bozza.mettiDaParte()
            return riga.avvisa("Filo non sa ancora rispondere: la frase la ritrovi toccando la barra")
        }
        val domanda = servizi.bozza.prendi().takeUnless { it.vuoto } ?: return
        servizi.ambito.launch { domande.manda(domanda) }
        if (haSchermata(Navigazione.FILO)) servizi.navigazione.apri(Navigazione.FILO)
    }

    fun haSchermata(nome: String) = servizi.aree.schermate.any { it.nome == nome }

    private val loChiedeUnAltra by lazy { servizi.aree.vociDiPagina.any { it.passo?.quale == PassoDiAvvio.Quale.USO_DELLE_APP } }
    private fun daChiedere() = !loChiedeUnAltra && servizi.permessi.stato(Permesso.USO_DELLE_APP) == StatoPermesso.MAI_CHIESTO
    private val usoDaChiedere = MutableStateFlow(true)

    /** Il passo del primo avvio che riguarda la casa, se nessuna voce della pagina di Filo lo porta già: due volte la stessa richiesta è insistenza. */
    val passoUso = object : FonteDiProposte {
        override val proposte = usoDaChiedere.map { serve -> if (serve && daChiedere()) listOf(PASSO) else emptyList() }
    }

    private val PASSO: Proposta by lazy {
        Proposta(
            chiave = "uso_delle_app", tipo = "uso_delle_app", testo = Permesso.USO_DELLE_APP.motivo, ordine = Proposta.Ordine.PRIMO_AVVIO, passo = Proposta.Passo.USO_DELLE_APP,
            perche = "Filo sceglie le quattro app guardando quali usi. Per ora conosce solo quelle che apri da qui",
        ) {
            riga.avvisa("Così in casa trovi le app giuste per ogni ora. Senza, tutto funziona come adesso. Tocca per continuare", quanto = 60_000, di = PASSO) {
                riga.zittisci()
                if (servizi.permessi.chiedi(Permesso.USO_DELLE_APP) == StatoPermesso.DATO) {
                    riga.avvisa("Fatto: da qui in poi le quattro app seguono ciò che usi")
                    quattro.prepara()
                }
                usoDaChiedere.value = daChiedere()
            }
        }
    }
}
