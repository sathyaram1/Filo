package red.filo.app.aree.diventarecasa

import android.Manifest
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.net.toUri
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import red.filo.app.comune.archivio.RigaBuco
import red.filo.app.comune.dichiara

/** Le ore in cui Android lo teneva chiuso. */
internal data class Buco(val da: Long, val a: Long)

/** Meno di così capita a ogni app, e non toglie niente a nessuno. */
private const val BREVE = 15 * 60_000L

/** L'ultima chiusura voluta da Android, fra i [buchi] che l'ascolto ha segnato. Più d'una nella stessa notte è una cosa sola da dire. */
internal fun ultimaChiusura(buchi: List<RigaBuco>): Buco? =
    buchi.filter { it.causa == RigaBuco.Causa.CHIUSO }.mapNotNull { b -> b.a?.let { Buco(b.da, it) } }.filter { it.a - it.da >= BREVE }
        .fold(null) { prima: Buco?, b -> if (prima != null && b.da - prima.a < 6 * 60 * 60_000L) Buco(prima.da, b.a) else b }

/** Come si chiede ad Android di non chiudere più Filo, e come si controlla. */
internal class RestareAttivo(private val contesto: Context, private val marca: String = Build.MANUFACTURER) {
    val senzaLimiti get() = contesto.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(contesto.packageName)

    /** Il Play Store lascia fare la domanda diretta a poche app: nella sua edizione si passa dalla scheda di Filo. */
    private val domanda get() = contesto.dichiara(Manifest.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
    private val motorola get() = marca.equals("motorola", ignoreCase = true)

    /** Nullo quando Android fa una domanda con un sì, che si spiega da sé. Dopo quel sì resta solo ciò che ogni marca ci aggiunge. */
    val guida: String?
        get() = when {
            !senzaLimiti && domanda -> null
            motorola && senzaLimiti -> "Cerca «Gestione app in background» e togli il limite a Filo"
            else -> "Tocca Batteria, poi «Senza limitazioni»"
        }

    fun apri(): Boolean {
        val questa = "package:${contesto.packageName}".toUri()
        val pagine = when {
            !senzaLimiti && !domanda -> emptyList()
            !senzaLimiti -> listOf(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, questa), Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            motorola -> listOf(Intent(Intent.ACTION_POWER_USAGE_SUMMARY))
            else -> emptyList()
        }
        return apriLaPrima(contesto, pagine + schedaDiFilo(contesto))
    }
}

internal fun Buco.ore(): String = "${momento(da, a, "dalle", "dall'")} ${momento(a, a, "alle", "all'")}"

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
