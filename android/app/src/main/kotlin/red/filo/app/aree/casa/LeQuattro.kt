package red.filo.app.aree.casa

import android.content.SharedPreferences
import android.os.SystemClock
import androidx.core.content.edit
import java.time.ZoneId
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.archivio.RigaScelta.Dove.QUATTRO_APP
import red.filo.app.comune.archivio.RigaScelta.Gesto.ESCLUSA
import red.filo.app.comune.archivio.RigaScelta.Gesto.TIENILA
import red.filo.app.comune.contratti.AppInstallata
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/**
 * Le quattro app: chi c'è, e quando cambia. A schermo spento si prepara la scelta per ognuna delle ore dopo, e quando lo
 * schermo si accende c'è solo da prendere quella giusta. A schermo acceso cambia solo ciò che chiede l'utente.
 */
class LeQuattro(
    private val servizi: Servizi,
    private val uso: Uso,
    private val ricordo: SharedPreferences,
    private val schermoAcceso: () -> Boolean,
    private val adesso: () -> Long,
    private val fuso: () -> ZoneId = ZoneId::systemDefault,
    /** Quanto il telefono ha dormito da quando è acceso: cresce solo a schermo spento. */
    private val sonno: () -> Long = { SystemClock.elapsedRealtime() - SystemClock.uptimeMillis() },
) {
    private data class Quadro(val posti: List<String?>, val otto: List<String>)

    /**
     * [piano]: una scelta per ogni ora da [preparato] in poi. [classifica]: chi prende un posto che si libera a schermo acceso.
     * [note]: le app nominate qui, perché dopo un riavvio la casa compaia prima che Android le abbia elencate tutte.
     */
    private data class Stato(
        val posti: List<String?> = emptyList(),
        val otto: List<String> = emptyList(),
        val piano: List<Quadro> = emptyList(),
        val preparato: Long = 0,
        val classifica: List<String> = emptyList(),
        val note: Map<String, AppInstallata> = emptyMap(),
    )

    private val stato = MutableStateFlow(leggi())
    private val unaAllaVolta = Mutex()

    @Volatile private var spento = false
    private var vista = false

    /** Una per posto, sempre [QUANTE]; nullo è un posto vuoto. */
    val app: Flow<List<AppInstallata?>> = combine(stato, servizi.app.tutte) { stato, tutte -> mostra(stato, tutte) }.distinctUntilChanged()

    fun appAdesso() = mostra(stato.value, servizi.app.tutte.value)

    private fun mostra(stato: Stato, tutte: List<AppInstallata>?) =
        List(QUANTE) { i -> stato.posti.getOrNull(i)?.let { chiave -> if (tutte == null) stato.note[chiave] else tutte.find { it.chiave == chiave } } }

    private val scelte get() = servizi.archivio.scelte()
    val bloccate: Flow<Map<Int, String>> get() = combine(scelte.di(QUATTRO_APP), servizi.app.tutte) { righe, tutte -> righe.bloccate(tutte) }
    val escluse: Flow<Set<String>> get() = scelte.di(QUATTRO_APP).map { it.escluse() }

    /** Quella di un'app che non c'è più non conta, ma resta scritta: se l'app torna prima che il posto sia di un'altra, torna lì. */
    private fun List<RigaScelta>.bloccate(tutte: List<AppInstallata>?) = filter { it.scelta == TIENILA && (tutte == null || tutte.any { app -> app.chiave == it.cosa }) }
        .mapNotNull { r -> r.tipo?.toIntOrNull()?.takeIf { it in 0 until QUANTE }?.let { it to r.cosa } }.toMap()
    private fun List<RigaScelta>.escluse() = filter { it.scelta == ESCLUSA }.map { it.cosa }.toSet()

    /** Da chiamare all'avvio: la prima volta in assoluto riempie i posti, poi prepara soltanto la volta dopo. */
    suspend fun avvia() {
        prepara()
        if (stato.value.posti.all { it == null }) applica()
    }

    fun schermoSpento() {
        spento = true
        preparaDaSpento()
    }

    fun cuffie(collegate: Boolean) {
        uso.cuffie(collegate)
        if (spento) preparaDaSpento()
    }

    private fun preparaDaSpento() {
        servizi.ambito.launch {
            prepara()
            if (spento) applica()
        }
    }

    /** Lo schermo si è acceso, o la casa sta per comparire: prima che si veda. */
    fun siAccende() {
        if (!schermoAcceso()) return
        val perso = !spento && spegnimentoPerso()
        val appenaAperto = !vista
        vista = true
        ricordo.edit { putLong(SONNO, sonno()) }
        if (spento || perso) applica()
        spento = false
        // Il piano è dell'ultima volta che l'avviso è arrivato, e può avere giorni. Appena aperto lo rifà già [avvia].
        if (perso && !appenaAperto) servizi.ambito.launch { prepara() }
    }

    /**
     * Chi era chiuso, o non è la casa del telefono e sta in disparte (da Android 14), non riceve l'avviso che lo schermo si è
     * spento. Lo dice il sonno del telefono; in carica però può non dormire mai, e allora valgono tre ore senza vedere la casa.
     */
    private fun spegnimentoPerso(): Boolean {
        // Meno di prima: il telefono è stato riavviato.
        if (ricordo.contains(SONNO) && sonno() - ricordo.getLong(SONNO, 0) !in 0..1_000) return true
        val avvisata = vista && servizi.permessi.stato(Permesso.CASA) == StatoPermesso.DATO
        return !avvisata && adesso() - ricordo.getLong(VISTA, 0) > 3 * ORA
    }

    fun casaComparsa() {
        siAccende()
        ricordo.edit { putLong(VISTA, adesso()) }
        val com = stato.value
        fun usi(chiavi: List<String?>) = chiavi.mapNotNull { com.note[it]?.chiaveUso }
        uso.casaVista(usi(com.posti), usi(com.otto))
    }

    /** L'unico cambio a schermo acceso che non chiede nessuno: chi ha appena dato il permesso l'ha dato per avere quelle giuste. */
    suspend fun orVedeLUso() {
        prepara()
        applica()
    }

    private fun applica() {
        val ore = ((adesso() - stato.value.preparato) / ORA).toInt().coerceAtLeast(0)
        cambia { com -> com.piano.getOrNull(ore % ORE)?.let { com.copy(posti = it.posti, otto = it.otto) } ?: com }
    }

    suspend fun prepara() = unaAllaVolta.withLock {
        val tutte = servizi.app.tutte.filterNotNull().first()
        uso.aggiorna(tutte)
        val righe = scelte.di(QUATTRO_APP).first()
        val escluse = righe.escluse()
        val possibili = tutte.filter { it.chiave !in escluse }
        val bloccate = righe.bloccate(tutte)
        val ora = adesso()
        val aperture = uso.righe(ora - FINESTRA)
        val comuni = servizi.app.diTutti()
        val classifiche = List(ORE) { h ->
            // Chi si è chiuso per ultimo dice qualcosa solo se il telefono si riprende in mano presto.
            classifica(possibili, aperture, comuni, Momento(ora + h * ORA, aperture.lastOrNull()?.pacchetto.takeIf { h == 0 }, uso.cuffieA(ora), fuso()))
        }
        val com = stato.value
        val piano = classifiche.map { c -> posti(com.posti, c, bloccate).let { Quadro(it, seFosseroOtto(it, c)) } }
        val classifica = classifiche.first().take(QUANTE + SE_FOSSERO).map { it.app.chiave }
        cambia {
            val nominate = (piano.flatMap { q -> q.posti + q.otto } + it.posti + it.otto + classifica).filterNotNull().toSet()
            it.copy(piano = piano, preparato = ora, classifica = classifica, note = it.note.filterKeys(nominate::contains) + tutte.filter { a -> a.chiave in nominate }.associateBy { a -> a.chiave })
        }
    }

    // Ciò che chiede l'utente. Ogni cosa dà la frase da dirgli e come tornare indietro.

    data class Fatto(val frase: String, val ricevuta: String)

    /** In quel posto, e ci resta. Se era già fra le quattro si scambia con chi c'è, e restano ferme tutte e due. */
    suspend fun tieni(app: AppInstallata, posto: Int? = null): Fatto? {
        val adesso = appAdesso()
        val era = adesso.indexOfFirst { it?.chiave == app.chiave }.takeIf { it >= 0 }
        val dove = posto ?: era ?: postoPiuDebole() ?: return null
        val altra = adesso[dove]?.takeIf { era != null && era != dove }
        val frase = if (era == dove) "${app.nome} resta qui" else "${app.nome} ora sta qui"
        return conRicevuta(frase, listOfNotNull(dove, era), listOfNotNull(app.chiave, altra?.chiave)) {
            blocca(app.chiave, dove)
            if (altra != null) blocca(altra.chiave, era!!)
            cambia { com -> com.conPosti { it[dove] = app.chiave; if (era != null && era != dove) it[era] = altra?.chiave }.copy(note = com.note + (app.chiave to app)) }
        }
    }

    suspend fun escludi(app: AppInstallata): Fatto {
        val era = appAdesso().indexOfFirst { it?.chiave == app.chiave }.takeIf { it >= 0 }
        return conRicevuta("${app.nome} non sta più qui", listOfNotNull(era), listOf(app.chiave)) {
            scelte.togli(QUATTRO_APP, TIENILA, app.chiave)
            scelte.togli(QUATTRO_APP, ESCLUSA, app.chiave)
            scelte.aggiungi(RigaScelta(quando = adesso(), dove = QUATTRO_APP, scelta = ESCLUSA, cosa = app.chiave))
            if (era != null) { cambia { com -> com.conPosti { it[era] = null } }; riempi() }
        }
    }

    suspend fun libera(app: AppInstallata): Fatto = conRicevuta("${app.nome} non è più ferma qui", emptyList(), listOf(app.chiave)) {
        scelte.togli(QUATTRO_APP, TIENILA, app.chiave)
    }

    suspend fun riammetti(app: AppInstallata): Fatto = conRicevuta("${app.nome} può tornare in casa", emptyList(), listOf(app.chiave)) {
        scelte.togli(QUATTRO_APP, ESCLUSA, app.chiave)
    }

    /** Chi lascerebbe il posto a un'app nuova: nullo se l'utente le ha fermate tutte e quattro. */
    private suspend fun postoPiuDebole(): Int? {
        val ferme = bloccate.first()
        val classifica = stato.value.classifica
        val adesso = appAdesso()
        return (0 until QUANTE).filter { it !in ferme }.maxByOrNull { i -> adesso[i]?.let { a -> classifica.indexOf(a.chiave).takeIf { it >= 0 } } ?: Int.MAX_VALUE }
    }

    private suspend fun blocca(chiave: String, posto: Int) {
        val righe = scelte.di(QUATTRO_APP).first()
        righe.filter { it.scelta == TIENILA && it.tipo == posto.toString() }.forEach { scelte.togli(QUATTRO_APP, TIENILA, it.cosa) }
        scelte.togli(QUATTRO_APP, TIENILA, chiave)
        scelte.togli(QUATTRO_APP, ESCLUSA, chiave)
        scelte.aggiungi(RigaScelta(quando = adesso(), dove = QUATTRO_APP, scelta = TIENILA, cosa = chiave, tipo = posto.toString()))
    }

    private suspend fun riempi() {
        val tutte = servizi.app.tutte.filterNotNull().first()
        val righe = scelte.di(QUATTRO_APP).first()
        val escluse = righe.escluse()
        cambia { com ->
            val libere = com.classifica.filter { it !in escluse }.mapNotNull { c -> tutte.find { it.chiave == c } }.map { Valutata(it, 0.0) }
            val ferme = righe.bloccate(tutte).filter { (i, chiave) -> com.posti.getOrNull(i) == chiave }
            // Chi c'è resta anche se non è in classifica: qui si riempiono solo i vuoti.
            val presenti = com.posti.filterNotNull().filter { c -> libere.none { it.app.chiave == c } }.mapNotNull { com.note[it] }.map { Valutata(it, 0.0) }
            com.copy(posti = posti(com.posti, libere + presenti, ferme, soloVuoti = true))
        }
    }

    /** La ricevuta porta com'erano i [posti] e le scelte di quelle app e di quei posti: tornare indietro non tocca altro. */
    private suspend fun conRicevuta(frase: String, posti: List<Int>, chiavi: List<String>, fai: suspend () -> Unit): Fatto {
        // Chi non c'è più ha lasciato il posto vuoto: non è una cosa da rimettere.
        val adesso = appAdesso()
        val erano = JSONArray(posti.map { JSONObject().put("posto", it).put("app", adesso[it]?.chiave ?: JSONObject.NULL) })
        val righe = scelte.di(QUATTRO_APP).first().filter { it.cosa in chiavi || it.tipo?.toIntOrNull() in posti }
        val scritte = JSONArray(righe.map { JSONObject().put("scelta", it.scelta.name).put("app", it.cosa).put("posto", it.tipo ?: JSONObject.NULL) })
        fai()
        servizi.ambito.launch { prepara() }
        return Fatto(frase, JSONObject().put("app", JSONArray(chiavi)).put("posti", erano).put("scelte", scritte).toString())
    }

    /** Falso se una delle app che c'erano non c'è più. */
    suspend fun annulla(ricevuta: String): Boolean {
        val r = JSONObject(ricevuta)
        val erano = r.getJSONArray("posti").oggetti().associate { it.getInt("posto") to it.optString("app").takeIf { _ -> !it.isNull("app") } }
        val tutte = servizi.app.tutte.filterNotNull().first()
        if (erano.values.filterNotNull().any { c -> tutte.none { it.chiave == c } }) return false
        for (chiave in r.getJSONArray("app").testi()) {
            scelte.togli(QUATTRO_APP, TIENILA, chiave)
            scelte.togli(QUATTRO_APP, ESCLUSA, chiave)
        }
        val ferme = bloccate.first()
        for (riga in r.getJSONArray("scelte").oggetti()) {
            val posto = if (riga.isNull("posto")) null else riga.getString("posto")
            // Nel frattempo in quel posto l'utente può averci fermato un'altra app: vale l'ultima cosa che ha chiesto.
            if (posto == null || posto.toInt() !in ferme) scelte.aggiungi(RigaScelta(quando = adesso(), dove = QUATTRO_APP, scelta = RigaScelta.Gesto.valueOf(riga.getString("scelta")), cosa = riga.getString("app"), tipo = posto))
        }
        val daRimettere = erano.filterKeys { it !in ferme }
        cambia { com ->
            com.copy(note = com.note + tutte.filter { it.chiave in daRimettere.values }.associateBy { it.chiave }).conPosti { posti ->
                posti.indices.forEach { if (posti[it] != null && posti[it] in daRimettere.values) posti[it] = null }
                daRimettere.forEach { (i, chiave) -> posti[i] = chiave }
            }
        }
        riempi()
        servizi.ambito.launch { prepara() }
        return true
    }

    private fun Stato.conPosti(fai: (MutableList<String?>) -> Unit) = MutableList(QUANTE) { posti.getOrNull(it) }.also(fai).let { nuovi ->
        copy(posti = nuovi, otto = (nuovi.filterNotNull() + otto + classifica).distinct().take(SE_FOSSERO))
    }

    private fun cambia(come: (Stato) -> Stato) {
        stato.update(come)
        ricordo.edit { putString(STATO, stato.value.inTesto()) }
    }

    private fun Stato.inTesto() = JSONObject()
        .put("posti", posti.inJson()).put("otto", JSONArray(otto)).put("preparato", preparato).put("classifica", JSONArray(classifica))
        .put("piano", JSONArray(piano.map { JSONObject().put("posti", it.posti.inJson()).put("otto", JSONArray(it.otto)) }))
        .put("note", JSONArray(note.values.map { it.inJson() })).toString()

    /** Un ricordo che non si legge più vale come nessun ricordo: i posti si riempiono di nuovo. */
    private fun leggi(): Stato = runCatching {
        val o = JSONObject(ricordo.getString(STATO, null) ?: return Stato())
        Stato(
            o.getJSONArray("posti").testiONulli(), o.getJSONArray("otto").testi(),
            o.getJSONArray("piano").oggetti().map { Quadro(it.getJSONArray("posti").testiONulli(), it.getJSONArray("otto").testi()) },
            o.getLong("preparato"), o.getJSONArray("classifica").testi(),
            o.getJSONArray("note").oggetti().map { it.app() }.associateBy { it.chiave },
        )
    }.getOrDefault(Stato())

    private fun List<String?>.inJson() = JSONArray(map { it ?: JSONObject.NULL })
    private fun JSONArray.testiONulli() = List(length()) { if (isNull(it)) null else getString(it) }

    private fun AppInstallata.inJson() = JSONObject().put("pacchetto", pacchetto).put("attivita", attivita).put("nome", nome)
        .put("profilo", profilo ?: JSONObject.NULL).put("lavoro", lavoro).put("spenta", spenta).put("siDisinstalla", siDisinstalla)

    private fun JSONObject.app() = AppInstallata(
        getString("pacchetto"), getString("attivita"), getString("nome"), if (isNull("profilo")) null else getLong("profilo"),
        getBoolean("lavoro"), getBoolean("spenta"), getBoolean("siDisinstalla"),
    )

    private companion object {
        const val STATO = "le_quattro"
        const val VISTA = "vista_il"
        const val SONNO = "sonno_visto"
        const val ORA = 3_600_000L

        /** Oltre un giorno senza accendere lo schermo si riparte dalla stessa ora. */
        const val ORE = 24

        /** Con un peso che si dimezza ogni due settimane, ciò che è più vecchio non sposta più niente. */
        const val FINESTRA = 60 * GIORNO
    }
}
