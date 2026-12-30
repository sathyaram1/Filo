package red.filo.app.aree.qr

import android.content.Context
import android.util.Log
import androidx.core.content.edit
import java.time.Instant
import java.time.ZoneId
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.transformLatest
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaCodice
import red.filo.app.comune.archivio.RigaCodice.Da
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.Proposta.Ordine
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.chi
import red.filo.app.comune.esegui

/**
 * I codici letti: quelli di adesso, che stanno nella riga, e quelli di prima, che stanno nel filo un giorno per riga. Da
 * dove vengono non cambia cosa se ne fa, solo quanto restano.
 */
internal class Codici(private val servizi: Servizi, val mosse: Mosse, private val adesso: () -> Long = System::currentTimeMillis) {
    private val tabella by lazy { servizi.archivio.codici() }
    private val memoria by lazy { servizi.contesto.getSharedPreferences("qr", Context.MODE_PRIVATE) }
    private val unoAllaVolta = Mutex()

    private class Codice(val testo: String, val mossa: Mossa, val riga: Long?)

    /** Ciò che si è letto in un colpo. [foto]: il [chi] dell'allegato da cui viene, che non cambia mentre se ne scopre il nome. */
    private data class Lettura(val numero: Long, val da: Da, val scade: Long, val codici: List<Codice>, val foto: String? = null)

    private val letture = MutableStateFlow<List<Lettura>>(emptyList())
    private val illeggibile = MutableStateFlow<String?>(null)
    private class Spento(val evento: Long, val frase: String, val scade: Long, val inBarra: Boolean)

    private val spento = MutableStateFlow<Spento?>(null)

    /** Cresce quando un permesso può essere cambiato: Android non lo dice da sé. */
    val giro = MutableStateFlow(0)

    /** Cosa fare dopo il sì alla fotocamera, e fino a quando chiederlo. */
    private val permesso = MutableStateFlow<Pair<Long, () -> Unit>?>(null)

    /** I codici da non riproporre, e fino a quando: restano davanti alla fotocamera anche dopo che li si è mandati via. */
    private val zitti = mutableMapOf<String, Long>()

    @OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
    val inquadrato: Flow<Boolean> = letture.map { tutte -> tutte.filter { it.da == Da.FOTOCAMERA }.maxOfOrNull { it.scade } }.distinctUntilChanged().transformLatest { scade ->
        val manca = (scade ?: 0) - adesso()
        emit(manca > 0)
        if (manca > 0) { delay(manca); emit(false) }
    }

    // --- Un codice appena letto ---

    /** [testi]: dal più vicino al centro. → vero se nella riga c'è qualcosa di nuovo. */
    suspend fun arrivano(testi: List<String>, da: Da, foto: String? = null): Boolean = unoAllaVolta.withLock {
        val ora = adesso()
        letture.update { tutte -> tutte.filter { it.scade > ora } }
        if (da == Da.FOTOCAMERA && letture.value.any { it.da == da }) return@withLock false
        zitti.values.removeAll { it <= ora }
        nuova(testi.filter { da != Da.FOTOCAMERA || it !in zitti }, da, foto)
    }

    private suspend fun nuova(testi: List<String>, da: Da, foto: String?): Boolean {
        if (testi.isEmpty()) return false
        val codici = testi.map { scritto(it, da) }
        val ora = adesso()
        val lettura = Lettura(ora, da, ora + if (da == Da.FOTOCAMERA) DUE_MINUTI else UN_ORA, codici, foto)
        // Dell'ultima schermata si vuole il codice; quelli di prima si ritrovano nel filo.
        letture.update { tutte -> tutte.filter { it.da != da } + lettura }
        return true
    }

    /**
     * Altri codici della stessa inquadratura, trovati un attimo dopo: in coda a quello che c'è già, o da soli se il primo era
     * uno mandato via. → vero se la riga prima non c'era.
     */
    suspend fun accanto(testi: List<String>): Boolean = unoAllaVolta.withLock {
        if (!servizi.impostazioni.leggi(Qr.INQUADRATI)) return@withLock false
        val altri = testi.filter { it !in zitti }
        val prima = letture.value.find { it.da == Da.FOTOCAMERA && it.scade > adesso() } ?: return@withLock nuova(altri, Da.FOTOCAMERA, null)
        val inPiu = altri.filter { t -> prima.codici.none { it.testo == t } }.map { scritto(it, Da.FOTOCAMERA) }
        if (inPiu.isNotEmpty()) letture.update { tutte -> tutte.map { if (it.numero == prima.numero && it.da == prima.da) it.copy(codici = it.codici + inPiu) else it } }
        false
    }

    fun nonSiLegge(foto: String) { illeggibile.value = foto }

    /** Scrive il codice, e lo dà pronto. Lo stesso letto due volte in un giorno resta una riga, con l'ora di adesso. */
    private suspend fun scritto(testo: String, da: Da): Codice {
        val tenuto = daTenere(testo) ?: return Codice(testo, mosse.di(testo), null)
        val ora = adesso()
        val giorno = giornoDi(ora)
        val prima = tabella.delGiorno(giorno).first().find { it.testo == tenuto }
        val riga = tabella.aggiungi(prima?.copy(quando = ora, da = da) ?: RigaCodice(quando = ora, giorno = giorno, da = da, testo = tenuto))
        nelFilo(giorno)
        return Codice(testo, mosse.di(testo), riga)
    }

    /** Il codice non è più nella riga. [zittoPer]: per quanto non si ripropone. */
    private fun via(lettura: Lettura, codice: Codice, zittoPer: Long) {
        zitti[codice.testo] = adesso() + zittoPer
        letture.update { tutte ->
            tutte.mapNotNull { l ->
                if (l.numero != lettura.numero || l.da != lettura.da) l else l.copy(codici = l.codici.filter { it.testo != codice.testo }).takeIf { it.codici.isNotEmpty() }
            }
        }
    }

    private suspend fun usa(lettura: Lettura, codice: Codice) {
        val fatto = codice.mossa.fai() ?: return mosse.avvisa(NON_SI_APRE)
        codice.riga?.let { tabella.segna(it, fatto) }
        via(lettura, codice, UN_ATTIMO)
    }

    // --- La riga ---

    val proposte: Flow<List<Proposta>> = combine(
        combine(letture, servizi.bozza.contenuto, servizi.impostazioni.flusso(Qr.SCHERMATE), giro) { tutte, bozza, _, _ -> tutte to bozza.allegati.map { it.chi } },
        illeggibile, spento, permesso, cEQualcosa,
    ) { (tutte, allegati), foto, spento, permesso, giaLetto ->
        buildList {
            tutte.mapTo(this) { proposta(it, inBarra = it.foto != null && it.foto in allegati) }
            if (foto != null && foto in allegati) add(nonLetta(foto))
            if (spento != null) add(rimetti(spento))
            if (permesso != null) richiesta(permesso.first, permesso.second)?.let(::add)
            if (giaLetto) dalleSchermate()?.let(::add)
        }
    }

    /** Vero se qualche codice letto c'è ancora. */
    val cEQualcosa: Flow<Boolean> get() = tabella.ultimi(1).map { it.isNotEmpty() }.distinctUntilChanged()

    private fun proposta(lettura: Lettura, inBarra: Boolean): Proposta {
        val primo = lettura.codici.first()
        val altri = lettura.codici.drop(1)
        val quanti = when (altri.size) { 0 -> ""; 1 -> " · e un altro"; else -> " · e altri ${altri.size}" }
        val subito = lettura.da == Da.FOTOCAMERA || inBarra
        val menu = Menu(
            primo.mossa.frase, primo.mossa.intero,
            altri.map { VoceDiMenu(it.mossa.frase) { servizi.ambito.launch { usa(lettura, it) } } } + vociDi(primo.mossa) + VoceDiMenu("Non guardare più i QR") { servizi.ambito.launch { nonGuardare(lettura.da, inBarra) } },
            primo.mossa.cosa,
        )
        return Proposta(
            chiave = "qr_${lettura.numero}_${primo.testo.hashCode()}_${altri.size}_$inBarra", tipo = "qr", testo = primo.mossa.frase + quanti, perche = primo.mossa.intero,
            ordine = if (subito) Ordine.ADESSO else Ordine.PER_TE, scade = lettura.scade, evidenza = primo.mossa.evidenza, menu = menu,
            alVia = { via(lettura, primo, DIECI_MINUTI) }, nellaBarra = inBarra,
        ) { usa(lettura, primo) }
    }

    fun vociDi(mossa: Mossa): List<VoceDiMenu> = mossa.copia?.let { copia ->
        listOf(VoceDiMenu(mossa.copiaSiChiama) { mosse.copia(copia, mossa.segreta) }, VoceDiMenu("Condividi") { mosse.condividi(mossa) })
    }.orEmpty()

    private fun nonLetta(foto: String) = Proposta(
        "qr_illeggibile_${foto.hashCode()}", "qr", "C'è un QR ma non riesco a leggerlo · Prova con una foto più vicina", "Il codice è troppo piccolo, storto o sfocato.",
        Ordine.ADESSO, alVia = { illeggibile.value = null }, menu = Menu("C'è un QR ma non riesco a leggerlo", "Il codice è troppo piccolo, storto o sfocato."), nellaBarra = true,
    ) { illeggibile.value = null }

    /**
     * Chi spegne dal menu lo vede scritto, con la strada per tornare indietro sotto lo stesso dito. Il menu è suo: quello di
     * tutti ha «Non dirmelo più», che dopo aver riacceso terrebbe zitti i codici.
     */
    private fun rimetti(s: Spento) = Proposta(
        "qr_spento_${s.evento}", "qr", "${s.frase} · Rimetti", RIACCENDI, Ordine.ADESSO, s.scade, menu = Menu(s.frase, RIACCENDI), alVia = { spento.value = null }, nellaBarra = s.inBarra,
    ) {
        servizi.filo.annulla(s.evento)
        riaccesa()
    }

    /** Da qualunque strada: «non guardo più» non è più vero, e davanti al primo codice letto lo nasconderebbe. */
    fun riaccesa() { spento.value = null }

    private suspend fun nonGuardare(da: Da, inBarra: Boolean = false) {
        val azione = servizi.aree.azioni.find { it.nome == GuardaIQr.NOME } ?: return
        val cosa = if (da == Da.FOTOCAMERA) GuardaIQr.INQUADRATI else GuardaIQr.SCHERMATE
        val fatta = servizi.esegui(azione, JSONObject().put("cosa", cosa).put("acceso", false), daFuori = false)
        spento.value = Spento(fatta.evento.id, fatta.esito.frase, adesso() + UN_AVVISO, inBarra)
    }

    fun spenta(da: Set<Da>) = letture.update { tutte -> tutte.filter { it.da !in da } }

    // --- I permessi, chiesti da una riga ---

    /** Una volta avuto, se sparisce non è un no: si dice, una volta. Ridato e tolto di nuovo, si ridice. */
    fun permessoVisto() {
        permesso.value = null
        if (!memoria.getBoolean(AVUTO, false) || memoria.contains(TOLTO_DETTO)) memoria.edit { putBoolean(AVUTO, true); remove(TOLTO_DETTO) }
    }

    fun serveIlPermesso(dopo: () -> Unit) {
        if (memoria.getBoolean(AVUTO, false)) {
            if (memoria.contains(TOLTO_DETTO)) return
            memoria.edit { putLong(TOLTO_DETTO, adesso()) }
        }
        permesso.value = (adesso() + DUE_MINUTI) to dopo
    }

    private fun richiesta(scade: Long, dopo: () -> Unit): Proposta? {
        val stato = servizi.permessi.stato(Permesso.FOTOCAMERA)
        val tolto = memoria.getBoolean(AVUTO, false)
        if (stato == StatoPermesso.DATO || stato == StatoPermesso.NEGATO && !tolto) return null
        val chiedi: suspend () -> Unit = {
            if (servizi.permessi.chiedi(Permesso.FOTOCAMERA) == StatoPermesso.DATO) dopo()
            permesso.value = null
        }
        val menu = Menu(if (tolto) "Non posso più leggere i QR" else "Leggo io i QR che inquadri", PALLINO, listOf(VoceDiMenu("Non guardare più i QR") { servizi.ambito.launch { permesso.value = null; nonGuardare(Da.FOTOCAMERA) } }))
        // Col quando nella chiave: mandata via questa volta, la prossima che lo si toglie si dice lo stesso.
        return if (tolto) Proposta("qr_tolto_${memoria.getLong(TOLTO_DETTO, 0)}", "qr_tolto", "Non posso più leggere i QR · Riattiva", PALLINO, Ordine.PER_TE, scade, menu = menu, alTocco = chiedi)
        else Proposta(
            // Col giorno nella chiave un primo no rimanda, e il secondo chiude: li conta chi disegna la riga.
            "qr_permesso_${giornoDi(adesso())}", "qr_permesso",
            CHIEDE_LA_FOTOCAMERA, PALLINO, Ordine.PER_TE, scade, menu = menu, alTocco = chiedi,
        )
    }

    /** Dopo il primo codice letto: prima nessuno saprebbe perché Filo vuole le foto. */
    private fun dalleSchermate(): Proposta? {
        if (!Qr.leggeLeSchermate(servizi) || !servizi.impostazioni.leggi(Qr.SCHERMATE) ||servizi.permessi.stato(Permesso.FOTO) != StatoPermesso.MAI_CHIESTO) return null
        return Proposta("qr_foto", "qr_foto", CHIEDE_LE_FOTO, FOTO, Ordine.PER_TE) {
            servizi.permessi.chiedi(Permesso.FOTO)
            permessoCambiato()
            Qr.guardaLeSchermate(servizi)
        }
    }

    fun permessoCambiato() = giro.update { it + 1 }

    // --- Il filo, una riga al giorno ---

    private suspend fun nelFilo(giorno: String) {
        val righe = tabella.delGiorno(giorno).first()
        val evento = tabella.giorni().first().find { it.giorno == giorno }?.evento
        if (righe.isEmpty()) {
            if (evento != null) { tabella.scriviEvento(giorno, null); servizi.filo.togli(evento) }
            return
        }
        val nomi = righe.reversed().map { mosse.di(it.testo).breve }.distinct()
        val titolo = when {
            righe.size == 1 -> "Codice letto: ${nomi.first()}"
            nomi.size <= 2 -> "${righe.size} codici letti: ${nomi.joinToString(" e ")}"
            else -> "${righe.size} codici letti, fra cui ${nomi[0]} e ${nomi[1]}"
        }
        val gruppo = CosaNelFilo.Gruppo(titolo, righe.size, emptyList(), riferimento = giorno, schermata = Qr.ELENCO, soloQui = true)
        if (evento == null || !servizi.filo.aggiorna(evento, gruppo)) tabella.scriviEvento(giorno, servizi.filo.aggiungi(gruppo).id)
    }

    suspend fun togli(riga: RigaCodice) = unoAllaVolta.withLock { tabella.togli(riga.id); nelFilo(riga.giorno) }
    suspend fun rimetti(riga: RigaCodice) = unoAllaVolta.withLock { tabella.aggiungi(riga); nelFilo(riga.giorno) }

    /** Il tocco su un codice di prima. */
    suspend fun rifai(riga: RigaCodice, mossa: Mossa) = mossa.fai()?.let { tabella.segna(riga.id, it) } ?: mosse.avvisa(NON_SI_APRE)

    /** «Togli dal filo» sulla riga di un giorno toglie i suoi codici, e «Rimetti» li riporta: chi mostra il filo di qui non sa niente. */
    suspend fun seguiIlFilo() {
        val tolti = mutableMapOf<Long, Pair<String, List<RigaCodice>>>()
        servizi.filo.flusso(ULTIMI).conflate().collect { eventi ->
            unoAllaVolta.withLock {
                for (g in tabella.giorni().first()) {
                    val evento = g.evento ?: continue
                    if (eventi.any { it.id == evento } || servizi.filo.leggi(evento) != null) continue
                    val righe = tabella.delGiorno(g.giorno).first()
                    righe.forEach { tabella.togli(it.id) }
                    tabella.scriviEvento(g.giorno, null)
                    tolti[evento] = g.giorno to righe
                }
                for (e in tolti.keys.filter { id -> eventi.any { it.id == id } }) {
                    val (giorno, righe) = tolti.remove(e) ?: continue
                    righe.forEach { tabella.aggiungi(it) }
                    // Intanto ne era nata un'altra per lo stesso giorno: ne resta una.
                    tabella.giorni().first().find { it.giorno == giorno }?.evento?.let { servizi.filo.togli(it) }
                    tabella.scriviEvento(giorno, e)
                    nelFilo(giorno)
                }
            }
        }
    }

    /** Una fotocamera accesa, anche quando la si è spenta a metà uscendo dalla casa. */
    fun conta(trovato: Boolean, millis: Long) {
        servizi.ambito.launch {
            try {
                tabella.conta(giornoDi(adesso()), if (trovato) 1 else 0, millis)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w("Filo", "Misura dei QR: ${e.javaClass.simpleName}")
            }
        }
    }

    fun oggi(): String = giornoDi(adesso())

    private fun giornoDi(quando: Long) = Instant.ofEpochMilli(quando).atZone(ZoneId.systemDefault()).toLocalDate().toString()

    companion object {
        private const val AVUTO = "permesso_avuto"
        private const val TOLTO_DETTO = "permesso_tolto_detto"
        private const val UN_ATTIMO = 30_000L
        private const val DUE_MINUTI = 2 * 60_000L
        private const val DIECI_MINUTI = 10 * 60_000L
        private const val UN_ORA = 60 * 60_000L
        private const val UN_AVVISO = 12_000L
        private const val ULTIMI = 200
        private const val RIACCENDI = "Si riaccende anche dalla pagina di Filo."
        private const val NON_SI_APRE = "Non si apre: con la pressione lunga puoi copiarlo"

        // Nella riga ci stanno intere anche coi caratteri al doppio: più lunghe perderebbero la parola da toccare.
        const val CHIEDE_LA_FOTOCAMERA = "Leggo io i QR che inquadri. Vedrai un pallino verde: la fotocamera si accende due secondi al massimo · Attiva"
        const val CHIEDE_LE_FOTO = "Leggo anche i QR nelle schermate nuove. Android mi dà accesso a tutte le foto, ma le altre non le guardo · Attiva"
        const val PALLINO ="Quando la fotocamera è accesa Android mostra un pallino verde in alto. Con Filo dura al massimo due secondi, e nessuna immagine si salva o esce dal telefono."
        const val FOTO = "Android non ha un permesso per le sole schermate. Le altre foto non le guardo, e nessuna immagine esce dal telefono."
    }
}
