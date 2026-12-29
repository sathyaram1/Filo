package red.filo.app.finti

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/** Solo per misurare le strade che tolgono il suono: esce dal ramo prima della consegna. */
class ProvaStrade : NotificationListenerService() {
    override fun onListenerConnected() { vivo = this }
    override fun onListenerDisconnected() { vivo = null }
    override fun onNotificationPosted(sbn: StatusBarNotification, posto: RankingMap?) {
        if (sbn.packageName != packageName) arrivo?.invoke(this, sbn)
    }

    companion object {
        @Volatile var vivo: ProvaStrade? = null
        @Volatile var arrivo: ((ProvaStrade, StatusBarNotification) -> Unit)? = null
    }
}
