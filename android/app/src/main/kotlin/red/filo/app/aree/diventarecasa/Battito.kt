package red.filo.app.aree.diventarecasa

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import androidx.core.content.edit
import androidx.core.net.toUri
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.time.Duration.Companion.minutes
import kotlinx.coroutines.delay
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** Un momento in cui Filo era vivo. [acceso] conta dall'accensione e non salta con l'ora legale; [avvio]: quale accensione. */
internal data class Segno(val quando: Long, val acceso: Long, val avvio: Int)

/** Le ore in cui Android lo teneva chiuso. [circa]: l'inizio è l'ultimo segno, e può essere più tardi. */
internal data class Buco(val da: Long, val a: Long, val circa: Boolean)

/** [perColpaSua]: Android l'ha chiuso di sua iniziativa, e Filo non era rotto né l'aveva chiuso l'utente. */
internal data class Uscita(val quando: Long, val perColpaSua: Boolean)

/** Meno di così capita a ogni app, e non toglie niente a nessuno. */
private const val BREVE = 15 * 60_000L

internal fun bucoFra(prima: Segno?, ora: Segno, uscita: Uscita?): Buco? {
    // Un telefono spento non è Filo chiuso.
    if (prima == null || prima.avvio != ora.avvio || ora.acceso < prima.acceso) return null
    if (uscita != null && !uscita.perColpaSua) return null
    val ultimo = ora.quando - (ora.acceso - prima.acceso)
    val da = uscita?.quando?.coerceIn(ultimo, ora.quando) ?: ultimo
    return Buco(da, ora.quando, circa = uscita == null).takeIf { it.a - it.da >= BREVE }
}

/** Più chiusure nella stessa notte sono una cosa sola da dire. */
internal fun unisci(prima: Buco?, nuovo: Buco): Buco =
    if (prima != null && nuovo.da - prima.a < 6 * 60 * 60_000L) Buco(prima.da, nuovo.a, prima.circa) else nuovo

/** Il segno periodico: si scrive finché Filo vive, e alla riapertura dice da quando non c'era. */
internal class Battito(
    private val servizi: Servizi,
    private val ora: () -> Segno = { Segno(System.currentTimeMillis(), SystemClock.elapsedRealtime(), Settings.Global.getInt(servizi.contesto.contentResolver, Settings.Global.BOOT_COUNT, 0)) },
    private val uscita: (Long) -> Uscita? = { ultimaUscita(servizi.contesto, it) },
) {
    private val file = servizi.contesto.getSharedPreferences("battito", Context.MODE_PRIVATE)

    suspend fun batti() {
        guarda()
        while (true) {
            segna(ora())
            delay(5.minutes)
        }
    }

    suspend fun guarda() {
        val prima = if (file.contains("quando")) Segno(file.getLong("quando", 0), file.getLong("acceso", 0), file.getInt("avvio", 0)) else null
        // Un buco conta solo se in quelle ore Filo doveva ascoltare.
        if (prima != null && servizi.permessi.stato(Permesso.NOTIFICHE) == StatoPermesso.DATO) bucoFra(prima, ora(), uscita(prima.quando))?.let { scrivi(it) }
    }

    private fun segna(segno: Segno) = file.edit { putLong("quando", segno.quando).putLong("acceso", segno.acceso).putInt("avvio", segno.avvio) }

    fun buco(): Buco? = if (file.contains("da")) Buco(file.getLong("da", 0), file.getLong("a", 0), file.getBoolean("circa", false)) else null

    private suspend fun scrivi(nuovo: Buco) {
        val vecchio = buco()
        val intero = unisci(vecchio, nuovo)
        val nota = CosaNelFilo.Nota("Il telefono mi ha chiuso ${intero.ore()}: le notifiche di quelle ore non sono nel conto")
        val stesso = vecchio != null && intero.da == vecchio.da
        val id = file.getLong("nota", -1)
        val scritta = if (stesso && servizi.filo.aggiorna(id, nota)) id else servizi.filo.aggiungi(nota).id
        file.edit {
            putLong("da", intero.da).putLong("a", intero.a).putBoolean("circa", intero.circa).putLong("nota", scritta)
            if (!stesso) remove("detto")
        }
        Ritorni.segna()
    }

    fun daDire(): Buco? = buco().takeUnless { file.getBoolean("detto", false) }

    fun detto() = file.edit { putBoolean("detto", true) }
}

private fun ultimaUscita(contesto: Context, dopo: Long): Uscita? {
    if (Build.VERSION.SDK_INT < 30) return null
    val altre = listOf(
        ApplicationExitInfo.REASON_CRASH, ApplicationExitInfo.REASON_CRASH_NATIVE, ApplicationExitInfo.REASON_ANR, ApplicationExitInfo.REASON_INITIALIZATION_FAILURE,
        ApplicationExitInfo.REASON_USER_REQUESTED, ApplicationExitInfo.REASON_USER_STOPPED, ApplicationExitInfo.REASON_EXIT_SELF, ApplicationExitInfo.REASON_PERMISSION_CHANGE,
        ApplicationExitInfo.REASON_PACKAGE_UPDATED, ApplicationExitInfo.REASON_PACKAGE_STATE_CHANGE,
    )
    return runCatching { contesto.getSystemService(ActivityManager::class.java).getHistoricalProcessExitReasons(null, 0, 1) }.getOrNull()?.firstOrNull()
        ?.takeIf { it.timestamp >= dopo }?.let { Uscita(it.timestamp, it.reason !in altre) }
}

/** Come si chiede ad Android di non chiudere più Filo, e come si controlla. */
internal class RestareAttivo(private val contesto: Context, private val marca: String = Build.MANUFACTURER) {
    val senzaLimiti get() = contesto.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(contesto.packageName)
    private val motorola get() = marca.equals("motorola", ignoreCase = true)

    /** Nullo quando Android fa una domanda con un sì, che si spiega da sé. Dopo quel sì resta solo ciò che ogni marca ci aggiunge. */
    val guida: String?
        get() = when {
            !senzaLimiti -> null
            motorola -> "Cerca «Gestione app in background» e togli il limite a Filo"
            else -> "Tocca Batteria, poi «Senza limitazioni»"
        }

    fun apri(): Boolean {
        val questa = "package:${contesto.packageName}".toUri()
        val pagine = when {
            !senzaLimiti -> listOf(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, questa), Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            motorola -> listOf(Intent(Intent.ACTION_POWER_USAGE_SUMMARY))
            else -> emptyList()
        }
        return apriLaPrima(contesto, pagine + schedaDiFilo(contesto))
    }
}

internal fun Buco.ore(): String = "${momento(da, a, "dalle", "dall'")}${if (circa) " circa" else ""} ${momento(a, a, "alle", "all'")}"

/** «alle 7:40» oggi, «martedì alle 7:40» in settimana, poi col giorno del mese. [adesso]: rispetto a quando. */
internal fun momento(quando: Long, adesso: Long, le: String = "alle", l: String = "all'"): String {
    val zona = ZoneId.systemDefault()
    val allora = Instant.ofEpochMilli(quando).atZone(zona)
    val oggi: LocalDate = Instant.ofEpochMilli(adesso).atZone(zona).toLocalDate()
    val ora = (if (allora.hour == 1) l else "$le ") + allora.format(DateTimeFormatter.ofPattern("H:mm"))
    val giorno = when {
        allora.toLocalDate() == oggi -> return ora
        allora.toLocalDate().isAfter(oggi.minusDays(7)) && allora.toLocalDate().isBefore(oggi) -> "EEEE"
        else -> "'il' d MMMM"
    }
    return "${allora.format(DateTimeFormatter.ofPattern(giorno, Locale.ITALIAN))} $ora"
}
