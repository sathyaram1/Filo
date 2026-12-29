package red.filo.app.aree.ascolto

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.PowerManager
import android.os.Process
import android.os.SystemClock
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.content.edit
import red.filo.app.comune.archivio.improntaDellaChiave
import red.filo.app.comune.contratti.Arrivo
import red.filo.app.comune.contratti.Tendina
import red.filo.app.comune.servizi

/**
 * Android lo tiene acceso finché l'utente lascia leggere le notifiche. Nel manifesto è spento. Legge e passa al [Registro];
 * di suo toglie solo la notifica con cui misura quanto ci vuole, le altre solo se lo chiede chi filtra.
 */
class ServizioAscolto : NotificationListenerService(), Tendina {
    private val registro get() = Ascolto.registro(servizi)
    private val schermoAcceso get() = getSystemService(PowerManager::class.java).isInteractive
    @Volatile private var prova: Prova? = null

    private class Prova(val da: Long, val schermoAcceso: Boolean)

    override fun onDestroy() {
        registro.dopoUnArrivo = null
        registro.staccato()
        super.onDestroy()
    }

    override fun onListenerConnected() {
        // Il permesso qui non si guarda: se Android chiama c'è, e appena dato non risulta ancora.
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
        val leggi by lazy { arrivata(this, sbn, posto, dalVivo = true) }
        // Chi filtra viene prima di ogni altra cosa: il telefono sta già suonando.
        val filtro = servizi.aree.filtro?.takeIf { it.riguarda(sbn.packageName) && sbn.packageName !in registro.escluse() }
        val arrivo = filtro?.let { runCatching { Arrivo(sbn, registro.righe(leggi), disturba(sbn, posto), riservata(sbn, posto), this) }.getOrNull() }
        val tolta = arrivo != null && filtro.subito(arrivo)
        registro.arriva(sbn.notification.contentIntent, ritardo, schermoAcceso, arrivo, tolta) { leggi }
    }

    private fun disturba(sbn: StatusBarNotification, posto: RankingMap?): Boolean {
        val rango = Ranking().takeIf { posto?.getRanking(sbn.key, it) == true } ?: return false
        return rango.importance >= NotificationManager.IMPORTANCE_DEFAULT && rango.matchesInterruptionFilter() && rango.channel?.let { it.sound != null || it.shouldVibrate() } == true
    }

    private fun riservata(sbn: StatusBarNotification, posto: RankingMap?): Boolean {
        val rango = Ranking().takeIf { posto?.getRanking(sbn.key, it) == true } ?: return true
        // Un altro profilo (il lavoro, un'app doppia) ha le sue scelte sulla schermata di blocco, e quelle di Filo non le vedono.
        val delProfilo = if (sbn.user == Process.myUserHandle()) null else rango.lockscreenVisibilityOverride
        return listOf(rango.channel?.lockscreenVisibility, delProfilo).any { it == Notification.VISIBILITY_PRIVATE || it == Notification.VISIBILITY_SECRET }
    }

    override fun togli(chiave: String) = cancelNotification(chiave)

    override fun adesso(): List<StatusBarNotification> = runCatching { activeNotifications?.toList() }.getOrNull().orEmpty()

    override fun onNotificationRemoved(sbn: StatusBarNotification, posto: RankingMap?, motivo: Int) {
        if (sbn.packageName == packageName) {
            servizi.aree.filtro?.sparita(sbn, motivo)?.let { return registro.sparisce(it, motivo, null, false) }
            val p = prova?.takeIf { sbn.tag == PROVA && motivo == REASON_LISTENER_CANCEL } ?: return
            prova = null
            return registro.misuraTolta(p.schermoAcceso, SystemClock.elapsedRealtime() - p.da)
        }
        val impronta = improntaDellaChiave(sbn.key)
        // Al suo posto c'è quella di Filo: com'è finita lo dirà lei.
        if (motivo == REASON_LISTENER_CANCEL && servizi.aree.filtro?.haTolto(impronta) == true) return
        registro.sparisce(impronta, motivo, sbn.groupKey,sbn.notification.flags and Notification.FLAG_GROUP_SUMMARY != 0)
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
    }
}
