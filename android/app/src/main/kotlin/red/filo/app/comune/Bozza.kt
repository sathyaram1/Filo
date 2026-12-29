package red.filo.app.comune

import android.content.Context
import androidx.core.content.edit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.dropWhile
import kotlinx.coroutines.flow.getAndUpdate
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import red.filo.app.comune.archivio.allegatiDaTesto
import red.filo.app.comune.archivio.allegatiInTesto
import red.filo.app.comune.archivio.lasciateDaTesto
import red.filo.app.comune.archivio.lasciateInTesto
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.StatoArgomento
import red.filo.app.comune.contratti.chi
import red.filo.app.comune.contratti.senzaChiavi
import red.filo.app.comune.contratti.soloChiavi

/**
 * Ciò che sta nella barra adesso. È una sola per tutta l'app: una cosa condivisa da un'altra app, trascinata o scelta con
 * «Chiedi a Filo» arriva qui, dovunque sia la barra che si vede.
 */
class Bozza(iniziale: Contenuto = Contenuto(), lasciate: List<Lasciata> = emptyList(), private val adesso: () -> Long = System::currentTimeMillis) {
    data class Contenuto(
        val testo: String = "",
        val allegati: List<Allegato> = emptyList(),
        /** Mandata dalla barra sopra un'altra app: chi risponde lo deve sapere. Lo mette solo [prendi]. */
        val sopraUnApp: Boolean = false,
    ) {
        val vuoto get() = testo.isBlank() && allegati.isEmpty()

        /** Ciò che ne resta, mandata o ricordata: di una barra con la sola chiave, niente. */
        fun senzaLeChiavi() = Contenuto(if (soloChiavi(testo)) "" else senzaChiavi(testo), senzaChiavi(allegati))
    }

    /** Una frase rimasta a metà quando si è usciti da Filo. */
    data class Lasciata(val quando: Long, val contenuto: Contenuto)

    private val _contenuto = MutableStateFlow(iniziale)
    val contenuto: StateFlow<Contenuto> = _contenuto.asStateFlow()

    private val _lasciate = MutableStateFlow(lasciate)

    /** Dalla più nuova. */
    val lasciate: StateFlow<List<Lasciata>> = _lasciate.asStateFlow()

    private val _stati = MutableStateFlow(emptyMap<String, StatoArgomento>())

    /** Come sta ogni argomento, per [chi]: di chi non c'è non c'è niente da dire. Non si salva: chi li prepara lo sa ridire. */
    val stati: StateFlow<Map<String, StatoArgomento>> = _stati.asStateFlow()

    private val _tolti = MutableStateFlow(emptyList<Allegato>())

    /** Quelli appena tolti: finché la domanda non parte si rimettono con un tocco. */
    val tolti: StateFlow<List<Allegato>> = _tolti.asStateFlow()

    private val _vuoleLaTastiera = MutableStateFlow(false)

    /** Chi ha appena messo qui una cosa sta per chiedere qualcosa su di lei. */
    val vuoleLaTastiera: StateFlow<Boolean> = _vuoleLaTastiera.asStateFlow()

    /** La barra che si vede adesso sta sopra un'altra app. */
    @Volatile
    var sopraUnApp = false

    fun scrivi(testo: String) { println("SCRIVI $testo " + Throwable().stackTrace.drop(1).take(45)); _contenuto.update { it.copy(testo = testo) } }

    fun allega(allegato: Allegato) {
        _tolti.update { prima -> prima.filterNot { it.chi == allegato.chi } }
        _contenuto.update { com -> if (com.allegati.any { it.chi == allegato.chi }) com else com.copy(allegati = com.allegati + allegato) }
        apriLaTastiera()
    }

    fun togli(allegato: Allegato) = togli(listOf(allegato))

    fun togli(allegati: List<Allegato>) {
        val via = allegati.map { it.chi }.toSet()
        _tolti.value = _contenuto.value.allegati.filter { it.chi in via }
        _contenuto.update { com -> com.copy(allegati = com.allegati.filterNot { it.chi in via }) }
    }

    fun rimettiITolti() {
        val rimessi = _tolti.value
        _tolti.value = emptyList()
        rimessi.forEach(::allega)
    }

    fun scordaITolti() {
        _tolti.value = emptyList()
    }

    /** Lo stesso argomento, di cui adesso si sa di più. [chi]: com'era chiamato, se la copia di Filo ha un indirizzo suo. */
    fun aggiorna(allegato: Allegato, chi: String = allegato.chi) {
        _tolti.update { prima -> prima.map { if (it.chi == chi) allegato else it } }
        _contenuto.update { com -> com.copy(allegati = com.allegati.map { if (it.chi == chi) allegato else it }) }
    }

    /** Un doppione se ne va da sé: non l'ha tolto l'utente, e non c'è niente da rimettere. */
    fun scarta(chi: String) = _contenuto.update { com -> com.copy(allegati = com.allegati.filterNot { it.chi == chi }) }

    fun segna(chi: String, stato: StatoArgomento?) = _stati.update { if (stato == null) it - chi else it + (chi to stato) }

    fun apriLaTastiera() {
        _vuoleLaTastiera.value = true
    }

    fun tastieraAperta() {
        _vuoleLaTastiera.value = false
    }

    /**
     * La svuota e dà ciò che c'era: chi manda la domanda la prende in un colpo solo, e due tocchi non la mandano due volte.
     * Un argomento che non si può usare resta: sotto c'è scritto perché, e l'utente non ha finito di leggerlo.
     */
    fun prendi(): Contenuto {
        while (true) {
            val com = _contenuto.value
            val (buoni, rotti) = com.allegati.partition { siUsa(it) }
            if (com.testo.isBlank() && buoni.isEmpty()) return Contenuto()
            if (_contenuto.compareAndSet(com, Contenuto(allegati = rotti))) {
                _tolti.value = emptyList()
                return com.copy(allegati = buoni, sopraUnApp = sopraUnApp)
            }
        }
    }

    /** Come [prendi], per chi mette da parte e non manda: anche un argomento che non si può usare lascia la barra. */
    fun prendiTutto(): Contenuto {
        _tolti.value = emptyList()
        // Chi l'aveva chiesta se n'è andato con la barra: senza, la tastiera si aprirebbe la prossima volta che si apre Filo.
        tastieraAperta()
        return _contenuto.getAndUpdate { Contenuto() }
    }

    /** Si esce da Filo: la barra torna vuota, e ciò che c'era scritto si ritrova fra le [lasciate]. */
    fun mettiDaParte() {
        val com = prendiTutto()
        if (!com.vuoto) rimetti(Lasciata(adesso(), com))
    }

    /** Torna nella barra. Ciò che nel frattempo ci si era scritto prende il suo posto fra le [lasciate]. */
    fun riprendi(lasciata: Lasciata) {
        scorda(lasciata)
        mettiDaParte()
        _contenuto.value = lasciata.contenuto
    }

    fun scorda(lasciata: Lasciata) = _lasciate.update { it - lasciata }

    /** Una frase appena scordata, dov'era. */
    fun rimetti(lasciata: Lasciata) = _lasciate.update { prima ->
        (prima.filter { it.contenuto != lasciata.contenuto } + lasciata).sortedByDescending { it.quando }.take(QUANTE)
    }

    fun siUsa(allegato: Allegato) = _stati.value[allegato.chi]?.siUsa != false

    private companion object {
        /** Più di quante se ne lascino in mesi: serve solo a non far crescere il file per sempre. */
        const val QUANTE = 300
    }
}

private fun fileDellaBozza(contesto: Context) = contesto.getSharedPreferences("bozza", Context.MODE_PRIVATE)

/** Ciò che era nella barra, e le frasi messe da parte, come stanno nel file. */
internal fun bozzaSalvata(contesto: Context): Pair<Bozza.Contenuto, List<Bozza.Lasciata>> {
    val file = fileDellaBozza(contesto)
    // Allegati che non si leggono più non devono portarsi via la frase, né fermare l'app a ogni avvio.
    val allegati = runCatching { allegatiDaTesto(file.getString("allegati", null) ?: "[]") }.getOrDefault(emptyList())
    val lasciate = runCatching { lasciateDaTesto(file.getString("lasciate", null) ?: "[]") }.getOrDefault(emptyList())
    return Bozza.Contenuto(file.getString("testo", null).orEmpty(), allegati) to lasciate
}

/**
 * La bozza com'era quando Android ha chiuso l'app, salvata a ogni lettera: una frase a metà non si perde. Si rilegge prima
 * che arrivi una richiesta nuova, che così ci si aggiunge.
 */
fun bozzaRicordata(contesto: Context, ambito: CoroutineScope): Bozza {
    val file = fileDellaBozza(contesto)
    val (nellaBarra, lasciate) = bozzaSalvata(contesto)
    val bozza = Bozza(nellaBarra, lasciate)
    val letta = bozza.contenuto.value to bozza.lasciate.value
    ambito.launch {
        // Riscrivere ciò che si è appena letto può solo passare sopra a una lettera scritta nel frattempo.
        combine(bozza.contenuto, bozza.lasciate, ::Pair).dropWhile { it == letta }.collect { (adesso, messeDaParte) ->
            file.edit {
                // Una chiave incollata qui per sbaglio non deve restare in chiaro in un file.
                val pulita = adesso.senzaLeChiavi()
                putString("testo", pulita.testo)
                putString("allegati", allegatiInTesto(pulita.allegati))
                putString("lasciate", lasciateInTesto(messeDaParte.map { it.copy(contenuto = it.contenuto.senzaLeChiavi()) }.filterNot { it.contenuto.vuoto }))
            }
        }
    }
    return bozza
}
