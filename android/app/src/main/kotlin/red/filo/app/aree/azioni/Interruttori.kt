package red.filo.app.aree.azioni

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.camera2.CameraAccessException
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import kotlin.math.roundToInt
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onStart
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Anteprima
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.Parametro.Tipo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** Un'azione che cambia uno stato del telefono, che anche l'utente può cambiare da fuori. */
internal interface Interruttore {
    /** Vero se il telefono è ancora come l'azione l'ha lasciato: se no «Annulla» disferebbe una scelta dell'utente. */
    suspend fun siDisfaAncora(ricevuta: String): Boolean

    /** Un colpo a ogni cambiamento. */
    val cambiamenti: Flow<*>
}

/** Toglie «Annulla» dalle righe che non lo mantengono più: torcia spenta dalla tendina, volume cambiato coi tasti. */
@OptIn(ExperimentalCoroutinesApi::class)
internal suspend fun Servizi.tieniVeriGliAnnulla(righe: Int = 200) {
    val interruttori = aree.azioni.filter { it is Interruttore }.associateBy { it.nome }
    fun Evento.disfa() = (cosa as? CosaNelFilo.Azione)?.takeUnless { it.annullata }?.disfa?.takeIf { it.azione in interruttori }
    val daGuardare = filo.flusso(righe).map { tutte -> tutte.filter { it.disfa() != null }.map { it.id } }.distinctUntilChanged()
    val cambiamenti = combine(interruttori.values.map { a -> (a as Interruttore).cambiamenti.map { }.onStart { emit(Unit) } }) { Any() }
    combine(daGuardare, cambiamenti) { ids, _ -> ids }.collectLatest { ids ->
        delay(400) // L'azione cambia il telefono prima di scrivere la riga: si guarda quando si è fermato tutto.
        for (id in ids) {
            val disfa = filo.leggi(id)?.disfa() ?: continue
            if ((interruttori[disfa.azione] as Interruttore).siDisfaAncora(disfa.ricevuta)) continue
            val adesso = filo.leggi(id)?.takeIf { it.disfa() == disfa } ?: continue
            filo.aggiorna(id, (adesso.cosa as CosaNelFilo.Azione).copy(disfa = null))
        }
    }
}

/** I messaggi di Android che dicono che qualcosa è cambiato. Sono solo suoi: nessun'altra app li può mandare a Filo. */
internal fun Context.ascolta(azione: String): Flow<Unit> = callbackFlow {
    val chi = object : BroadcastReceiver() {
        override fun onReceive(contesto: Context, intento: Intent) { trySend(Unit) }
    }
    ContextCompat.registerReceiver(this@ascolta, chi, IntentFilter(azione), ContextCompat.RECEIVER_NOT_EXPORTED)
    awaitClose { unregisterReceiver(chi) }
}

internal class Torcia(telefono: Telefono) : AzioneDelTelefono(telefono), Interruttore {
    override val nome = "torcia"
    override val descrizione = "Accende o spegne la torcia."
    override val parametri = listOf(Parametro("accesa", "Vero per accenderla", Tipo.SI_NO))
    override val costo = Costo.SI_DISFA

    private val camere get() = contesto.getSystemService(CameraManager::class.java)

    private fun conLuce(): String? = camere.cameraIdList.filter { camere.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true }
        .let { luci -> luci.find { camere.getCameraCharacteristics(it).get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_BACK } ?: luci.firstOrNull() }

    override val cambiamenti: Flow<Boolean> = callbackFlow {
        val luce = runCatching { conLuce() }.getOrNull()
        val chi = object : CameraManager.TorchCallback() {
            override fun onTorchModeChanged(id: String, accesa: Boolean) {
                if (id == luce) { stato = accesa; trySend(accesa) }
            }

            // La fotocamera l'ha presa un'altra app, e la torcia si è spenta.
            override fun onTorchModeUnavailable(id: String) {
                if (id == luce) { stato = false; trySend(false) }
            }
        }
        if (luce != null) camere.registerTorchCallback(chi, Handler(Looper.getMainLooper()))
        awaitClose { camere.unregisterTorchCallback(chi) }
    }

    /** Nullo finché Android non l'ha detto. */
    @Volatile
    private var stato: Boolean? = null

    override suspend fun anteprima(argomenti: JSONObject) = argomenti.siNo("accesa")?.let { Anteprima(if (it) "Accendere la torcia" else "Spegnere la torcia", if (it) "Accendi" else "Spegni", argomenti) }

    override suspend fun fai(argomenti: JSONObject): EsitoAzione {
        val accesa = argomenti.siNo("accesa") ?: return EsitoAzione.NonRiuscita("La torcia va accesa o spenta?")
        val eraAccesa = stato
        try {
            camere.setTorchMode(conLuce() ?: return EsitoAzione.NonRiuscita("Questo telefono non ha una torcia"), accesa)
        } catch (_: CameraAccessException) {
            return EsitoAzione.NonRiuscita("Un'altra app sta usando la fotocamera: chiudila e riprova", listOf(argomenti.seguito("Riprova")))
        }
        stato = accesa
        if (accesa) return EsitoAzione.Fatta("Torcia accesa", ricevuta = "false", annulla = "Spegni")
        return if (eraAccesa == true) EsitoAzione.Fatta("Torcia spenta", ricevuta = "true") else EsitoAzione.Fatta("Torcia spenta")
    }

    override suspend fun siDisfaAncora(ricevuta: String) = stato == null || stato != ricevuta.toBoolean()

    override suspend fun annulla(ricevuta: String): Boolean = try {
        conLuce()?.let { camere.setTorchMode(it, ricevuta.toBoolean()); stato = ricevuta.toBoolean() } != null
    } catch (_: CameraAccessException) {
        false
    }
}

internal class Volume(telefono: Telefono) : AzioneDelTelefono(telefono), Interruttore {
    private enum class Cosa(val flusso: Int, val detto: String) {
        CONTENUTI(AudioManager.STREAM_MUSIC, "Volume"),
        SUONERIA(AudioManager.STREAM_RING, "Volume della suoneria"),
        SVEGLIA(AudioManager.STREAM_ALARM, "Volume della sveglia"),
        NOTIFICHE(AudioManager.STREAM_NOTIFICATION, "Volume delle notifiche"),
    }

    override val nome = "volume"
    override val descrizione = "Cambia un volume del telefono: dà un livello, o alza e abbassa di un po'."
    override val parametri = listOf(
        Parametro("livello", "Da 0 a 100. Vuoto se l'utente dice solo di alzare o abbassare", Tipo.INTERO, obbligatorio = false),
        Parametro("verso", "Senza un livello", obbligatorio = false, scelte = listOf("alza", "abbassa")),
        Parametro("cosa", "Quale volume. Contenuti sono musica e video, ed è quello di partenza", obbligatorio = false, scelte = Cosa.entries.map { it.name.lowercase() }),
    )
    override val costo = Costo.SI_DISFA

    private val audio get() = contesto.getSystemService(AudioManager::class.java)
    private fun minimo(cosa: Cosa) = if (android.os.Build.VERSION.SDK_INT >= 28) audio.getStreamMinVolume(cosa.flusso) else 0
    private fun percento(cosa: Cosa, passo: Int) = (passo * 100f / audio.getStreamMaxVolume(cosa.flusso)).roundToInt()
    private fun quale(a: JSONObject) = a.testo("cosa").let { detta -> if (detta == null) Cosa.CONTENUTI else Cosa.entries.find { it.name.lowercase() == detta } }

    override val cambiamenti get() = contesto.ascolta("android.media.VOLUME_CHANGED_ACTION")

    override suspend fun anteprima(argomenti: JSONObject): Anteprima? {
        val cosa = quale(argomenti)?.detto?.replaceFirstChar(Char::lowercase) ?: return null
        val livello = argomenti.numero("livello")
        val frase = if (livello != null) "Mettere il $cosa al ${livello.roundToInt()}%" else "${if (argomenti.testo("verso") == "alza") "Alzare" else "Abbassare"} il $cosa"
        return Anteprima(frase, "Cambia", argomenti)
    }

    override suspend fun fai(argomenti: JSONObject): EsitoAzione {
        val cosa = quale(argomenti) ?: return EsitoAzione.NonRiuscita("Quale volume: contenuti, suoneria, sveglia o notifiche?")
        val livello = argomenti.numero("livello")
        val verso = argomenti.testo("verso")
        if (livello == null && verso !in listOf("alza", "abbassa")) return EsitoAzione.NonRiuscita("A quanto? Scrivi per esempio «volume al 40%»")
        if (audio.isVolumeFixed) return EsitoAzione.NonRiuscita("Su questo telefono il volume si cambia solo coi suoi tasti")
        val massimo = audio.getStreamMaxVolume(cosa.flusso)
        val prima = audio.getStreamVolume(cosa.flusso)
        val passo = (massimo * 0.3).roundToInt().coerceAtLeast(1)
        val voluto = when {
            livello != null -> (livello.coerceIn(0.0, 100.0) * massimo / 100).roundToInt().coerceAtLeast(if (livello > 0) 1 else 0)
            verso == "alza" -> prima + passo
            else -> (prima - passo).coerceAtLeast(if (prima > 1) 1 else 0) // «Abbassa» non ammutolisce ciò che si sente ancora.
        }.coerceIn(minimo(cosa), massimo)
        if (voluto == prima) return EsitoAzione.Fatta("${cosa.detto} già al ${percento(cosa, prima)}%")
        try {
            audio.setStreamVolume(cosa.flusso, voluto, 0)
        } catch (_: SecurityException) { // Una suoneria a zero per Android è «Non disturbare».
            if (argomenti.siNo(CHIEDI) != true) {
                return EsitoAzione.NonRiuscita("Per questo volume il telefono vuole un permesso", listOf(argomenti.seguito(Permesso.NON_DISTURBARE.motivo, CHIEDI to true)), daScegliere = true)
            }
            if (servizi.permessi.chiedi(Permesso.NON_DISTURBARE) != StatoPermesso.DATO) return EsitoAzione.NonRiuscita("Senza quel permesso non posso: si cambia coi tasti del telefono")
            audio.setStreamVolume(cosa.flusso, voluto, 0)
        }
        val dopo = audio.getStreamVolume(cosa.flusso)
        if (dopo == prima) return EsitoAzione.NonRiuscita("Il telefono non ha cambiato il volume: prova coi suoi tasti")
        val avviso = if (cosa == Cosa.SVEGLIA && dopo <= minimo(cosa).coerceAtLeast(1)) ". Così la sveglia non si sente" else ""
        return EsitoAzione.Fatta(
            "${cosa.detto} dal ${percento(cosa, prima)}% al ${percento(cosa, dopo)}%$avviso",
            ricevuta = JSONObject().put("cosa", cosa.name).put("prima", prima).put("dopo", dopo).toString(),
        )
    }

    override suspend fun siDisfaAncora(ricevuta: String) = JSONObject(ricevuta).let { audio.getStreamVolume(Cosa.valueOf(it.getString("cosa")).flusso) == it.getInt("dopo") }

    override suspend fun annulla(ricevuta: String): Boolean {
        if (!siDisfaAncora(ricevuta)) return false
        val r = JSONObject(ricevuta)
        val flusso = Cosa.valueOf(r.getString("cosa")).flusso
        try {
            audio.setStreamVolume(flusso, r.getInt("prima"), 0)
        } catch (_: SecurityException) {
            return false
        }
        return audio.getStreamVolume(flusso) == r.getInt("prima")
    }

    private companion object {
        const val CHIEDI = "_chiedi"
    }
}
