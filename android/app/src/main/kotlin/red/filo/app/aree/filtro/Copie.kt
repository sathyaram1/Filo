package red.filo.app.aree.filtro

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.graphics.drawable.Icon
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Bundle
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import kotlinx.coroutines.delay
import red.filo.app.R
import red.filo.app.comune.contratti.Arrivo

/**
 * La notifica che Filo mette al posto di quella a cui toglie il suono. Android non lascia zittire quella di un'altra app: si
 * toglie, e la sua copia arriva su un canale muto. Se poi deve suonare, la stessa copia passa sul canale che suona.
 */
class Copie(private val contesto: Context) {
    // Pigri: chi disegna le immagini delle prove non ha questi servizi.
    private val avvisi by lazy { contesto.getSystemService(NotificationManager::class.java) }
    private val reti by lazy { contesto.getSystemService(ConnectivityManager::class.java) }

    class Messaggio(val quando: Long, val chi: String?, val testo: String)

    /** Se ciò che si toglie si potrebbe poi far suonare: permesso, canali come li ha lasciati l'utente, «Non disturbare», rete. */
    fun possono(): Boolean {
        if (!avvisi.areNotificationsEnabled() || avvisi.currentInterruptionFilter > NotificationManager.INTERRUPTION_FILTER_ALL) return false
        canali()
        if (avvisi.getNotificationChannel(MUTO).importance == NotificationManager.IMPORTANCE_NONE) return false
        if (avvisi.getNotificationChannel(SUONA).run { importance < NotificationManager.IMPORTANCE_DEFAULT || sound == null }) return false
        return reti.getNetworkCapabilities(reti.activeNetwork)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
    }

    private fun canali() {
        if (avvisi.getNotificationChannel(SUONA) != null && avvisi.getNotificationChannel(MUTO) != null) return
        avvisi.createNotificationChannels(listOf(
            NotificationChannel(SUONA, "Notifiche che contano, da fonti zittite", NotificationManager.IMPORTANCE_HIGH),
            NotificationChannel(MUTO, "Notifiche a cui Filo toglie il suono", NotificationManager.IMPORTANCE_LOW),
        ))
    }

    private fun messaggi(chat: NotificationCompat.MessagingStyle?) = chat?.messages.orEmpty().map { Messaggio(it.timestamp, it.person?.name?.toString(), it.text?.toString() ?: "Foto") }

    /** Quelli dentro una copia già nella tendina: chiuso e riaperto Filo, è l'unico posto dove sono ancora scritti. */
    fun messaggi(impronta: String): List<Messaggio> = messaggi(sua(impronta)?.let { NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(it.notification) })

    /** → i messaggi che ci sono dentro adesso, coi [prima]: l'app, vista togliere la sua, spesso manda solo i nuovi. */
    fun metti(arrivo: Arrivo, impronta: String, app: String?, prima: List<Messaggio>): List<Messaggio> {
        val sbn = arrivo.sbn
        val n = sbn.notification
        // «Privata» Android la copre solo se copre tutto; la scelta per una sola app vive sul canale di quella, e sul proprio
        // Filo non la può scrivere. A telefono bloccato la copia allora non compare: suona, e si legge dopo lo sblocco.
        val visibile = if (arrivo.riservata) Notification.VISIBILITY_SECRET else n.visibility
        fun testo(nome: String) = n.extras.getCharSequence(nome)?.toString()?.takeIf { it.isNotBlank() }
        val chat = NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n)
        val suoi = messaggi(chat)
        // Dello stesso momento vale ciò che dice adesso: può averlo cancellato chi l'ha scritto.
        val messaggi = (prima.filter { p -> suoi.none { it.quando == p.quando } } + suoi).sortedBy { it.quando }.takeLast(NELLA_COPIA)
        val righe = testo(Notification.EXTRA_BIG_TEXT) ?: n.extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.joinToString("\n")?.ifBlank { null } ?: testo(Notification.EXTRA_TEXT)
        val copia = NotificationCompat.Builder(contesto, MUTO).setSmallIcon(R.drawable.avviso).setSubText(app)
            .setContentTitle(testo(Notification.EXTRA_TITLE)).setContentText(testo(Notification.EXTRA_TEXT) ?: righe)
            .setWhen(sbn.postTime).setShowWhen(true).setAutoCancel(true).setContentIntent(n.contentIntent).setCategory(n.category).setVisibility(visibile)
            .addExtras(Bundle().apply { putBoolean(ATTESA, true) })
        // Un'immagine a indirizzo la può aprire solo l'app che l'ha mandata: la copia non comparirebbe.
        n.getLargeIcon()?.takeIf { it.type == Icon.TYPE_BITMAP || it.type == Icon.TYPE_ADAPTIVE_BITMAP }?.let { copia.setLargeIcon(it) }
        if (chat != null) {
            val stile = NotificationCompat.MessagingStyle(Person.Builder().setName("Tu").build()).setConversationTitle(chat.conversationTitle).setGroupConversation(chat.isGroupConversation)
            messaggi.forEach { m -> stile.addMessage(m.testo, m.quando, m.chi?.let { Person.Builder().setName(it.ifBlank { "–" }).build() }) }
            copia.setStyle(stile)
        } else if (righe != null) copia.setStyle(NotificationCompat.BigTextStyle().bigText(righe))
        avvisi.notify(tag(impronta), ID, copia.build())
        return messaggi
    }

    /** Resta nella tendina, senza suono. */
    fun lasciaMuta(impronta: String) = cambia(impronta, MUTO)

    /**
     * Adesso suona. Android scarta in silenzio gli aggiornamenti troppo fitti, e una appena messa può non esserci ancora: si
     * guarda se è arrivata, e si riprova finché [serve].
     */
    suspend fun suona(impronta: String, serve: () -> Boolean = { true }) {
        repeat(TENTATIVI) {
            if (!serve()) return
            val cera = cambia(impronta, SUONA)
            delay(FRA_DUE)
            if (cera && sua(impronta)?.notification?.channelId != MUTO) return
        }
    }

    fun togli(impronta: String) = avvisi.cancel(tag(impronta), ID)

    private fun sua(impronta: String) = avvisi.activeNotifications.find { it.tag == tag(impronta) }

    private fun cambia(impronta: String, canale: String): Boolean {
        val c = sua(impronta)?.notification ?: return false
        val nuova = Notification.Builder.recoverBuilder(contesto, c).setChannelId(canale)
        nuova.extras.remove(ATTESA)
        avvisi.notify(tag(impronta), ID, nuova.build())
        return true
    }

    /** Quelle nella tendina: impronta, e se aspettava ancora un giudizio quando Filo si è fermato. */
    fun nellaTendina(): Map<String, Boolean> = runCatching { avvisi.activeNotifications }.getOrDefault(emptyArray())
        .mapNotNull { s -> improntaDi(s)?.let { it to s.notification.extras.getBoolean(ATTESA) } }.toMap()

    companion object {
        const val SUONA = "filtro_suona"
        const val MUTO = "filtro_muto"
        private const val PRIMA = "filtro:"
        private const val ATTESA = "filo.attesa"
        private const val ID = 1
        private const val NELLA_COPIA = 25
        private const val TENTATIVI = 4
        private const val FRA_DUE = 400L

        private fun tag(impronta: String) = PRIMA + impronta
        fun improntaDi(sbn: StatusBarNotification): String? = sbn.tag?.takeIf { it.startsWith(PRIMA) }?.removePrefix(PRIMA)
    }
}
