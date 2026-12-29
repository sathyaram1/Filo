package red.filo.app.aree.ricerca

import android.app.Activity
import android.app.Application
import android.content.Intent
import android.os.Bundle
import android.util.Log
import android.widget.Toast
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import red.filo.app.comune.Bozza
import red.filo.app.comune.FrasiAMeta
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.archivio.RigaScelta.Companion.RIFIUTI
import red.filo.app.comune.archivio.RigaScelta.Dove
import red.filo.app.comune.archivio.RigaScelta.Gesto
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.LuogoDellaBarra
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Mossa
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.RigaInPiu
import red.filo.app.comune.contratti.Risultati
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.Trovate
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.comune.contratti.chi
import red.filo.app.comune.contratti.senzaChiavi
import red.filo.app.comune.normalizza
import red.filo.app.comune.piena

/**
 * Ciò che c'è sopra la barra per questo [contenuto]. Con la barra vuota ci sono [ultime] e [frasi], altrimenti [esito] e le
 * [trovate], che salgono in alto solo se la frase cerca proprio loro.
 */
class Righe(
    val contenuto: Bozza.Contenuto = Bozza.Contenuto(),
    val esito: Esito? = null,
    val proponiPersone: Boolean = false,
    val ultime: List<VoceDiRicerca> = emptyList(),
    val frasi: List<Bozza.Contenuto> = emptyList(),
    val trovate: Trovate = Trovate(),
    val mosse: List<Mossa> = emptyList(),
    val luogo: LuogoDellaBarra? = null,
) {
    private val risultati = esito?.risultati.orEmpty()

    /** Un'app già scelta con queste lettere, o che si chiama proprio così, resta davanti: «foto» apre ancora l'app Foto. */
    private val davanti = trovate.seNeParla && trovate.voci.isNotEmpty()
    val prima = if (davanti) risultati.filter { it.legame <= Legame.SCELTA_PRIMA } else risultati
    val dopo = if (davanti) risultati - prima.toSet() else emptyList()

    private val sicura = mosse.find { it.accesa == Mossa.Accesa.SEMPRE }

    /** Ciò che fa Invio; se non c'è nemmeno una [mossa] è «Chiedi a Filo». */
    val accesa: VoceDiRicerca? = when {
        sicura != null -> null
        davanti -> esito?.accesa?.takeIf { it in prima }?.voce ?: trovate.accesa
        else -> esito?.accesa?.voce ?: trovate.accesa?.takeIf { risultati.isEmpty() }
    }
    val mossa: Mossa? = sicura ?: mosse.find { accesa == null && it.accesa == Mossa.Accesa.SE_NIENT_ALTRO }

    private val soloQueste = trovate.voci.isEmpty() && risultati.isEmpty()
    val sotto = trovate.sotto.filter { soloQueste || !it.seNonCEAltro }
    val sopra = trovate.sopra.filter { soloQueste || !it.seNonCEAltro }
}

/**
 * La ricerca mentre si scrive: cosa mostrare, cosa fa Invio, e cosa si ricorda dopo. Tutto ciò che cambia qui dentro cambia
 * sul filo principale; cercare e scrivere in archivio no.
 */
class Cercatore(private val servizi: Servizi, private val adesso: () -> Long = System::currentTimeMillis) : Risultati {
    val telefono = AppDelTelefono(servizi.contesto)
    private val tabella = Tabella(servizi, telefono, adesso)
    private val bozza = servizi.bozza
    private val aMeta = FrasiAMeta(servizi.contesto)
    private val inOrdine = Mutex()

    private val fuoco = MutableStateFlow(false)
    override val aperti: StateFlow<Boolean> =
        combine(fuoco, bozza.contenuto) { scrive, c -> scrive || c.piena }.stateIn(servizi.ambito, SharingStarted.Eagerly, false)

    /** Le righe si rifanno col testo, o quando questo cresce: mai perché nel frattempo è arrivato un dato. */
    private val giro = MutableStateFlow(0)
    private val _righe = MutableStateFlow(Righe())
    val righe: StateFlow<Righe> = _righe.asStateFlow()

    /** Per quale testo le fonti hanno risposto da sé, e cosa: lasciata sulla barra, una di queste si riconosce da qui. */
    @Volatile
    private var dalleFonti: Pair<String, List<VoceDiRicerca>> = "" to emptyList()

    private val _chiuse = MutableStateFlow(0)
    override val chiuse: StateFlow<Int> = _chiuse.asStateFlow()

    private val trovatore get() = servizi.aree.trovatore

    /** Una cosa aperta dalla ricerca: tornando indietro si ritrovano le stesse lettere. [voce] nulla: un elenco, non una scelta. */
    private class Aperta(val testo: String, val voce: VoceDiRicerca?,val quando: Long, val mosse: Int, val postiSotto: Int?)

    private var aperta: Aperta? = null

    /** Quella da cui si è appena tornati: sceglierne un'altra vuol dire che era sbagliata. */
    private var tornata: Aperta? = null

    /** L'ultimo testo che non trovava niente, com'era prima di cancellarne le lettere; finché la ricerca non finisce. */
    private var aVuoto: String? = null
    private var abbandonata: String? = null
    private var chiede = false

    fun avvia() {
        // Una frase di prima che Android chiudesse l'app: la barra parte vuota, e la frase è al suo posto quando la si tocca.
        mettiDaParte()
        tabella.avvia()
        servizi.ambito.launch { tabella.pronto.filterNotNull().first(); rifai() }
        servizi.ambito.launch {
            combine(bozza.contenuto, giro) { c, _ -> c }.collectLatest { c ->
                val righe = righe(c)
                // Insieme, o le righe si sposterebbero sotto il dito quando arrivano le seconde.
                _righe.value = if (righe.esito == null) righe else Righe(c, righe.esito.con(chiediAlleFonti(c.testo)), righe.proponiPersone, trovate = righe.trovate, mosse = righe.mosse, luogo = righe.luogo)
            }
        }
        servizi.ambito.launch(Dispatchers.Main) { bozza.contenuto.collect(::cambiato) }
        servizi.ambito.launch { trovatore?.cambi?.drop(1)?.collect { rifai() } }
        servizi.ambito.launch(Dispatchers.Main) {
            servizi.navigazione.pila.collect { pila -> aperta?.let { if (it.postiSotto != null && pila.size <= it.postiSotto) torna() } }
        }
        (servizi.contesto.applicationContext as Application).registerActivityLifecycleCallbacks(FraUnAppELAltra())
    }

    private fun rifai() = giro.update { it + 1 }

    private fun righe(c: Bozza.Contenuto): Righe {
        val luogo = luogo
        val mosse = servizi.aree.fonti.flatMap { fonte ->
            runCatching { fonte.mosse(c) }.onFailure { Log.w("Ricerca", "Senza le mosse di ${fonte.nome}", it) }.getOrDefault(emptyList())
        }
        val pronto = tabella.pronto.value ?: return Righe(c, mosse = mosse, luogo = luogo)
        if (c.allegati.isNotEmpty()) return Righe(c, mosse = mosse, luogo = luogo)
        if (c.testo.isBlank()) return Righe(c, ultime = if (luogo == null) ultime(pronto) else emptyList(), frasi = aMeta.tutte, mosse = mosse, luogo = luogo)
        val esito = pronto.motore.cerca(c.testo)
        val trovate = trovatore?.cerca(c.testo) ?: Trovate()
        val senzaPersone = servizi.permessi.stato(Permesso.PERSONE) != StatoPermesso.DATO && pronto.abitudini.rifiuti < RIFIUTI
        return Righe(c, esito, senzaPersone && esito.nomeIgnoto && esito.accesa == null && !trovate.seNeParla, trovate = trovate, mosse = mosse, luogo = luogo)
    }

    /** Dentro quale schermata sta la barra, se non è la casa. */
    @Volatile
    private var luogo: LuogoDellaBarra? = null

    override fun sta(luogo: LuogoDellaBarra?) {
        this.luogo = luogo
        rifai()
    }

    fun menuDellaFonte(voce: VoceDiRicerca): Menu? = servizi.aree.fonti.find { it.nome == voce.fonte }?.menu(voce)

    fun delTrovatore(voce: VoceDiRicerca) = trovatore?.takeIf { it.nome == voce.fonte }

    /** Chi tiene gli argomenti ne fa una copia con un indirizzo suo: di un file resta il nome. */
    private fun eAllegata(voce: VoceDiRicerca, allegati: List<Allegato>): Boolean {
        val argomento = delTrovatore(voce)?.argomento(voce) ?: return voce.comeArgomento in allegati
        return allegati.any { it.chi == argomento.chi || (it.nomeDelFile != null && it.nomeDelFile == argomento.nomeDelFile) }
    }

    private val Allegato.nomeDelFile get() = (this as? Allegato.File)?.nome ?: (this as? Allegato.Immagine)?.nome

    /** Chi ha troppe cose per la tabella le cerca da sé: il filo. Una lettera sola le troverebbe quasi tutte. */
    private suspend fun chiediAlleFonti(testo: String): List<VoceDiRicerca> {
        val nascoste = tabella.pronto.value?.abitudini?.nascoste.orEmpty()
        val trovate = if (testo.trim().length < 2 || testo.length > TESTO_LUNGO) emptyList() else servizi.aree.fonti.flatMap { fonte ->
            try {
                fonte.cerca(testo)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w("Ricerca", "Non cercato in ${fonte.nome}", e)
                emptyList()
            }
        }.filter { it.id !in nascoste }
        dalleFonti = testo to trovate
        return trovate
    }

    private fun ultime(pronto: Pronto) = pronto.voci.filter { it.id !in pronto.abitudini.nascoste }
        .mapNotNull { v -> pronto.abitudini.ultimaVolta(v)?.let { v to it } }.sortedByDescending { it.second }.take(ULTIME).map { it.first }

    private fun cambiato(c: Bozza.Contenuto) {
        // Un risultato lasciato sulla barra è l'argomento della domanda; le lettere servivano solo a trovarlo.
        if (c.testo.isNotBlank() && c.allegati.isNotEmpty()) {
            val altrove = dalleFonti.takeIf { it.first == c.testo }?.second.orEmpty()
            val trovati = tabella.pronto.value?.motore?.cerca(c.testo)?.con(altrove)?.risultati.orEmpty().filter { it.legame != Legame.NELLA_FRASE }.map { it.voce }
            if ((trovati + trovatore?.cerca(c.testo)?.voci.orEmpty()).any { eAllegata(it, c.allegati) }) return bozza.scrivi("")
        }
        if (c.testo.isBlank()) {
            tornata = null
            chiudiAVuoto("")
        } else {
            if (aVuoto?.startsWith(c.testo) == false) chiudiAVuoto(c.testo, tieni = true)
            servizi.ambito.launch(Dispatchers.Main) {
                val trovate = righe.first { it.contenuto == c || bozza.contenuto.value != c }
                val niente = trovate.contenuto == c && bozza.contenuto.value == c && trovate.esito?.nomeIgnoto == true && trovate.esito.risultati.isEmpty() && trovate.trovate.voci.isEmpty()
                if (niente && aVuoto?.startsWith(c.testo) != true) aVuoto = c.testo
            }
        }
    }

    /**
     * Se con [testo] si sta cercando un'altra cosa, quella che non trovava niente è finita così, e si registra. Con [tieni],
     * finché è la stessa si continua ad aspettare: chi corregge le ultime lettere non ha rinunciato.
     */
    private fun chiudiAVuoto(testo: String, tieni: Boolean = false) {
        val cercata = aVuoto ?: return
        val laStessa = cercata.commonPrefixWith(testo, ignoreCase = true).length * 2 >= cercata.length
        if (!laStessa) segnaAbbandonata(cercata)
        if (!laStessa || !tieni) aVuoto = null
    }

    override fun fuoco(dentro: Boolean) {
        fuoco.value = dentro
        if (dentro) rifai()
    }

    @Composable
    override fun Righe(modifier: Modifier) = RigheDeiRisultati(this, modifier)

    override fun invio() {
        val c = bozza.contenuto.value
        if (!c.piena) return
        if (tabella.pronto.value == null) {
            servizi.ambito.launch(Dispatchers.Main) { tabella.pronto.filterNotNull().first(); invio() }
            return
        }
        // Chi scrive e preme in fretta non deve aprire la riga delle lettere di prima.
        val righe = righe.value.takeIf { it.contenuto == c } ?: righe(c)
        righe.mossa?.let { return segui(it.riga) }
        righe.accesa?.let { apri(it) } ?: chiedi()
    }

    /** [modo]: un altro modo di raggiungere una persona, scelto dal menu. */
    fun apri(voce: VoceDiRicerca, modo: Modo? = null) {
        val trovatore = delTrovatore(voce)
        if (trovatore != null) {
            if (!trovatore.apri(voce)) return
        } else if (!(modo?.let { apri(it.intento) } ?: lancia(voce))) {
            Toast.makeText(servizi.contesto, NON_SI_APRE, Toast.LENGTH_LONG).show()
            tabella.aggiornaPresto(voce.fonte, tra = 0)
            return
        }
        // Anche da qui la casa impara quali app mettere fra le quattro.
        when (val come = voce.apri) {
            is Apertura.App -> servizi.app.segnaAperta(come.pacchetto)
            is Apertura.Scorciatoia -> servizi.app.segnaAperta(come.pacchetto)
            else -> Unit
        }
        // Contati dopo: da un punto del filo a un altro la pila non cresce.
        val postiSotto = (servizi.navigazione.pila.value.size - 1).takeIf { voce.apri is Apertura.Schermata }
        val sbagliata = tornata?.voce?.takeIf { it.id != voce.id }
        val conLeLettere = tornata?.testo.takeIf { sbagliata != null }
        val testo = bozza.prendi().testo
        // Tornando dentro una schermata si vuole rivedere quella: le lettere aprirebbero i risultati sopra.
        aperta = Aperta(testo, voce, adesso(), servizi.navigazione.mosse.value, postiSotto).takeIf { testo.isNotBlank() && luogo == null }
        tornata = null
        chiudiAVuoto(testo)
        _chiuse.update { it + 1 }
        val come = if (voce.tipo == TipoDiVoce.PERSONA) (modo ?: tabella.persone[voce.chiave]?.modi?.find { Apertura.Intento(it.intento.toUri(Intent.URI_INTENT_SCHEME)) == voce.apri })?.id else null
        val motore = tabella.pronto.value?.motore
        ricorda {
            val scelte = servizi.archivio.scelte()
            if (sbagliata != null && conLeLettere != null) {
                scelte.aggiungi(RigaScelta(quando = adesso(), dove = Dove.RICERCA, scelta = Gesto.SBAGLIATA, cosa = sbagliata.id, frase = senzaChiavi(conLeLettere)))
                servizi.ricerca.dimentica(sbagliata.fonte, sbagliata.chiave, normalizza(conLeLettere), Origine.UTENTE)
            }
            scelte.aggiungi(RigaScelta(quando = adesso(), dove = Dove.RICERCA, scelta = Gesto.APERTA, cosa = voce.id, tipo = come, frase = senzaChiavi(testo).takeIf { it.isNotBlank() }))
            // Le lettere di prima valgono anche per la seconda scelta: è con quelle che si era sbagliato.
            for (frase in setOfNotNull(testo, conLeLettere)) if (motore?.siImpara(frase, voce) == true) tabella.impara(frase, voce)
            if (modo != null) tabella.aggiorna(voce.fonte) else tabella.ricarica()
        }
    }

    /** Il tocco su una riga del trovatore: può chiedere un permesso, o aprire un elenco da cui si torna alle stesse lettere. */
    fun segui(riga: RigaInPiu) {
        servizi.ambito.launch(Dispatchers.Main) {
            val postiSotto = servizi.navigazione.pila.value.size
            val mosse = servizi.navigazione.mosse.value
            chiede = true
            try {
                riga.alTocco?.invoke()
            } finally {
                chiede = false
            }
            // Anche se quella schermata era già davanti: ciò che si era scritto è servito.
            if (servizi.navigazione.mosse.value != mosse) {
                val testo = bozza.prendi().testo
                aperta = if (servizi.navigazione.pila.value.size > postiSotto && luogo == null) Aperta(testo, null, adesso(), servizi.navigazione.mosse.value, postiSotto) else null
                chiudiAVuoto(testo)
                _chiuse.update { it + 1 }
            }
            rifai()
        }
    }

    /** Apre e basta. Ha un nome suo: chiamata [apri], Invio prenderebbe questa e non ricorderebbe niente. */
    private fun lancia(voce: VoceDiRicerca): Boolean = when (val come = voce.apri) {
        is Apertura.App -> lancia(come)
        // Il collegamento alla chat può non esserci più: resta la sua app.
        is Apertura.Scorciatoia -> telefono.apri(come) || telefono.principale(come.pacchetto)?.let(::lancia) == true
        is Apertura.Intento -> apri(runCatching { Intent.parseUri(come.uri, Intent.URI_INTENT_SCHEME) }.getOrNull())
        is Apertura.Schermata -> true.also { servizi.navigazione.apri(come.nome, come.argomento) }
    }

    /** Come dall'icona: se era già aperta la si ritrova com'era. */
    private fun lancia(app: Apertura.App): Boolean = apri(
        Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setClassName(app.pacchetto, app.attivita).addFlags(Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED),
    )

    fun apri(intento: Intent?): Boolean = intento != null && runCatching { servizi.contesto.startActivity(intento.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess

    fun chiedi() {
        luogo?.let { qui ->
            chiudiAVuoto(bozza.contenuto.value.testo)
            _chiuse.update { it + 1 }
            return qui.alChiedi()
        }
        val contenuto = bozza.prendi()
        if (!contenuto.piena) return
        chiesto(contenuto)
        servizi.ambito.launch { servizi.aree.domande?.manda(contenuto) }
    }

    /** Ciò che segue ogni domanda, con Invio o con un modello scelto dal menu. */
    private fun chiesto(contenuto: Bozza.Contenuto) {
        aperta = null
        chiudiAVuoto(contenuto.testo)
        _chiuse.update { it + 1 }
        // La risposta arriva lì.
        if (servizi.aree.schermate.any { it.nome == Navigazione.FILO }) servizi.navigazione.apri(Navigazione.FILO)
        if (contenuto.testo.isNotBlank()) segna(Gesto.CHIESTA, contenuto.testo)
    }

    /** La tocca chi è tornato dopo un'interruzione: rientra nella barra com'era. */
    fun riprendi(frase: Bozza.Contenuto) {
        aMeta.togli(frase)
        frase.allegati.forEach(bozza::allega)
        bozza.scrivi(frase.testo, frase.aVoce)
    }

    fun togliFrase(frase: Bozza.Contenuto) {
        aMeta.togli(frase)
        rifai()
    }

    /** Uscendo: ciò che si stava scrivendo non si perde, e la barra torna vuota. */
    override fun mettiDaParte() {
        val contenuto = bozza.prendiTutto()
        if (!contenuto.piena) return
        // Le lettere ritrovate tornando indietro erano già servite.
        val giaServita = tornata?.testo == contenuto.testo && contenuto.allegati.isEmpty()
        tornata = null
        val cercata = aVuoto?.takeIf { it.startsWith(contenuto.testo) } ?: contenuto.testo.also(::chiudiAVuoto)
        aVuoto = null
        if (giaServita) return
        fun trovaUnNome() = tabella.pronto.value?.motore?.cerca(contenuto.testo)?.risultati.orEmpty().any { it.legame <= Legame.DENTRO }
        aMeta.lascia(contenuto, lettere = contenuto.allegati.isEmpty() && (contenuto.testo.trim().none(Char::isWhitespace) || trovaUnNome()))
        // Svuotata la barra le righe si stavano già rifacendo, forse senza questa.
        rifai()
        if (cercata.isNotBlank()) segnaAbbandonata(cercata)
    }

    fun cercaFraLePersone() {
        servizi.ambito.launch(Dispatchers.Main) {
            chiede = true
            val risposta = try {
                servizi.permessi.chiedi(Permesso.PERSONE)
            } finally {
                chiede = false
            }
            if (risposta != StatoPermesso.DATO) return@launch nonCercareFraLePersone()
            tabella.guardaIPermessi()
            tabella.aggiorna(FontePersone.NOME)
            rifai()
        }
    }

    /** Un rifiuto; al secondo Filo smette, e nel filo resta come rimetterlo. */
    fun nonCercareFraLePersone() = ricorda {
        val rifiuti = rifiuta(1)
        if (rifiuti == RIFIUTI) servizi.filo.aggiungi(CosaNelFilo.Azione(NON_PROPONGO_PIU, Disfa(NON_PROPORRE_PERSONE, "persone")))
    }

    suspend fun nonProporrePiu() {
        rifiuta(RIFIUTI)
    }

    suspend fun riproponi() {
        servizi.archivio.scelte().togliRifiuti(CERCA_PERSONE)
        ricarica()
    }

    private suspend fun rifiuta(volte: Int): Int {
        repeat(volte) { servizi.archivio.scelte().aggiungi(RigaScelta(quando = adesso(), dove = Dove.RICERCA, scelta = Gesto.RIFIUTATA, cosa = CERCA_PERSONE, tipo = CERCA_PERSONE)) }
        ricarica()
        return tabella.pronto.value?.abitudini?.rifiuti ?: 0
    }

    fun nascondi(voce: VoceDiRicerca) = ricorda {
        val ricevuta = escludi(voce)
        servizi.filo.aggiungi(CosaNelFilo.Azione(nascosto(voce), Disfa(NASCONDI, ricevuta)))
    }

    /** → la ricevuta con cui [mostra] la rimette. */
    suspend fun escludi(voce: VoceDiRicerca): String {
        servizi.archivio.scelte().aggiungi(RigaScelta(quando = adesso(), dove = Dove.RICERCA, scelta = Gesto.ESCLUSA, cosa = voce.id))
        ricarica()
        return voce.id
    }

    suspend fun mostra(id: String) {
        servizi.archivio.scelte().togli(Dove.RICERCA, Gesto.ESCLUSA, id)
        ricarica()
    }

    fun rimetti(voce: VoceDiRicerca) = ricorda { mostra(voce.id) }

    /** La voce che si chiama proprio così, come la direbbe chi chiede a Filo di nasconderla. Nulla se sono due. */
    fun cheSiChiama(nome: String): VoceDiRicerca? =
        tabella.pronto.value?.run { voci.filter { it.id !in abitudini.nascoste && normalizza(it.nome) == normalizza(nome) }.singleOrNull() }

    fun persona(voce: VoceDiRicerca): Persona? = if (voce.tipo == TipoDiVoce.PERSONA) tabella.persone[voce.chiave] else null
    fun scorciatoie(pacchetto: String) = tabella.dentro(pacchetto)
    fun apriTutteLeApp() = servizi.navigazione.apri(Navigazione.TUTTE_LE_APP).also { _chiuse.update { it + 1 } }

    /** Le sue voci mandano da sé ciò che sta nella barra. */
    val menuDiChiedi: Flow<Menu?> get() = (servizi.aree.domande?.menu ?: flowOf(null)).map { menu ->
        menu?.copy(voci = menu.voci.map { v -> v.copy(alTocco = { val com = bozza.contenuto.value; v.alTocco(); chiesto(com) }) })
    }

    /** Dopo un no a una riga la si toglie subito, anche se le lettere sono le stesse. */
    private suspend fun ricarica() {
        tabella.ricarica()
        rifai()
    }

    private fun segnaAbbandonata(testo: String) {
        if (testo == abbandonata) return
        abbandonata = testo
        segna(Gesto.ABBANDONATA, testo)
    }

    private fun segna(gesto: Gesto, frase: String) = ricorda { servizi.archivio.scelte().aggiungi(RigaScelta(quando = adesso(), dove = Dove.RICERCA, scelta = gesto, cosa = "", frase = senzaChiavi(frase))) }

    /** Uno alla volta e nell'ordine in cui è successo, o la correzione di una scelta arriverebbe prima della scelta. */
    private fun ricorda(cosa: suspend () -> Unit) {
        servizi.ambito.launch(Dispatchers.Main.immediate) {
            inOrdine.withLock {
                try {
                    withContext(Dispatchers.Default) { cosa() }
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    // Ciò che l'utente ha chiesto è già successo: non ricordarlo non deve chiudere l'app.
                    Log.w("Ricerca", "Non ricordato", e)
                }
            }
        }
    }

    private fun torna() {
        val da = aperta ?: return
        aperta = null
        if (bozza.contenuto.value.piena || adesso() - da.quando > RITORNO) return
        tornata = da
        bozza.scrivi(da.testo)
    }

    private inner class FraUnAppELAltra : Application.ActivityLifecycleCallbacks {
        private var visibili = 0

        override fun onActivityStarted(attivita: Activity) {
            visibili++
        }

        override fun onActivityResumed(attivita: Activity) {
            tabella.guardaIPermessi()
            val da = aperta ?: return
            if (da.postiSotto != null) return
            // Con il tasto casa si vuole la casa, non la ricerca di prima.
            if (servizi.navigazione.mosse.value == da.mosse) torna() else aperta = null
        }

        override fun onActivityStopped(attivita: Activity) {
            visibili = (visibili - 1).coerceAtLeast(0)
            if (visibili == 0 && !attivita.isChangingConfigurations && !chiede) mettiDaParte()
        }

        override fun onActivityPaused(attivita: Activity) {}
        override fun onActivityCreated(attivita: Activity, salvato: Bundle?) {}
        override fun onActivitySaveInstanceState(attivita: Activity, salvato: Bundle) {}
        override fun onActivityDestroyed(attivita: Activity) {}
    }

    companion object {
        const val NON_SI_APRE = "Non riesco ad aprirla, forse è stata tolta dal telefono"
        const val NON_PROPONGO_PIU = "Non propongo più di cercare fra le persone"
        fun nascosto(voce: VoceDiRicerca) = "Nascosto: ${voce.nome}"

        private const val ULTIME = 12

        /** Oltre, chi torna su Filo sta facendo un'altra cosa. */
        private const val RITORNO = 5 * 60_000L
    }
}

/** Ciò che la voce diventa lasciata sulla barra: di un evento del filo il testo intero, non la prima riga. */
val VoceDiRicerca.comeArgomento: Allegato get() = Allegato.Testo(testoIntero)

val VoceDiRicerca.testoIntero get() = if (tipo == TipoDiVoce.FILO) parole.firstOrNull()?.testo ?: nome else nome
