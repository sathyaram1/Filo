package red.filo.app.aree.casa

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.SharedPreferences
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import androidx.core.content.edit
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaUso
import red.filo.app.comune.contratti.AppInstallata
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** Una cosa successa sullo schermo, come la conserva Android. */
data class Passaggio(val pacchetto: String, val tipo: Tipo, val quando: Long) {
    enum class Tipo { DAVANTI, VIA, SCHERMO_SPENTO }
}

/** Chi conserva l'uso dei giorni passati. */
fun interface Memoria {
    fun leggi(da: Long, a: Long): List<Passaggio>
}

/**
 * L'uso delle app nella tabella, da due parti: ciò che si apre da Filo, e ciò che Android conserva se l'utente lo lascia
 * vedere. E quante volte l'app aperta era fra le quattro.
 */
class Uso(
    private val servizi: Servizi,
    private val memoria: Memoria,
    private val ricordo: SharedPreferences,
    private val adesso: () -> Long,
) {
    private val tabella get() = servizi.archivio.uso()
    private val unoAllaVolta = Mutex()
    private val cuffie = ArrayDeque<Pair<Long, Boolean>>()

    val siVede get() = servizi.permessi.stato(Permesso.USO_DELLE_APP) == StatoPermesso.DATO

    /** Nullo prima della prima notizia, dopo un riavvio di Filo. */
    fun cuffieA(quando: Long): Boolean? = synchronized(cuffie) { cuffie.lastOrNull { it.first <= quando }?.second }

    fun cuffie(collegate: Boolean) = synchronized(cuffie) {
        if (cuffie.lastOrNull()?.second == collegate) return@synchronized
        cuffie.addLast(adesso() to collegate)
        if (cuffie.size > 200) cuffie.removeFirst()
    }

    /** La casa è comparsa con queste app: la prima che si apre dopo dice se erano quelle giuste. */
    fun casaVista(quattro: List<String>, otto: List<String>) {
        if (quattro.isNotEmpty()) scriviViste(viste() + Vista(adesso(), quattro, otto))
    }

    suspend fun apertaDaFilo(app: AppInstallata) = unoAllaVolta.withLock {
        val quando = adesso()
        val vista = viste().lastOrNull()
        if (vista != null) scriviViste(viste() - vista)
        tabella.aggiungi(listOf(RigaUso(
            pacchetto = app.chiaveUso, quando = quando, prima = ultima(quando), cuffie = cuffieA(quando), daFilo = true,
            fraLeQuattro = vista?.let { app.chiaveUso in it.quattro }, fraLeOtto = vista?.let { app.chiaveUso in it.otto },
        )))
    }

    private suspend fun ultima(quando: Long) = tabella.da(quando - ANCORA_CALDA).lastOrNull()?.pacchetto

    /** Le aperture di [da] in poi che si possono usare: tolto il permesso, resta solo ciò che è passato da Filo. */
    suspend fun righe(da: Long): List<RigaUso> = tabella.da(da).let { righe -> if (siVede) righe else righe.filter { it.daFilo } }

    fun quanteGiuste() = tabella.quanteGiuste(soloDaFilo = !siVede)

    /** Porta in tabella ciò che Android ha conservato dall'ultima volta. */
    suspend fun aggiorna(app: List<AppInstallata>) = unoAllaVolta.withLock {
        val viste = viste()
        if (!siVede) return@withLock tieniViste(viste, viste.takeLast(1))
        val fine = adesso()
        val letto = ricordo.getLong(LETTO_FINO, fine - 30 * GIORNO)
        val passaggi = memoria.leggi(letto - PRIMA_DEL_SEGNO, fine)
        val conIcona = app.filter { it.profilo == null && !it.altraCasa }.map { it.pacchetto }.toSet()
        val case = app.filter { it.altraCasa }.map { it.pacchetto }.toSet() + servizi.contesto.packageName
        val daFilo = tabella.da(letto - PRIMA_DEL_SEGNO).filter { it.daFilo }
        val nuove = aperture(passaggi, conIcona, case)
            .filter { it.quando > letto && daFilo.none { f -> f.pacchetto == it.pacchetto && it.quando - f.quando in -1_000..STESSA_APERTURA } }
            .map { it.copy(cuffie = cuffieA(it.quando)) }
        tabella.aggiungi(nuove)
        segna(viste, nuove)
        tieniViste(viste, viste.takeLast(1).filter { v -> nuove.none { it.quando >= v.quando } })
        ricordo.edit { putLong(LETTO_FINO, fine) }
    }

    /** La casa può essere ricomparsa mentre si leggeva: quella vista è nuova, e resta. */
    private fun tieniViste(lette: List<Vista>, daTenere: List<Vista>) = scriviViste(daTenere + (viste() - lette.toSet()))

    private suspend fun segna(viste: List<Vista>, nuove: List<RigaUso>) = viste.forEachIndexed { i, vista ->
        val fino = viste.getOrNull(i + 1)?.quando ?: Long.MAX_VALUE
        nuove.find { it.quando >= vista.quando && it.quando < fino }?.let { tabella.segna(it.pacchetto, it.quando, it.pacchetto in vista.quattro, it.pacchetto in vista.otto) }
    }

    private data class Vista(val quando: Long, val quattro: List<String>, val otto: List<String>)

    private fun viste(): List<Vista> = runCatching {
        JSONArray(ricordo.getString(VISTE, null) ?: "[]").oggetti().map { Vista(it.getLong("quando"), it.getJSONArray("quattro").testi(), it.getJSONArray("otto").testi()) }
    }.getOrDefault(emptyList())

    private fun scriviViste(viste: List<Vista>) = ricordo.edit {
        // Con uno schermo acceso per ore si torna in casa decine di volte: oltre queste, le più vecchie non si contano.
        putString(VISTE, JSONArray(viste.takeLast(500).map { JSONObject().put("quando", it.quando).put("quattro", JSONArray(it.quattro)).put("otto", JSONArray(it.otto)) }).toString())
    }

    private companion object {
        const val LETTO_FINO = "uso_letto_fino"
        const val VISTE = "viste"

        /** Quanto prima del segno si rilegge: un'app aperta da allora non deve sembrare aperta di nuovo. */
        const val PRIMA_DEL_SEGNO = 6 * 3_600_000L
        const val STESSA_APERTURA = 10_000L
    }
}

/** Oltre mezz'ora l'app di prima non dice più niente di quella dopo. */
private const val ANCORA_CALDA = 1_800_000L

/** Le aperture dentro i [passaggi]. Le finestre di Android che stanno sopra un'app (i permessi, il volume) non ne fanno una nuova. */
fun aperture(passaggi: List<Passaggio>, conIcona: Set<String>, case: Set<String>): List<RigaUso> {
    val fatte = mutableListOf<RigaUso>()
    var davanti: String? = null
    var viaDa = 0L
    for (p in passaggi.sortedBy { it.quando }) when {
        p.tipo == Passaggio.Tipo.SCHERMO_SPENTO || p.tipo == Passaggio.Tipo.DAVANTI && p.pacchetto in case -> davanti = null
        p.pacchetto !in conIcona -> continue
        p.tipo == Passaggio.Tipo.VIA -> {
            viaDa = p.quando
            fatte.lastOrNull()?.takeIf { it.pacchetto == p.pacchetto }?.let { fatte[fatte.lastIndex] = it.copy(durata = p.quando - it.quando) }
        }
        p.pacchetto != davanti -> {
            val prima = fatte.lastOrNull()?.takeIf { p.quando - maxOf(viaDa, it.quando) < ANCORA_CALDA }?.pacchetto
            fatte += RigaUso(pacchetto = p.pacchetto, quando = p.quando, prima = prima)
            davanti = p.pacchetto
        }
    }
    return fatte
}

internal fun JSONArray.testi() = List(length()) { getString(it) }
internal fun JSONArray.oggetti() = List(length()) { getJSONObject(it) }

fun memoriaDiAndroid(contesto: Context) = Memoria { da, a ->
    val eventi = runCatching { contesto.getSystemService(UsageStatsManager::class.java).queryEvents(da, a) }.getOrNull()
    val evento = UsageEvents.Event()
    buildList {
        while (eventi != null && eventi.getNextEvent(evento)) {
            // I numeri di ACTIVITY_RESUMED, ACTIVITY_PAUSED e SCREEN_NON_INTERACTIVE, che per nome ci sono solo dall'API 29 e 28.
            val tipo = when (evento.eventType) {
                1 -> Passaggio.Tipo.DAVANTI
                2 -> Passaggio.Tipo.VIA
                16 -> Passaggio.Tipo.SCHERMO_SPENTO
                else -> continue
            }
            add(Passaggio(evento.packageName.orEmpty(), tipo, evento.timeStamp))
        }
    }
}

/** Chiama subito con ciò che è collegato adesso, poi a ogni cambio. */
fun ascoltaCuffie(contesto: Context, alCambio: (Boolean) -> Unit) {
    val audio = contesto.getSystemService(AudioManager::class.java) ?: return
    fun dillo() = alCambio(audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any { it.type in CUFFIE })
    audio.registerAudioDeviceCallback(object : AudioDeviceCallback() {
        override fun onAudioDevicesAdded(aggiunti: Array<out AudioDeviceInfo>?) = dillo()
        override fun onAudioDevicesRemoved(tolti: Array<out AudioDeviceInfo>?) = dillo()
    }, Handler(Looper.getMainLooper()))
}

/** L'ultimo è TYPE_BLE_HEADSET, che per nome c'è solo dall'API 31. */
private val CUFFIE = setOf(AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, 26)
