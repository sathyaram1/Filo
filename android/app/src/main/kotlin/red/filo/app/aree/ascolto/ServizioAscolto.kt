package red.filo.app.aree.ascolto

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.PowerManager
import android.os.SystemClock
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.content.edit
import red.filo.app.comune.archivio.improntaDellaChiave
import red.filo.app.comune.servizi

/**
 * Android lo tiene acceso finché l'utente lascia leggere le notifiche. Nel manifesto è spento. Legge e passa al [Registro]:
 * l'unica notifica che toglie è la sua, per misurare quanto ci vuole.
 */
class ServizioAscolto : NotificationListenerService() {
    private val registro get() = Ascolto.registro(servizi)
    private val schermoAcceso get() = getSystemService(PowerManager::class.java).isInteractive
    @Volatile private var prova: Prova? = null

    private class Prova(val da: Long, val schermoAcceso: Boolean)

    override fun onCreate() {
        super.onCreate()
        vivo = this
    }

    override fun onDestroy() {
        vivo = null
        registro.dopoUnArrivo = null
        registro.staccato()
        super.onDestroy()
    }

    override fun onListenerConnected() {
        // Dopo un riavvio Android lo riaggancia anche se l'utente l'aveva spento. Il permesso qui non si guarda: se Android
        // chiama c'è, e appena dato non risulta ancora; staccarsi lì lascerebbe Filo senza notifiche.
        if (!servizi.impostazioni.leggi(Ascolto.ACCESO)) return requestUnbind()
        registro.dopoUnArrivo = ::misura
        val tendina = runCatching { activeNotifications }.getOrNull()
        val posto = runCatching { currentRanking }.getOrNull()
        registro.aggancia(tendina?.map { sbn -> { arrivata(this, sbn, posto, dalVivo = false) to sbn.notification.contentIntent } })
        SegnoDiVita.accendi(this)
    }

    override fun onListenerDisconnected() {
        registro.staccato()
        if (registro.attivo()) riaggancia(this)
    }

    override fun onNotificationPosted(sbn: StatusBarNotification, posto: RankingMap?) {
        val ritardo = System.currentTimeMillis() - sbn.postTime
        if (sbn.packageName == packageName) {
            if (sbn.tag == PROVA) {
                prova = Prova(SystemClock.elapsedRealtime(), schermoAcceso)
                cancelNotification(sbn.key)
            }
            return
        }
        registro.arriva(sbn.notification.contentIntent, ritardo, schermoAcceso) { arrivata(this, sbn, posto, dalVivo = true) }
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification, posto: RankingMap?, motivo: Int) {
        if (sbn.packageName == packageName) {
            val p = prova?.takeIf { sbn.tag == PROVA && motivo == REASON_LISTENER_CANCEL } ?: return
            prova = null
            return registro.misuraTolta(p.schermoAcceso, SystemClock.elapsedRealtime() - p.da)
        }
        registro.sparisce(improntaDellaChiave(sbn.key), motivo, sbn.groupKey, sbn.notification.flags and Notification.FLAG_GROUP_SUMMARY != 0)
    }

    /**
     * Quanto ci vorrebbe a togliere una notifica si prova su una di Filo, muta, mai su quelle degli altri. In coda a una vera,
     * così il telefono non si sveglia apposta, e poche volte al giorno.
     */
    private fun misura(schermoAcceso: Boolean) {
        val avvisi = getSystemService(NotificationManager::class.java)
        if (!avvisi.areNotificationsEnabled()) return
        val memoria = getSharedPreferences("ascolto", Context.MODE_PRIVATE)
        val quale = "prova_$schermoAcceso"
        val ora = System.currentTimeMillis()
        if (ora - memoria.getLong(quale, 0) in 0 until OGNI) return
        memoria.edit { putLong(quale, ora) }
        avvisi.createNotificationChannel(NotificationChannel(PROVA, "Misure di Filo", NotificationManager.IMPORTANCE_MIN))
        avvisi.notify(
            PROVA, 1,
            NotificationCompat.Builder(this, PROVA).setSmallIcon(android.R.drawable.stat_notify_sync_noanim).setContentTitle("Filo misura quanto ci mette")
                .setSilent(true).setTimeoutAfter(10_000).build(),
        )
    }

    companion object {
        private const val PROVA = "ascolto_misura"
        private const val OGNI = 3 * 3_600_000L

        @Volatile private var vivo: ServizioAscolto? = null

        /** Android smette di mandare notifiche a Filo. */
        fun sgancia() {
            vivo?.let { runCatching { it.requestUnbind() } }
        }
    }
}
