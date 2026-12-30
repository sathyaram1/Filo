package red.filo.app.aree.ascolto

import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ApplicationInfo
import android.media.AudioManager
import android.os.Build
import android.provider.Telephony
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import red.filo.app.comune.archivio.RigaNotifica.Fine
import red.filo.app.comune.archivio.improntaDellaChiave

/** Una notifica come la dà Android, ancora in chiaro: sta solo in memoria, e in archivio passa da [Copertura]. */
class Arrivata(
    val chiave: String,
    val pacchetto: String,
    val app: String? = null,
    val canale: String? = null,
    val conversazione: String? = null,
    val mittente: String? = null,
    val titolo: String? = null,
    val testo: String? = null,
    /** In una chat, ciò che la notifica contiene: anche i messaggi di prima, e quelli scritti dall'utente. */
    val messaggi: List<Messaggio> = emptyList(),
    val quando: Long,
    val gruppo: String? = null,
    /** Quella che un'app mette sopra le sue: «5 messaggi da 2 chat». */
    val riepilogo: Boolean = false,
    /** Il riepilogo vuoto che Android mette da sé sopra le notifiche sciolte di un'app: non l'ha mandato nessuno. */
    val diAndroid: Boolean = false,
    val suonata: Boolean? = null,
    /** È l'app degli SMS del telefono: gli elenchi non possono conoscerle tutte. */
    val sms: Boolean = false,
    /** L'app dice che è sempre la stessa cosa che va avanti: una barra, la musica, o un cambio che non deve suonare di nuovo. */
    val siAggiorna: Boolean = false,
    /** Quella con cui l'app si fa rispondere dalla notifica. */
    val risposta: Notification.Action? = null,
) {
    /** [da] nullo: l'ha scritto l'utente. */
    class Messaggio(val quando: Long, val da: String?, val testo: String?)

    // Mai il contenuto in un registro degli errori.
    override fun toString() = "Arrivata($pacchetto)"
}

private val CONTO_IN_FONDO = Regex("\\s{0,3}\\(\\d+\\s+\\p{L}+\\)\\s*$")

/** `Notification.FLAG_AUTOGROUP_SUMMARY`, che Android usa dalla 7 ma non mostra alle app. */
private const val RAGGRUPPATE_DA_ANDROID = 0x400
private val DA_PERSONE = setOf(Notification.CATEGORY_MESSAGE, Notification.CATEGORY_EMAIL, Notification.CATEGORY_CALL)
private val COSE_CHE_VANNO_AVANTI = setOf(Notification.CATEGORY_PROGRESS, Notification.CATEGORY_TRANSPORT, Notification.CATEGORY_SERVICE)

fun arrivata(contesto: Context, sbn: StatusBarNotification, posto: NotificationListenerService.RankingMap?, dalVivo: Boolean): Arrivata {
    val n = sbn.notification
    val extra = n.extras
    fun testo(nome: String) = extra.getCharSequence(nome)?.toString()?.takeIf { it.isNotBlank() }
    val rango = NotificationListenerService.Ranking().takeIf { posto?.getRanking(sbn.key, it) == true }
    val chat = NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n)
    val messaggi = chat?.messages.orEmpty().map { m ->
        val suo = m.person == null || (m.person?.key != null && m.person?.key == chat?.user?.key)
        val chi = if (suo) null else m.person?.name?.toString().orEmpty()
        Arrivata.Messaggio(m.timestamp, chi, m.text?.toString()?.takeIf { it.isNotBlank() } ?: if (m.dataMimeType?.startsWith("image/") == true) "Foto" else null)
    }
    val titolo = testo(Notification.EXTRA_TITLE_BIG) ?: testo(Notification.EXTRA_TITLE)
    return Arrivata(
        chiave = improntaDellaChiave(sbn.key),
        pacchetto = sbn.packageName,
        app = nomeDellApp(contesto, sbn),
        canale = rango?.channel?.name?.toString(),
        // WhatsApp ci scrive accanto quanti messaggi sono, e il nome cambierebbe a ognuno.
        conversazione = chat?.let { c -> (c.conversationTitle?.toString() ?: messaggi.lastOrNull { it.da != null }?.da ?: titolo)?.replace(CONTO_IN_FONDO, "") },
        mittente = titolo?.takeIf { chat == null && n.category in DA_PERSONE },
        titolo = titolo,
        testo = testo(Notification.EXTRA_BIG_TEXT)
            ?: extra.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.filterNotNull()?.joinToString("\n")?.takeIf { it.isNotBlank() }
            ?: testo(Notification.EXTRA_TEXT),
        messaggi = messaggi,
        quando = sbn.postTime,
        gruppo = sbn.groupKey,
        riepilogo = n.flags and Notification.FLAG_GROUP_SUMMARY != 0,
        diAndroid = n.flags and RAGGRUPPATE_DA_ANDROID != 0,
        suonata = if (dalVivo && rango != null) haSuonato(contesto, n, rango) else null,
        sms = sbn.packageName == appDegliSms(contesto),
        siAggiorna = n.flags and (Notification.FLAG_ONGOING_EVENT or Notification.FLAG_FOREGROUND_SERVICE or Notification.FLAG_ONLY_ALERT_ONCE) != 0 || n.category in COSE_CHE_VANNO_AVANTI ||
            extra.getInt(Notification.EXTRA_PROGRESS_MAX) > 0 || extra.getBoolean(Notification.EXTRA_PROGRESS_INDETERMINATE) || extra.containsKey(Notification.EXTRA_MEDIA_SESSION),
        risposta = risposta(n),
    )
}

/** Quella che l'app chiama «rispondi», o la prima in cui si può scrivere. Una che non si lascia riempire partirebbe vuota. */
private fun risposta(n: Notification): Notification.Action? = n.actions.orEmpty()
    .filter { a -> a.actionIntent != null && a.remoteInputs.orEmpty().any { it.allowFreeFormInput } && !(Build.VERSION.SDK_INT >= 31 && a.actionIntent.isImmutable) }
    .let { buone -> buone.find { Build.VERSION.SDK_INT >= 28 && it.semanticAction == Notification.Action.SEMANTIC_ACTION_REPLY } ?: buone.firstOrNull() }

/** L'app dei messaggi scelta sul telefono. */
fun appDegliSms(contesto: Context): String? = runCatching { Telephony.Sms.getDefaultSmsPackage(contesto) }.getOrNull()

/** L'app che ha mandato la notifica ci mette dentro la sua scheda: vale anche per quelle che Filo non può vedere. */
private fun nomeDellApp(contesto: Context, sbn: StatusBarNotification): String? {
    @Suppress("DEPRECATION")
    val scheda = sbn.notification.extras.get("android.appInfo") as? ApplicationInfo
    val gestore = contesto.packageManager
    return runCatching { (scheda ?: gestore.getApplicationInfo(sbn.packageName, 0)).loadLabel(gestore).toString() }.getOrNull()?.takeIf { it.isNotBlank() && it != sbn.packageName }
}

/** Android non lo dice: si ricava da ciò che guarda lui prima di suonare. */
private fun haSuonato(contesto: Context, n: Notification, rango: NotificationListenerService.Ranking): Boolean? {
    val canale = rango.channel ?: return null
    if (rango.importance == NotificationManager.IMPORTANCE_UNSPECIFIED) return null
    val audio = contesto.getSystemService(AudioManager::class.java)
    val puo = rango.importance >= NotificationManager.IMPORTANCE_DEFAULT && rango.matchesInterruptionFilter() && canale.sound != null &&
        audio.ringerMode == AudioManager.RINGER_MODE_NORMAL && audio.getStreamVolume(AudioManager.STREAM_NOTIFICATION) > 0
    // L'app fa suonare il riepilogo del gruppo al posto suo: di questa da sola non si può dire.
    if (puo && n.groupAlertBehavior == Notification.GROUP_ALERT_SUMMARY && n.group != null) return null
    return puo
}

/** Com'è finita, dal motivo che dà Android. Un gruppo tolto con un gesto porta via le sue: per quelle conta [delGruppo]. */
fun fine(motivo: Int, delGruppo: Int? = null): Fine = when (motivo) {
    NotificationListenerService.REASON_CLICK -> Fine.APERTA
    NotificationListenerService.REASON_CANCEL, NotificationListenerService.REASON_CANCEL_ALL -> Fine.TOLTA
    NotificationListenerService.REASON_APP_CANCEL, NotificationListenerService.REASON_APP_CANCEL_ALL,
    NotificationListenerService.REASON_TIMEOUT, NotificationListenerService.REASON_PACKAGE_CHANGED -> Fine.TOLTA_DALL_APP
    NotificationListenerService.REASON_GROUP_SUMMARY_CANCELED ->
        if (delGruppo == null || delGruppo == motivo) Fine.NON_SI_SA else fine(delGruppo)
    else -> Fine.NON_SI_SA
}
