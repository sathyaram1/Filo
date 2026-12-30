package red.filo.app.aree.perte

import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.PowerManager
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import java.time.LocalDate
import java.time.ZoneId
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.sync.withPermit
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito as EsitoNotifica
import red.filo.app.comune.archivio.RigaRisposta
import red.filo.app.comune.archivio.RigaRisposta.Stato
import red.filo.app.comune.archivio.RigaRisposta.Tipo
import red.filo.app.comune.archivio.RigaScelta.Companion.RIFIUTI
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Decisione
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.RIMETTI
import red.filo.app.comune.tornaLaRete

/** [quiete]: quanto si aspetta che chi scrive abbia finito, e al massimo [limite] dal primo messaggio. [conferma]: quanto si aspetta l'app dopo «Manda». */
class Tempi(val quiete: Long = 20_000, val limite: Long = 120_000, val assenza: Long = 3_600_000, val battito: Long = 60_000, val conferma: Long = 10_000, val confermaTardi: Long = 600_000)

/**
 * Com'è adesso. [daParte]: quelle non ancora guardate. [nuovo]: vedi [testoDellaRiga]. [cancellate]: le risposte scritte
 * dall'utente a un messaggio che non c'è più. [ci]: i messaggi che ci sono ancora, come sono adesso, per id.
 */
data class Quadro(
    val conversazioni: List<Conversazione>, val daParte: List<RigaNotifica>, val nuovo: Boolean, val cancellate: List<RigaRisposta>, val risposte: List<RigaRisposta>, val ci: Map<Long, RigaNotifica>, val adesso: Long,
)

/**
 * Tiene pronto il conto, e le risposte. Mandare sta in [Invio], e parte solo da un tocco: qui si scrive e basta.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class Motore(private val servizi: Servizi, private val tempi: Tempi = Tempi(), private val adesso: () -> Long = System::currentTimeMillis) {
    private val memoria by lazy { servizi.contesto.getSharedPreferences("perte", Context.MODE_PRIVATE) }
    private val risposte get() = servizi.archivio.risposte()
    private val scrittore = Scrittore(servizi, adesso)
    val invio = Invio(servizi, tempi, adesso)

    private val _segni by lazy {
        MutableStateFlow(memoria.run {
            Segni(getLong("guardato", 0), getLong("guardato_prima", 0), getLong("guardato_il", 0), getLong("via_fino", 0), getLong("inizio", -1).takeIf { it >= 0 }, getLong("copia_detta", -1).takeIf { it >= 0 })
        })
    }
    val segni: StateFlow<Segni> get() = _segni
    private val _assente by lazy { MutableStateFlow(memoria.getBoolean("assente", false)) }
    val assente: StateFlow<Boolean> get() = _assente

    private fun segna(come: (Segni) -> Segni) {
        _segni.update(come)
        val s = _segni.value
        memoria.edit {
            putLong("guardato", s.guardato).putLong("guardato_prima", s.guardatoPrima).putLong("guardato_il", s.guardatoIl).putLong("via_fino", s.viaFino)
            s.inizio?.let { putLong("inizio", it) }
            s.copiaDetta?.let { putLong("copia_detta", it) }
        }
    }

    private fun segnaAssente(vero: Boolean) { _assente.value = vero; memoria.edit { putBoolean("assente", vero) } }

    /** Il tempo passa anche se non arriva niente: un minuto alla volta, e solo mentre il telefono è sveglio. */
    private val battito: Flow<Long> = flow { while (true) { emit(adesso()); delay(tempi.battito) } }

    private val righe = battito.map { LocalDate.now().minusDays(7).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli() }.distinctUntilChanged()
        .flatMapLatest { da -> combine(servizi.archivio.notifiche().fra(da, Long.MAX_VALUE), risposte.da(da), ::Pair) }

    /** Nullo finché non è contato. */
    val quadro: StateFlow<Quadro?> by lazy {
        val filtro = servizi.aree.filtro
        combine(righe, segni, filtro?.lavora ?: flowOf(false), battito) { (righe, risposte), segni, acceso, ora ->
            val ci = righe.associateBy { it.id }
            val nessuna = cancellate(ci, risposte)
            if (!acceso) return@combine Quadro(emptyList(), emptyList(), false, nessuna, risposte, ci, ora)
            val parte = daParte(righe, segni.guardato)
            parteDiOggi = daParte(righe, 0).filter { ora - it.quando < UN_GIORNO }
            Quadro(conversazioni(righe, risposte, segni, maxOf(ora, adesso()), giaZittita = ::giaZittita), parte, parte.any { filtro?.giaNota(it, segni.guardatoIl) != true }, nessuna, risposte, ci, ora)
        }.flowOn(Dispatchers.Default).stateIn(servizi.ambito, SharingStarted.Eagerly, null)
    }

    /** Quelle già guardate, per chi riapre l'elenco: le ultime ventiquattro ore. */
    @Volatile private var parteDiOggi: List<RigaNotifica> = emptyList()
    fun daParteDiOggi() = parteDiOggi

    private fun giaZittita(riga: RigaNotifica) = servizi.aree.filtro?.giaNota(riga, Long.MAX_VALUE) == true

    /** Un giorno intero, anche a filtro spento: chi aspettava allora, e cosa era andato da parte. */
    fun delGiorno(giorno: String): Flow<Quadro> = combine(servizi.archivio.notifiche().delGiorno(giorno), risposte.da(0), segni) { righe, risposte, segni ->
        Quadro(conversazioni(righe, risposte, segni, adesso(), siPassa = true, giaZittita = ::giaZittita), daParte(righe, 0), false, emptyList(), risposte, righe.associateBy { it.id }, adesso())
    }

    private suspend fun cancellate(ci: Map<Long, RigaNotifica>, risposte: List<RigaRisposta>): List<RigaRisposta> {
        return risposte.filter { it.sua && it.aperta && it.testo.isNotBlank() && it.fino !in ci &&servizi.archivio.notifiche().leggi(it.fino)?.nascosta != false }
    }

    // --- Quando si guarda ---

    /** Le chat che l'utente ha davanti: lì una risposta già pronta non si tocca. */
    private val davanti = MutableStateFlow<Set<String>>(emptySet())

    /** L'elenco si è aperto: il conto riparte da zero. */
    suspend fun guarda() {
        val ultima = servizi.archivio.notifiche().ultimoId()
        segna { it.copy(guardatoPrima = it.guardato, guardato = maxOf(it.guardato, ultima), guardatoIl = adesso()) }
        segnaAssente(false)
    }

    fun vede(basi: Set<String>) { davanti.value = basi }

    /** L'elenco si è chiuso. Un «Rispondi» rimasto vuoto non lascia niente. */
    fun chiude() {
        davanti.value = emptySet()
        metti { risposte.da(0).first().filter { it.sua && it.aperta && it.testo.isBlank() }.forEach { risposte.togli(it.id) } }
    }

    /** Spinta via la riga: i messaggi restano dove sono, e torna con qualcosa di nuovo. */
    fun mandaVia() {
        val fino = quadro.value?.conversazioni.orEmpty().maxOfOrNull { it.ultima.id } ?: 0
        segna { it.copy(viaFino = maxOf(it.viaFino, fino)) }
        segnaAssente(false)
    }

    fun copiaDetta(ultima: Long?) = segna { it.copy(copiaDetta = ultima ?: 0) }

    // --- Un'ora senza telefono ---

    private var inUso = false
    fun siSpegne() {
        if (inUso) memoria.edit { putLong(ULTIMO_USO, adesso()) }
        inUso = false
    }

    /** [sbloccato]: solo allora lo si sta usando. Già allo schermo acceso il conto è pronto. */
    fun siAccende(sbloccato: Boolean) {
        val ultimo = memoria.getLong(ULTIMO_USO, 0)
        if (!inUso && ultimo > 0 && adesso() - ultimo >= tempi.assenza) segnaAssente(true)
        if (!sbloccato) return
        inUso = true
        memoria.edit { putLong(ULTIMO_USO, adesso()) }
    }

    private fun guardaLoSchermo() {
        val chiavi = servizi.contesto.getSystemService(KeyguardManager::class.java)
        val schermo = object : BroadcastReceiver() {
            override fun onReceive(contesto: Context, intent: Intent) = when (intent.action) {
                Intent.ACTION_SCREEN_OFF -> siSpegne()
                else -> siAccende(intent.action == Intent.ACTION_USER_PRESENT || !chiavi.isKeyguardLocked)
            }
        }
        val quando = IntentFilter(Intent.ACTION_SCREEN_OFF).apply { addAction(Intent.ACTION_SCREEN_ON); addAction(Intent.ACTION_USER_PRESENT) }
        ContextCompat.registerReceiver(servizi.contesto, schermo, quando, ContextCompat.RECEIVER_NOT_EXPORTED)
        if (servizi.contesto.getSystemService(PowerManager::class.java).isInteractive) siAccende(!chiavi.isKeyguardLocked)
    }

    // --- Le risposte pronte ---

    private val fila = Channel<suspend () -> Unit>(Channel.UNLIMITED)
    private fun metti(lavoro: suspend () -> Unit) { fila.trySend(lavoro) }
    private val scrive = Mutex()
    private val insieme = Semaphore(3)

    private class Lavoro(val impronta: String, val da: Long, val lavoro: Job) { @Volatile var chiesto = false }
    private val lavori = ConcurrentHashMap<String, Lavoro>()

    /** Le domande andate male, per impronta: quante volte, e fino a quando si lasciano stare. */
    private val ferme = ConcurrentHashMap<String, Pair<Int, Long>>()

    fun avvia() {
        servizi.ambito.launch { for (lavoro in fila) runCatching { lavoro() } }
        guardaLoSchermo()
        val filtro = servizi.aree.filtro ?: return
        servizi.ambito.launch {
            risposte.chiudiInMano()
            risposte.togliVecchie(adesso() - 30 * UN_GIORNO)
            filtro.lavora.collect { acceso ->
                // Ciò che c'era prima del filtro non l'ha guardato nessuno: si comincia a contare da qui.
                if (acceso && segni.value.inizio == null) servizi.archivio.notifiche().ultimoId().let { id -> segna { it.copy(inizio = id, guardato = id, guardatoPrima = id, guardatoIl = adesso()) } }
            }
        }
        servizi.ambito.launch { quadro.filterNotNull().collect { runCatching { ripulisci(it) }; prepara(it); Giornate.scrivi(servizi, memoria, it) } }
        servizi.ambito.launch { servizi.impostazioni.flusso(PerTe.RISPOSTE).collect { if (!it) scrive.withLock { risposte.togliNonToccate() } } }
        servizi.ambito.launch { tornaLaRete(servizi.contesto).collect { ferme.clear(); quadro.value?.let(::prepara) } }
    }

    val accese get() = servizi.impostazioni.leggi(PerTe.RISPOSTE)
    fun siPuo(chat: Conversazione) = chat.righe.all { servizi.aree.filtro?.siPuoChiedere(it) == true }

    private fun serve(chat: Conversazione): Boolean {
        val gia = chat.risposte
        return accese && chat.ultima.fine == null && chat.ultima.apertaIl == null && adesso() - chat.ultima.quando < UN_GIORNO &&
            gia.none { it.impronta == chat.impronta || it.sua && it.aperta || it.stato == Stato.IN_MANO } &&
            chat.base !in spente(servizi).keys && !(chat.base in davanti.value && chat.daVedere.isNotEmpty()) && siPuo(chat) &&
            ferme[chat.impronta]?.let { adesso() >= it.second } != false
    }

    private fun prepara(quadro: Quadro) {
        for (chat in quadro.conversazioni) {
            if (!serve(chat)) continue
            val prima = lavori[chat.chiave]
            if (prima != null && prima.lavoro.isActive && (prima.impronta == chat.impronta || prima.chiesto)) continue
            prima?.lavoro?.cancel()
            val da = prima?.takeIf { it.lavoro.isActive }?.da ?: adesso()
            lateinit var questo: Lavoro
            val lavoro = servizi.ambito.launch(start = CoroutineStart.LAZY) {
                delay(minOf(chat.ultima.quando + tempi.quiete, da + tempi.limite) - adesso())
                insieme.withPermit {
                    // Fra l'arrivo e adesso può essere stato letto, escluso o spento: si rilegge un attimo prima di mandarlo fuori.
                    val ora = comEAdesso(chat) ?: return@withPermit
                    if (!serve(ora)) return@withPermit
                    questo.chiesto = true
                    when (val esito = scrittore.prepara(ora)) {
                        is Esito.Si -> tieni(ora, esito.cosa)
                        is Esito.No -> fermala(ora.impronta, esito.causa)
                    }
                }
            }
            questo = Lavoro(chat.impronta, da, lavoro)
            lavori[chat.chiave] = questo
            lavoro.start()
        }
        lavori.values.removeIf { it.lavoro.isCompleted }
    }

    /** La chat com'è in archivio, se è ancora quella e nessuno le ha risposto da un'altra parte. */
    private suspend fun comEAdesso(chat: Conversazione): Conversazione? {
        val vive = servizi.aree.registroNotifiche?.comeSono(chat.righe.map { it.id }).orEmpty()
        return chat.copy(righe = vive).takeIf { vive.isNotEmpty() && it.impronta == chat.impronta && vive.none { r -> r.rispostaIl != null } }
    }

    private fun fermala(impronta: String, causa: ErroreModello) {
        val volte = (ferme[impronta]?.first ?: 0) + 1
        ferme[impronta] = volte to when (causa) {
            ErroreModello.RETE -> Long.MAX_VALUE
            ErroreModello.ALTRO -> if (volte < 3) adesso() + 5 * 60_000 else Long.MAX_VALUE
            else -> adesso() + 3_600_000
        }
    }

    private suspend fun tieni(chat: Conversazione, preparata: Preparata) = scrive.withLock {
        val ora = comEAdesso(chat) ?: return@withLock
        val gia = risposte.di(chat.base).filter { r -> ora.righe.any { it.id == r.fino } }
        if (!accese || gia.any { it.sua && it.aperta || it.impronta == chat.impronta || it.fino >= chat.ultima.id && !it.aperta && it.stato != Stato.NIENTE && it.stato != Stato.RIFIUTATA }) return@withLock
        if (chat.base in davanti.value && gia.any { it.aperta }) return@withLock
        gia.filter { !it.sua && (it.stato == Stato.PRONTA || it.stato == Stato.NIENTE) }.forEach { risposte.togli(it.id) }
        val quando = adesso()
        val base = RigaRisposta(
            conversazione = chat.base, pacchetto = chat.ultima.pacchetto, app = chat.ultima.app, nome = chat.nome, fino = chat.ultima.id, impronta = chat.impronta, frase = preparata.frase,
            modello = servizi.impostazioni.leggi(PerTe.MODELLO), stato = Stato.NIENTE, scritta = quando, cambiata = quando,
        )
        if (preparata.testi.isEmpty()) risposte.aggiungi(base)
        for ((tipo, testo) in preparata.testi) risposte.aggiungi(base.copy(testo = testo, tipo = tipo, manca = DA_RIEMPIRE in testo, stato = Stato.PRONTA))
    }

    /** Il mittente ha cancellato, o l'utente ha tolto il messaggio: con la copia se ne va ciò che Filo ne aveva scritto. */
    private suspend fun ripulisci(quadro: Quadro) = scrive.withLock {
        risposte.togliSenzaMessaggio()
        if (quadro.risposte.none { it.frase != null }) return@withLock
        val aspettano = conversazioni(quadro.ci.values.toList(), quadro.risposte, segni.value, quadro.adesso, siPassa = true, giaZittita = ::giaZittita)
        risposte.togliFrasi(aspettano.map { it.impronta })
    }

    // --- Ciò che fa l'utente ---

    /** Ogni lettera si salva da sé, nell'ordine in cui è scritta. */
    fun scrive(id: Long, testo: String) = metti { risposte.scrivi(id, testo) }

    /** «Rispondi»: un testo vuoto, anche dove Filo non ha preparato niente. */
    suspend fun rispondi(chat: Conversazione): Long = chat.risposte.find { it.tipo == Tipo.TUA && it.aperta }?.id ?: adesso().let { ora ->
        risposte.aggiungi(RigaRisposta(
            conversazione = chat.base, pacchetto = chat.ultima.pacchetto, app = chat.ultima.app, nome = chat.nome, fino = chat.ultima.id, impronta = chat.impronta,
            tipo = Tipo.TUA, sua = true, scritta = ora, cambiata = ora,
        ))
    }

    /** Dopo due no nella stessa chat Filo lì non ne prepara più, e lo scrive nel filo. */
    suspend fun rifiuta(risposta: RigaRisposta) {
        risposte.segna(risposta.id, Stato.RIFIUTATA, adesso())
        val sue = risposte.di(risposta.conversazione).filter { it.tipo != Tipo.TUA && it.stato != Stato.NIENTE }
        val rifiutate = sue.groupBy { it.fino }.values.sortedBy { it.first().fino }.takeLastWhile { r -> r.all { it.stato == Stato.RIFIUTATA } }
        if (rifiutate.size < RIFIUTI || risposta.conversazione in spente(servizi).keys) return
        servizi.impostazioni.scrivi(PerTe.SPENTE, scritte(spente(servizi) + (risposta.conversazione to risposta.nome)))
        servizi.filo.aggiungi(CosaNelFilo.Azione("Non preparo più risposte per ${risposta.nome}", Disfa(RispostePronte.NOME, RispostePronte.DELLA_CHAT + risposta.conversazione, RIMETTI), soloQui = true))
    }

    suspend fun rimettiRisposta(risposta: RigaRisposta) {
        risposte.segna(risposta.id, Stato.PRONTA, adesso())
        if (risposta.conversazione in spente(servizi).keys) servizi.impostazioni.scrivi(PerTe.SPENTE, scritte(spente(servizi) - risposta.conversazione))
    }

    private val _riscrive = MutableStateFlow<Map<Long, ErroreModello?>>(emptyMap())

    /** Le risposte che si stanno riscrivendo, o quelle a cui è andata male, con la causa. */
    val riscrive: StateFlow<Map<Long, ErroreModello?>> = _riscrive.asStateFlow()

    fun riscrivi(chat: Conversazione, risposta: RigaRisposta, modo: Modo) {
        servizi.ambito.launch {
            if (!accese || !siPuo(chat)) return@launch
            _riscrive.update { it + (risposta.id to null) }
            // Prima ciò che l'utente ha appena scritto.
            Channel<Unit>(1).let { fatto -> metti { fatto.send(Unit) }; fatto.receive() }
            val testo = risposte.leggi(risposta.id)?.testo.orEmpty()
            val esito = scrittore.riscrivi(chat, testo, modo)
            // «Riscrivi» risponde a tutti i messaggi, anche a quelli arrivati dopo; accorciata o più formale risponde a quelli di prima.
            val (fino, impronta) = if (modo == Modo.RISCRIVI) chat.ultima.id to chat.impronta else risposta.fino to risposta.impronta
            if (esito is Esito.Si) risposte.riscrivi(risposta.id, testo, esito.cosa, testo, DA_RIEMPIRE in esito.cosa, servizi.impostazioni.leggi(PerTe.MODELLO), fino, impronta, adesso())
            _riscrive.update { m -> if (esito is Esito.No) m + (risposta.id to esito.causa) else m - risposta.id }
        }
    }

    suspend fun tornaAPrima(risposta: RigaRisposta) {
        val r = risposte.leggi(risposta.id) ?: return
        val prima = r.prima ?: return
        risposte.riscrivi(r.id, r.testo, prima, null, DA_RIEMPIRE in prima, r.modello, r.fino, r.impronta, adesso())
    }

    /** Fra quelle da parte: non aspetta più, e la prossima volta decide di nuovo Filo. → come rimetterla. */
    suspend fun mettiDaParte(chat: Conversazione): suspend () -> Unit {
        val registro = servizi.aree.registroNotifiche ?: return {}
        val prima = registro.comeSono(chat.righe.map { it.id })
        prima.forEach { registro.decisa(it.id, Decisione(EsitoNotifica.DA_PARTE, "l'hai messa tu da parte", aspetta = false, frase = it.frase)) }
        return { prima.forEach { registro.decisa(it.id, Decisione(it.esito ?: EsitoNotifica.SUONA, it.perche, it.aspetta, it.frase)) } }
    }

    companion object {
        private const val ULTIMO_USO = "ultimo_uso"

        /** Le chat dove l'utente non vuole risposte pronte: la base e il nome. */
        fun spente(servizi: Servizi): Map<String, String> = servizi.impostazioni.leggi(PerTe.SPENTE).lines().filter { '\t' in it }.associate { it.substringBefore('\t') to it.substringAfter('\t') }
        fun scritte(spente: Map<String, String>) = spente.entries.joinToString("\n") { (base, nome) -> "$base\t${nome.replace('\n', ' ')}" }
    }
}
