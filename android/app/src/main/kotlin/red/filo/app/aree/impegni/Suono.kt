package red.filo.app.aree.impegni

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import android.os.UserManager
import androidx.core.app.NotificationCompat
import androidx.core.content.edit
import androidx.core.net.toUri
import kotlinx.coroutines.launch
import red.filo.app.R
import red.filo.app.comune.archivio.RigaImpegno
import red.filo.app.comune.servizi
import red.filo.app.comune.versoIlFilo

// Il promemoria che suona. Una sveglia sola, per il prossimo: a ogni cambio, avvio o riaccensione si rimette da capo.

private const val CANALE = "promemoria"
private const val ID = 1
private const val PREFISSO = "impegno:"

/** Per chi gira prima dello sblocco: «quando suona|quando è|chiave» e nient'altro, perché quel file si legge a telefono bloccato. */
private const val PROSSIMI = "promemoria_prossimi"

/** Scritto solo da lui: due programmi non scrivono lo stesso file. */
private const val SUONATI = "promemoria_suonati"
private const val RIGHE = "righe"
private fun RigaImpegno.perLoSblocco() = "$suona|$quando|$chiave"

private fun Context.primaDelloSblocco(file: String) = createDeviceProtectedStorageContext().getSharedPreferences(file, Context.MODE_PRIVATE)
private val Context.avvisi get() = getSystemService(NotificationManager::class.java)

private fun Context.sveglia(quando: Long, chi: PendingIntent) {
    val sveglie = getSystemService(AlarmManager::class.java)
    if (sveglie.esatte()) sveglie.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, quando, chi) else sveglie.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, quando, chi)
}

private fun AlarmManager.esatte() = Build.VERSION.SDK_INT < 31 || canScheduleExactAlarms()

private fun Context.avviso(quando: Long): NotificationCompat.Builder {
    avvisi.createNotificationChannel(NotificationChannel(CANALE, "Promemoria", NotificationManager.IMPORTANCE_HIGH))
    return NotificationCompat.Builder(this, CANALE).setSmallIcon(R.drawable.avviso).setCategory(NotificationCompat.CATEGORY_REMINDER)
        .setPriority(NotificationCompat.PRIORITY_HIGH).setDefaults(NotificationCompat.DEFAULT_ALL).setContentTitle("Hai un impegno ${quandoDetto(quando, System.currentTimeMillis())}")
}

internal class Suono(private val contesto: Context) {
    private val avvisi = contesto.avvisi

    /** Se il telefono lascia suonare al minuto giusto. */
    fun esatte() = contesto.getSystemService(AlarmManager::class.java).esatte()

    fun puo() = avvisi.areNotificationsEnabled() && avvisi.getNotificationChannel(CANALE)?.importance != NotificationManager.IMPORTANCE_NONE

    /** Da quando il telefono è acceso. */
    fun accesoDal() = System.currentTimeMillis() - SystemClock.elapsedRealtime()

    fun metti(futuri: List<RigaImpegno>) {
        contesto.primaDelloSblocco(PROSSIMI).edit(commit = true) { putStringSet(RIGHE, futuri.map { it.perLoSblocco() }.toSet()) }
        val chi = PendingIntent.getBroadcast(contesto, 0, Intent(contesto, Sveglia::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val prossimo = futuri.minOfOrNull { it.suona!! }
        if (prossimo == null) contesto.getSystemService(AlarmManager::class.java).cancel(chi) else contesto.sveglia(prossimo, chi)
    }

    /** Se ha già suonato, senza nome, mentre il telefono era ancora bloccato dopo un riavvio. Rimandato di dieci minuti, è un altro. */
    fun giaSuonato(r: RigaImpegno) = r.perLoSblocco() in contesto.primaDelloSblocco(SUONATI).getStringSet(RIGHE, null).orEmpty()

    fun togli(chiave: String) = avvisi.cancel(PREFISSO + chiave, ID)

    /** [zitto]: prende il posto di quella senza nome, che ha già suonato. */
    fun avvisa(r: RigaImpegno, evento: Long?, adesso: Long, zitto: Boolean) {
        val pubblica = contesto.avviso(r.quando).build()
        val avviso = contesto.avviso(r.quando).setContentTitle(r.scritto(adesso)).setContentText(r.luogo).setStyle(NotificationCompat.BigTextStyle().bigText(r.luogo))
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setPublicVersion(pubblica).setAutoCancel(true).setWhen(r.quando).setShowWhen(true).setSilent(zitto)
            .addAction(0, "Fra 10 minuti", PendingIntent.getBroadcast(contesto, 0, Intent(contesto, Sveglia::class.java).setAction(FRA_POCO).setData("$PREFISSO${r.chiave}".toUri()), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        evento?.let { avviso.setContentIntent(versoIlFilo(contesto, it)) }
        r.luogo?.let { versoLeMappe(contesto, it) }?.let { mappe -> avviso.addAction(0, "Portami", PendingIntent.getActivity(contesto, 0, mappe.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)) }
        avvisi.notify(PREFISSO + r.chiave, ID, avviso.build())
    }

    companion object {
        const val FRA_POCO = "red.filo.app.FRA_POCO"
    }
}

/** All'ora scritta, a telefono riacceso, dopo un aggiornamento di Filo, e quando Android ridà le sveglie al minuto. */
internal class Sveglia : BroadcastReceiver() {
    override fun onReceive(contesto: Context, intento: Intent) {
        val attesa = goAsync()
        contesto.servizi.ambito.launch {
            try {
                val pezzi = Impegni.di(contesto.servizi)
                val chiave = intento.data?.schemeSpecificPart
                if (intento.action == Suono.FRA_POCO && chiave != null) {
                    pezzi.suono.togli(chiave)
                    pezzi.mosse.fraPoco(chiave)
                }
                pezzi.agenda.suona()
            } finally {
                attesa.finish()
            }
        }
    }
}

/**
 * Dopo un riavvio e prima del primo sblocco l'archivio è chiuso: di un impegno si sa solo l'ora. Gira in un programma suo, dove
 * il resto di Filo non parte.
 */
internal class PrimaDelloSblocco : BroadcastReceiver() {
    override fun onReceive(contesto: Context, intento: Intent) {
        // Sbloccato, ci pensa Filo intero: suonerebbe due volte.
        if (contesto.getSystemService(UserManager::class.java).isUserUnlocked) return
        val adesso = System.currentTimeMillis()
        val file = contesto.primaDelloSblocco(SUONATI)
        val fatti = file.getStringSet(RIGHE, null).orEmpty()
        val righe = contesto.primaDelloSblocco(PROSSIMI).getStringSet(RIGHE, null).orEmpty().mapNotNull { r -> r.split("|").takeIf { it.size == 3 }?.let { Triple(it[0].toLong(), it[1].toLong(), it[2]) } }.filter { it.third !in fatti }
        // Già cominciato non serve più: di quello Filo dice com'è andata dopo lo sblocco.
        val ora = righe.filter { (suona, quando, _) -> suona <= adesso && quando > adesso - 60_000 }
        for ((_, quando, chiave) in ora) contesto.avvisi.notify(PREFISSO + chiave, ID, contesto.avviso(quando).build())
        if (ora.isNotEmpty()) file.edit(commit = true) { putStringSet(RIGHE, fatti + ora.map { it.third }) }
        val prossimo = righe.filter { it.first > adesso }.minOfOrNull { it.first } ?: return
        contesto.sveglia(prossimo, PendingIntent.getBroadcast(contesto, 0, Intent(contesto, PrimaDelloSblocco::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
    }
}
