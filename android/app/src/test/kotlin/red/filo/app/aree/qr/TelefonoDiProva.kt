package red.filo.app.aree.qr

import android.app.Application
import android.content.ComponentName
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.os.Looper
import android.provider.CalendarContract.Events
import android.provider.ContactsContract
import com.google.zxing.qrcode.encoder.Encoder
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.job
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.update
import okhttp3.OkHttp
import org.robolectric.Shadows.shadowOf
import red.filo.app.finti.ServiziFinti

/** Un'app inventata che apre ciò che dicono i [filtri]. */
internal fun Application.installa(nome: String, pacchetto: String, vararg filtri: IntentFilter) {
    val android = shadowOf(packageManager)
    val chi = ComponentName(pacchetto, "$pacchetto.Principale")
    android.installPackage(PackageInfo().apply { packageName = pacchetto; applicationInfo = ApplicationInfo().apply { packageName = pacchetto; nonLocalizedLabel = nome; this.name = nome } })
    android.addOrUpdateActivity(ActivityInfo().apply { packageName = pacchetto; name = chi.className; nonLocalizedLabel = nome; exported = true })
    val icona = IntentFilter(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_LAUNCHER) }
    for (f in filtri.toList() + icona) android.addIntentFilterForActivity(chi, f.apply { addCategory(Intent.CATEGORY_DEFAULT) })
}

internal fun apre(azione: String, vararg schemi: String, tipo: String? = null) = IntentFilter(azione).apply {
    schemi.forEach(::addDataScheme)
    tipo?.let(::addDataType)
    if (azione == Intent.ACTION_VIEW) addCategory(Intent.CATEGORY_BROWSABLE)
}

/** L'elenco dei domini comprati OkHttp lo legge dagli assets, e sul telefono il contesto gli arriva all'avvio dell'app. */
internal fun Application.conIDomini() = also { OkHttp.initialize(it) }

/** Un telefono con le app che hanno tutti. */
internal fun Application.leAppDiTutti() {
    installa("Browser", "finta.browser", apre(Intent.ACTION_VIEW, "http", "https"))
    installa("Telefono", "finta.telefono", apre(Intent.ACTION_DIAL, "tel"))
    installa("Messaggi", "finta.messaggi", apre(Intent.ACTION_SENDTO, "smsto", "sms"))
    installa("Posta", "finta.posta", apre(Intent.ACTION_SENDTO, "mailto"))
    installa("Mappe", "finta.mappe", apre(Intent.ACTION_VIEW, "geo"))
    installa("Negozio", "finta.negozio", apre(Intent.ACTION_VIEW, "market"))
    installa("Accessi", "finta.accessi", apre(Intent.ACTION_VIEW, "otpauth"))
    installa("Rubrica", "finta.rubrica", apre(ContactsContract.Intents.Insert.ACTION, tipo = ContactsContract.RawContacts.CONTENT_TYPE))
    installa("Calendario", "finta.calendario", IntentFilter(Intent.ACTION_INSERT).apply { addDataScheme("content"); addDataAuthority(Events.CONTENT_URI.authority!!, null) })
    installa("Satispay", "com.satispay.customer", apre(Intent.ACTION_VIEW, "satispay"))
}

/** Come dopo averli accesi nella pagina di Filo: nascono spenti. */
internal fun ServiziFinti.conIQrAccesi() = also {
    impostazioni.scrivi(Qr.INQUADRATI, true)
    impostazioni.scrivi(Qr.SCHERMATE, true)
}

/** Finito davvero, non solo fermato: chi legge ancora quali app ci sono si scontra con la prova dopo, che installa le sue. */
internal fun ServiziFinti.spegni() {
    ambito.cancel()
    val basta = System.nanoTime() + 10_000_000_000
    while (!ambito.coroutineContext.job.isCompleted && System.nanoTime() < basta) {
        shadowOf(Looper.getMainLooper()).idle()
        Thread.sleep(5)
    }
}

/** I codici dritti e puliti, uno accanto all'altro: il primo è quello in mezzo. */
internal fun codici(vararg testi: String): Luce {
    val larga = 640
    val alta = 480
    val punti = ByteArray(larga * alta) { 210.toByte() }
    testi.forEachIndexed { i, testo ->
        val m = Encoder.encode(testo, ErrorCorrectionLevel.M).matrix
        val passo = 180 / m.width
        val da = listOf(320, 105, 535)[i] - m.width * passo / 2
        for (y in 0 until m.width * passo) for (x in 0 until m.width * passo) {
            if (m[x / passo, y / passo].toInt() == 1) punti[(y + 150) * larga + da + x] = 30
        }
    }
    return Luce(punti, larga, alta)
}

internal class FotocameraFinta : Fotocamera {
    @Volatile var vede: Luce = codici()
    @Volatile var accesa = false
    val accensioni = AtomicInteger()

    override fun immagini(): Flow<Luce> = flow {
        accesa = true
        accensioni.incrementAndGet()
        try {
            while (true) { emit(vede); delay(50) }
        } finally {
            accesa = false
        }
    }
}

/** Un telefono in mano, sopra il tavolo. I sensori vanno avanti da soli: chi si muove lo fa quando vuole, che Filo ascolti o no. */
internal class CorpoFinto : Corpo {
    private val ascolti = MutableStateFlow(0)
    @Volatile var concesso = true
    @Volatile private var siMuoveFino = 0L

    override fun scosse(): Flow<Scossa> = flow {
        ascolti.update { it + 1 }
        try {
            while (true) {
                val t = System.currentTimeMillis()
                val quanto = if (t < siMuoveFino) 2f else 0.1f
                emit(Scossa(t, quanto * if (t / 40 % 2 == 0L) 1 else -1, 2f + quanto * if (t / 40 % 3 == 0L) 1 else -1, 9.6f))
                delay(40)
            }
        } finally {
            ascolti.update { it - 1 }
        }
    }

    override fun concede() = concesso
    val ascoltato get() = ascolti.value > 0

    /** Si muove per [millis], e poi resta fermo dov'è. */
    fun muovi(millis: Long = GESTO) { siMuoveFino = System.currentTimeMillis() + millis }

    suspend fun inquadra() {
        ascolti.first { it > 0 }
        muovi()
    }

    companion object {
        private const val GESTO = 600L

        /** Quanto passa, al più, fra il movimento e la fotocamera accesa. */
        const val UN_GESTO = GESTO + 900
    }
}
