package red.filo.app.aree.ricerca

import android.content.ComponentName
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.LauncherActivityInfo
import android.content.pm.LauncherApps
import android.content.pm.LauncherApps.ShortcutQuery
import android.content.pm.ShortcutInfo
import android.os.Build
import android.os.Handler
import android.os.Process
import kotlin.math.exp
import kotlinx.coroutines.flow.first
import red.filo.app.comune.archivio.TabellaNotifiche
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Icona
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca

const val UN_GIORNO = 24 * 60 * 60 * 1000L

/** Ciò che Android dice delle altre app. Le scorciatoie le fa leggere solo alla casa del telefono: prima, qui non ce ne sono. */
class AppDelTelefono(private val contesto: Context) {
    private val android = contesto.getSystemService(LauncherApps::class.java)
    private val io = Process.myUserHandle()

    /** Filo no: chi la cerca da qui dentro c'è già. */
    fun tutte(): List<LauncherActivityInfo> =
        runCatching { android.getActivityList(null, io) }.getOrDefault(emptyList()).filter { it.applicationInfo.packageName != contesto.packageName }

    fun scorciatoie(pacchetto: String? = null): List<ShortcutInfo> {
        val dirette = ShortcutQuery.FLAG_MATCH_DYNAMIC or ShortcutQuery.FLAG_MATCH_MANIFEST or ShortcutQuery.FLAG_MATCH_PINNED
        // Quelle che un'app ha già tolto e Android ricorda per le notifiche: sono le chat di qualche giorno fa.
        val ricordate = if (Build.VERSION.SDK_INT >= 30) ShortcutQuery.FLAG_MATCH_CACHED else 0
        return chiedi(pacchetto, dirette or ricordate) ?: chiedi(pacchetto, dirette) ?: emptyList()
    }

    private fun chiedi(pacchetto: String?, quali: Int): List<ShortcutInfo>? = runCatching {
        if (!android.hasShortcutHostPermission()) return emptyList()
        android.getShortcuts(ShortcutQuery().setPackage(pacchetto).setQueryFlags(quali), io).orEmpty().filter { it.isEnabled && it.scritta.isNotBlank() }
    }.getOrNull()

    /** Se Filo è la casa: solo allora Android dà e apre le scorciatoie. */
    fun casa() = runCatching { android.hasShortcutHostPermission() }.getOrDefault(false)

    /** Falso per quelle arrivate col telefono: Android non le toglie. */
    fun siDisinstalla(pacchetto: String) = runCatching { android.getApplicationInfo(pacchetto, 0, io).flags and ApplicationInfo.FLAG_SYSTEM == 0 }.getOrDefault(false)

    fun informazioni(app: Apertura.App) = runCatching { android.startAppDetailsActivity(ComponentName(app.pacchetto, app.attivita), io, null, null) }.isSuccess

    /** La sua schermata di partenza, nulla se non c'è più. */
    fun principale(pacchetto: String): Apertura.App? =
        runCatching { android.getActivityList(pacchetto, io).firstOrNull()?.componentName }.getOrNull()?.let { Apertura.App(it.packageName, it.className) }

    fun apri(app: Apertura.App): Boolean = runCatching { android.startMainActivity(ComponentName(app.pacchetto, app.attivita), io, null, null) }.isSuccess

    /** Falso se la scorciatoia non c'è più, o se Filo non è la casa. */
    fun apri(scorciatoia: Apertura.Scorciatoia): Boolean =
        runCatching { android.startShortcut(scorciatoia.pacchetto, scorciatoia.id, null, null, io) }.isSuccess

    fun ascolta(chiamata: LauncherApps.Callback) = android.registerCallback(chiamata, Handler(contesto.mainLooper))
}

val ShortcutInfo.scritta: String get() = (shortLabel?.takeIf { it.isNotBlank() } ?: longLabel ?: "").toString()

/** Una chat: lo dice la sua app, o lo si capisce perché Android la tiene per le notifiche. */
private val ShortcutInfo.conversazione: Boolean
    get() = CONVERSAZIONE in categories.orEmpty() || (Build.VERSION.SDK_INT >= 30 && isCached) || (Build.VERSION.SDK_INT >= 29 && isDynamic && locusId != null)

/** `ShortcutInfo.SHORTCUT_CATEGORY_CONVERSATION`, che nelle versioni vecchie di Android non c'è. */
private const val CONVERSAZIONE = "android.shortcut.conversation"

class FonteApp(private val telefono: AppDelTelefono) : FonteDiRicerca {
    override val nome = NOME

    override suspend fun aggiorna(tabella: TabellaDiRicerca) = tabella.scrivi(NOME, telefono.tutte().map {
        val (pacchetto, attivita) = it.componentName.run { packageName to className }
        VoceDiRicerca(NOME, "$pacchetto/$attivita", TipoDiVoce.APP, it.label.toString(), icona = Icona.App(pacchetto, attivita), apri = Apertura.App(pacchetto, attivita))
    }.distinctBy { it.chiave })

    companion object {
        const val NOME = "app"
    }
}

class FonteScorciatoie(private val telefono: AppDelTelefono) : FonteDiRicerca {
    override val nome = NOME

    companion object {
        const val NOME = "scorciatoie"
    }

    override suspend fun aggiorna(tabella: TabellaDiRicerca) {
        val nomi = telefono.tutte().associate { it.applicationInfo.packageName to it.label.toString() }
        tabella.scrivi(nome, telefono.scorciatoie().filter { !it.conversazione && it.`package` in nomi }.map {
            VoceDiRicerca(
                nome, "${it.`package`}/${it.id}", TipoDiVoce.APP, it.scritta, nomi[it.`package`], Icona.App(it.`package`), apri = Apertura.Scorciatoia(it.`package`, it.id),
            )
        }.distinctBy { it.chiave })
    }
}

/**
 * Le chat recenti: dalle scorciatoie di conversazione, e dalle notifiche registrate per quelle che lì non ci sono. Delle
 * notifiche entra solo il nome della chat, mai il testo, e niente da quelle coperte.
 */
class FonteChat(private val telefono: AppDelTelefono, private val notifiche: () -> TabellaNotifiche, private val adesso: () -> Long = System::currentTimeMillis) : FonteDiRicerca {
    override val nome = NOME

    override suspend fun aggiorna(tabella: TabellaDiRicerca) {
        val app = telefono.tutte().associateBy { it.applicationInfo.packageName }
        val arrivate = notifiche().fra(adesso() - GIORNI * UN_GIORNO, Long.MAX_VALUE).first().filter { !it.coperta && it.pacchetto in app }
            .mapNotNull { n -> (n.conversazione ?: n.mittente)?.takeIf { it.isNotBlank() }?.let { Triple(n.pacchetto, it, n.quando) } }
            .groupBy { chiave(it.first, it.second) }.mapValues { (_, tutte) -> tutte.maxBy { it.third } }
        // La chiave è il nome e non l'id: la stessa chat resta lei quando passa dalle notifiche alle scorciatoie, e con lei
        // ciò che Filo ha imparato. Due chat con lo stesso nome tengono anche l'id.
        val scorciatoie = telefono.scorciatoie().filter { it.conversazione && it.`package` in app }.groupBy { chiave(it.`package`, it.scritta) }
        val dalleApp = scorciatoie.flatMap { (chiave, uguali) ->
            uguali.map { s ->
                val quando = maxOf(arrivate[chiave]?.third ?: 0, s.lastChangedTimestamp)
                voce(if (uguali.size == 1) chiave else "$chiave#${s.id}", s.scritta, app.getValue(s.`package`), quando, Apertura.Scorciatoia(s.`package`, s.id))
            }
        }
        val dalleNotifiche = (arrivate - scorciatoie.keys).map { (chiave, n) ->
            val casa = app.getValue(n.first)
            voce(chiave, n.second, casa, n.third, Apertura.App(n.first, casa.componentName.className))
        }
        tabella.scrivi(NOME, dalleApp + dalleNotifiche)
    }

    private fun chiave(pacchetto: String, chat: String) = "$pacchetto/${normalizza(chat)}"

    private fun voce(chiave: String, chat: String, app: LauncherActivityInfo, quando: Long, apri: Apertura) = VoceDiRicerca(
        NOME, chiave, TipoDiVoce.CHAT, chat, app.label.toString(), Icona.App(app.applicationInfo.packageName),
        peso = exp(-(adesso() - quando).coerceAtLeast(0) / (7.0 * UN_GIORNO)), apri = apri,
    )

    companion object {
        const val NOME = "chat"
        private const val GIORNI = 60
    }
}
