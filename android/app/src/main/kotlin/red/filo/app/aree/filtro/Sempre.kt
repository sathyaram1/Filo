package red.filo.app.aree.filtro

import android.app.Notification
import android.content.Context
import android.service.notification.StatusBarNotification
import android.telecom.TelecomManager

// Ciò che suona sempre lo riconosce il telefono, senza modello e senza rete. Sta nel codice perché è una promessa.

/** Una promozione che si spaccia per sveglia suona: è lo sbaglio dalla parte giusta. */
private val SEMPRE = setOf(
    Notification.CATEGORY_CALL, "missed_call", Notification.CATEGORY_ALARM, "navigation", "stopwatch", Notification.CATEGORY_REMINDER, Notification.CATEGORY_EVENT,
    Notification.CATEGORY_SYSTEM, "location_sharing",
)
private val DEL_TELEFONO = setOf("android", "com.android.systemui", "com.google.android.gms", "com.android.phone", "com.android.server.telecom")

/** Orologi, telefoni e avvisi di emergenza di ogni marca: il nome del pacchetto lo dice. */
private val PEZZI = listOf("clock", "alarm", "cellbroadcast", "emergency", "dialer", "incallui", "telecom", "safetyhub")

fun passaSempre(contesto: Context, sbn: StatusBarNotification): Boolean {
    val n = sbn.notification
    return !sbn.isClearable || n.category in SEMPRE || n.fullScreenIntent != null || n.extras.getString(Notification.EXTRA_TEMPLATE)?.endsWith("CallStyle") == true ||
        suonaSempre(contesto, sbn.packageName)
}

fun suonaSempre(contesto: Context, pacchetto: String) = pacchetto in DEL_TELEFONO || PEZZI.any { it in pacchetto } ||
    pacchetto == runCatching { contesto.getSystemService(TelecomManager::class.java).defaultDialerPackage }.getOrNull()
