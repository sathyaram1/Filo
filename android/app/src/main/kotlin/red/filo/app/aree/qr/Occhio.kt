package red.filo.app.aree.qr

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.hardware.camera2.CameraManager
import android.os.BatteryManager
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import java.util.Collections
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.buffer
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaCodice.Da
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** Un campione dell'accelerometro, coi millisecondi del suo orologio. */
internal class Scossa(val t: Long, val x: Float, val y: Float, val z: Float)

/** Ciò che il telefono sente e concede. Nelle prove c'è un finto. */
internal interface Corpo {
    fun scosse(): Flow<Scossa>

    /** Falso se adesso la fotocamera non si deve accendere: poca batteria, risparmio, tasca, un'altra app che la usa. */
    fun concede(): Boolean
}

/**
 * Decide quando guardare. Ascolta il movimento solo con la casa davanti e nessuno che scrive o tocca; al gesto di chi
 * inquadra accende la fotocamera per due secondi al massimo. Appena una di quelle cose non è più vera si spegne tutto.
 */
internal class Occhio(
    private val servizi: Servizi,
    private val sguardo: Sguardo,
    private val codici: Codici,
    private val fotocamera: Fotocamera,
    private val corpo: Corpo,
    private val adesso: () -> Long = SystemClock::elapsedRealtime,
) {
    private val pausa = Pausa()

    /** Appena dato il permesso il codice è ancora lì davanti: si guarda senza aspettare un altro gesto. */
    @Volatile private var subito = false

    @Volatile private var toccato = false

    private val puoGuardare: Flow<Boolean> = combine(
        listOf(
            sguardo.davanti,
            sguardo.dito.map { if (it) toccato = true; !it },
            servizi.navigazione.pila.map { it.last() == Navigazione.BASE },
            servizi.bozza.contenuto.map { it.vuoto },
            servizi.aree.risultati?.aperti?.map { !it } ?: flowOf(true),
            servizi.impostazioni.flusso(Qr.INQUADRATI),
            // La riga di un codice inquadrato non cambia sotto gli occhi: finché c'è, non se ne cerca un altro.
            codici.inquadrato.map { !it },
        ),
    ) { tutte -> tutte.all { it } }.distinctUntilChanged()

    suspend fun veglia() = puoGuardare.collectLatest { puo ->
        if (!puo) return@collectLatest
        // Il colpo del dito che si alza non è una mano che inquadra.
        if (toccato) {
            toccato = false
            delay(COLPO_DEL_DITO)
        }
        coroutineScope {
            var lavoro = launch { preparati() }
            val attesa = Attesa(pausa)
            // Il movimento si ascolta da subito e senza smettere: chi arriva in casa mentre porta il telefono sul codice, o corregge la mira mentre si guarda, non lo rifà.
            corpo.scosse().collect { s ->
                if (!attesa.arriva(s, adesso(), libera = !lavoro.isActive)) return@collect
                if (servizi.permessi.stato(Permesso.FOTOCAMERA) != StatoPermesso.DATO) return@collect codici.serveIlPermesso { subito = true }
                if (corpo.concede()) lavoro = launch { guarda() }
            }
        }
    }

    private suspend fun preparati() {
        // Prima si vede la casa.
        delay(DOPO_LA_CASA)
        if (servizi.permessi.stato(Permesso.FOTOCAMERA) != StatoPermesso.DATO) return
        codici.permessoVisto()
        runCatching { fotocamera.prepara() }.onFailure { if (it is CancellationException) throw it }
        if (subito) {
            subito = false
            guarda()
        }
    }

    private suspend fun guarda() {
        val inizio = adesso()
        var trovati = emptyList<Letto>()
        var ultima: Luce? = null
        try {
            var giro = 0
            withTimeoutOrNull(ACCESA_AL_PIU) {
                fotocamera.immagini().firstOrNull { luce ->
                    trovati = withContext(Dispatchers.Default) { Lettore.alVolo(luce, giro++) }
                    ultima = luce
                    trovati.isNotEmpty()
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // Vietata dall'azienda, rotta, presa da un'altra app in questo istante: è un tentativo a vuoto come gli altri.
            Log.w("Filo", "Fotocamera: ${e.javaClass.simpleName}")
        } finally {
            val fine = adesso()
            pausa.provato(fine, trovati.isNotEmpty())
            codici.conta(trovati.isNotEmpty(), fine - inizio)
        }
        val immagine = ultima ?: return
        // Fuori da qui: appena la riga compare si smette di guardare, e questo giro finisce.
        servizi.ambito.launch(Dispatchers.Default) {
            if (codici.arrivano(trovati.map { it.testo }, Da.FOTOCAMERA)) sguardo.colpetto()
            // A fotocamera spenta si riguarda la stessa immagine con calma: accanto al primo codice ce n'è spesso un altro.
            if (codici.accanto((trovati + Lettore.aFondo(immagine)).map { it.testo }.distinct())) sguardo.colpetto()
        }
    }

    private companion object {
        const val DOPO_LA_CASA = 700L
        const val COLPO_DEL_DITO = 200L
        const val ACCESA_AL_PIU = 2_000L
    }
}

internal class CorpoVero(private val contesto: Context) : Corpo {
    private val sensori = contesto.getSystemService(SensorManager::class.java)
    private val occupate: MutableSet<String> = Collections.synchronizedSet(mutableSetOf())
    @Volatile private var coperto = false

    /** Venticinque campioni al secondo: per capire una mano bastano, e il sensore quasi non consuma. */
    override fun scosse(): Flow<Scossa> = callbackFlow {
        val ascolto = object : SensorEventListener {
            override fun onSensorChanged(e: SensorEvent) {
                if (e.sensor.type == Sensor.TYPE_PROXIMITY) coperto = e.values[0] < minOf(e.sensor.maximumRange, VICINO)
                else trySend(Scossa(e.timestamp / 1_000_000, e.values[0], e.values[1], e.values[2]))
            }

            override fun onAccuracyChanged(sensore: Sensor?, quanto: Int) = Unit
        }
        val filo = Handler(Looper.getMainLooper())
        sensori.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)?.let { sensori.registerListener(ascolto, it, 40_000, filo) }
        sensori.getDefaultSensor(Sensor.TYPE_PROXIMITY)?.let { sensori.registerListener(ascolto, it, SensorManager.SENSOR_DELAY_NORMAL, filo) }
        val chiLaUsa = object : CameraManager.AvailabilityCallback() {
            override fun onCameraAvailable(quale: String) { occupate -= quale }
            override fun onCameraUnavailable(quale: String) { occupate += quale }
        }
        val camere = contesto.getSystemService(CameraManager::class.java)
        camere.registerAvailabilityCallback(chiLaUsa, filo)
        awaitClose {
            sensori.unregisterListener(ascolto)
            camere.unregisterAvailabilityCallback(chiLaUsa)
            occupate.clear()
            coperto = false
        }
        // Fuori dal filo dell'interfaccia: si comincia mentre la casa si sta disegnando, e lei non aspetta.
    }.buffer(8, BufferOverflow.DROP_OLDEST).flowOn(Dispatchers.Default)

    override fun concede(): Boolean {
        if (coperto || occupate.isNotEmpty()) return false
        if (contesto.getSystemService(PowerManager::class.java).isPowerSaveMode) return false
        val batteria = contesto.getSystemService(BatteryManager::class.java)
        return batteria.isCharging || batteria.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY).let { it !in 1..POCA }
    }

    private companion object {
        const val POCA = 15

        /** Centimetri: una mano o la stoffa, non un viso. */
        const val VICINO = 4f
    }
}

/**
 * Quanta batteria è, in percentuale: la fotocamera col lettore prende circa un watt, e la capacità la dice il telefono.
 * Nullo se non la dice.
 */
internal fun quantaBatteria(contesto: Context, millis: Long): Double? {
    val batteria = contesto.getSystemService(BatteryManager::class.java)
    val microampereOra = batteria.getIntProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER).takeIf { it > 0 } ?: return null
    val percento = batteria.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY).takeIf { it in 5..100 } ?: return null
    val joule = microampereOra / 1e6 / percento * 100 * 3600 * VOLT
    return millis / 1000.0 * WATT / joule * 100
}

private const val WATT = 1.0
private const val VOLT = 3.85
