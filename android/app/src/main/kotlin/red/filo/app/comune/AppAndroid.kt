package red.filo.app.comune

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.content.pm.LauncherActivityInfo
import android.content.pm.LauncherApps
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.UserHandle
import android.os.UserManager
import android.provider.MediaStore
import android.provider.Settings
import android.provider.Telephony
import android.telecom.TelecomManager
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import red.filo.app.comune.componenti.Icone
import red.filo.app.comune.contratti.AppDelTelefono
import red.filo.app.comune.contratti.AppInstallata
import red.filo.app.comune.contratti.EsitoApertura
import red.filo.app.comune.contratti.Scorciatoia

/** Le app vere, di ogni profilo che Android fa vedere. Quelle dello spazio privato no, e resta così: chi ce le mette le vuole nascoste. */
class AppAndroid(private val contesto: Context, ambito: CoroutineScope) : AppDelTelefono {
    private val lanciatore = contesto.getSystemService(LauncherApps::class.java)
    private val profili = contesto.getSystemService(UserManager::class.java)
    private val io = Process.myUserHandle()

    override val tutte = MutableStateFlow<List<AppInstallata>?>(null)
    override val aperte = MutableSharedFlow<AppInstallata>(extraBufferCapacity = 16, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    /** Un aggiornamento manda più avvisi di fila: una rilettura sola li copre tutti. */
    private val daRileggere = Channel<Unit>(Channel.CONFLATED)

    init {
        val filo = Handler(Looper.getMainLooper())
        lanciatore.registerCallback(Avvisi(), filo)
        val altri = IntentFilter().apply {
            addAction(Intent.ACTION_MANAGED_PROFILE_ADDED)
            addAction(Intent.ACTION_MANAGED_PROFILE_REMOVED)
            addAction(Intent.ACTION_MANAGED_PROFILE_AVAILABLE)
            addAction(Intent.ACTION_MANAGED_PROFILE_UNAVAILABLE)
            // I nomi delle app seguono la lingua.
            addAction(Intent.ACTION_LOCALE_CHANGED)
        }
        val ascolto = object : BroadcastReceiver() {
            override fun onReceive(contesto: Context, intent: Intent) { daRileggere.trySend(Unit) }
        }
        ContextCompat.registerReceiver(contesto, ascolto, altri, ContextCompat.RECEIVER_NOT_EXPORTED)
        ambito.launch(Dispatchers.IO) {
            tutte.value = leggi()
            for (avviso in daRileggere) tutte.value = leggi()
        }
    }

    private fun leggi(): List<AppInstallata> {
        val case = contesto.packageManager.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DISABLED_COMPONENTS)
            // Sotto zero ci sono i ripieghi di Android, come quello dentro le Impostazioni: quella non è una casa.
            .filter { it.priority >= 0 }.map { it.activityInfo.packageName }.toSet()
        return lanciatore.profiles.flatMap { utente ->
            val profilo = utente.takeIf { it != io }?.let(profili::getSerialNumberForUser)
            val lavoro = profilo != null && diLavoro(utente)
            val riposo = profilo != null && profili.isQuietModeEnabled(utente)
            // Un profilo che se ne va mentre lo si legge non deve portarsi via gli altri.
            runCatching { lanciatore.getActivityList(null, utente) }.getOrDefault(emptyList())
                .filter { it.componentName.packageName != contesto.packageName }
                .map { it.app(profilo, lavoro, riposo, it.componentName.packageName in case) }
        }
    }

    private fun LauncherActivityInfo.app(profilo: Long?, lavoro: Boolean, riposo: Boolean, casa: Boolean) = AppInstallata(
        pacchetto = componentName.packageName,
        attivita = componentName.className,
        nome = label?.toString()?.trim().orEmpty().ifEmpty { componentName.packageName },
        profilo = profilo,
        lavoro = lavoro,
        spenta = riposo || applicationInfo.flags and ApplicationInfo.FLAG_SUSPENDED != 0,
        siDisinstalla = applicationInfo.flags and ApplicationInfo.FLAG_SYSTEM == 0,
        altraCasa = casa,
    )

    /** Prima di Android 15 non si distingue da un profilo di copie, che è molto più raro. */
    private fun diLavoro(utente: UserHandle) =
        Build.VERSION.SDK_INT < 35 || runCatching { lanciatore.getLauncherUserInfo(utente)?.userType }.getOrNull().let { it == null || it == UserManager.USER_TYPE_PROFILE_MANAGED }

    override fun apri(app: AppInstallata): EsitoApertura {
        val utente = utente(app.profilo) ?: return EsitoApertura.NON_SI_APRE
        if (app.profilo != null && profili.isQuietModeEnabled(utente)) return riaccendi(utente)
        // Un'app sospesa si avvia lo stesso: è Android a dire da chi è bloccata.
        val partita = runCatching { lanciatore.startMainActivity(ComponentName(app.pacchetto, app.attivita), utente, null, null) }.isSuccess
        if (partita) aperte.tryEmit(app)
        return if (partita) EsitoApertura.APERTA else EsitoApertura.NON_SI_APRE
    }

    override fun segnaAperta(pacchetto: String) {
        tutte.value?.find { it.pacchetto == pacchetto && it.profilo == null }?.let(aperte::tryEmit)
    }

    private fun riaccendi(utente: UserHandle): EsitoApertura {
        // Solo la casa del telefono può chiederlo: a tutti gli altri Android risponde con un'eccezione.
        if (Build.VERSION.SDK_INT >= 28 && runCatching { profili.requestQuietModeEnabled(false, utente) }.isSuccess) return EsitoApertura.SI_RIACCENDE
        val pagine = listOf(Intent("android.settings.MANAGED_PROFILE_SETTINGS"), Intent(Settings.ACTION_SETTINGS))
        return if (pagine.any(::avvia)) EsitoApertura.SI_RIACCENDE_DALLE_IMPOSTAZIONI else EsitoApertura.NON_SI_APRE
    }

    override suspend fun scorciatoie(app: AppInstallata): List<Scorciatoia> = withContext(Dispatchers.IO) {
        val utente = utente(app.profilo) ?: return@withContext emptyList()
        runCatching {
            if (!lanciatore.hasShortcutHostPermission()) return@runCatching emptyList()
            val domanda = LauncherApps.ShortcutQuery().setPackage(app.pacchetto).setQueryFlags(LauncherApps.ShortcutQuery.FLAG_MATCH_DYNAMIC or LauncherApps.ShortcutQuery.FLAG_MATCH_MANIFEST)
            lanciatore.getShortcuts(domanda, utente).orEmpty()
                .filter { it.isEnabled && (it.activity == null || it.activity?.className == app.attivita) }
                .sortedWith(compareBy({ !it.isDeclaredInManifest }, { it.rank }))
                .mapNotNull { s -> s.shortLabel?.toString()?.trim()?.takeIf { it.isNotEmpty() }?.let { Scorciatoia(s.id, it, app.pacchetto, app.profilo) } }
                .take(SCORCIATOIE)
        }.getOrDefault(emptyList())
    }

    override fun apri(scorciatoia: Scorciatoia): Boolean {
        val utente = utente(scorciatoia.profilo) ?: return false
        val partita = runCatching { lanciatore.startShortcut(scorciatoia.pacchetto, scorciatoia.id, null, null, utente) }.isSuccess
        if (partita) tutte.value?.find { it.pacchetto == scorciatoia.pacchetto && it.profilo == scorciatoia.profilo }?.let(aperte::tryEmit)
        return partita
    }

    override fun informazioni(app: AppInstallata) {
        utente(app.profilo)?.let { runCatching { lanciatore.startAppDetailsActivity(ComponentName(app.pacchetto, app.attivita), it, null, null) } }
    }

    override fun disinstalla(app: AppInstallata) {
        avvia(Intent(Intent.ACTION_DELETE, "package:${app.pacchetto}".toUri()).putExtra(Intent.EXTRA_USER, utente(app.profilo) ?: return))
    }

    override suspend fun diTutti(): List<String> = withContext(Dispatchers.IO) {
        fun categoria(nome: String) = chiFa(Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, nome))
        listOfNotNull(
            contesto.getSystemService(TelecomManager::class.java)?.defaultDialerPackage ?: chiFa(Intent(Intent.ACTION_DIAL)),
            Telephony.Sms.getDefaultSmsPackage(contesto) ?: categoria(Intent.CATEGORY_APP_MESSAGING),
            chiFa(Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA)),
            chiFa(Intent(Intent.ACTION_VIEW, "https://filo.red".toUri()).addCategory(Intent.CATEGORY_BROWSABLE)),
            categoria(Intent.CATEGORY_APP_EMAIL),
            categoria(Intent.CATEGORY_APP_MAPS),
            categoria(Intent.CATEGORY_APP_GALLERY),
            categoria(Intent.CATEGORY_APP_CALENDAR),
            chiFa(Intent(Settings.ACTION_SETTINGS)),
        ).distinct()
    }

    /** Quella scelta dall'utente, o la prima: senza una scelta Android risponde con la sua finestra «Apri con». */
    private fun chiFa(intent: Intent): String? = contesto.packageManager.run {
        val scelta = resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName
        if (scelta != null && scelta != "android") scelta else queryIntentActivities(intent, 0).map { it.activityInfo.packageName }.firstOrNull { it != contesto.packageName }
    }

    private fun utente(profilo: Long?): UserHandle? = if (profilo == null) io else profili.getUserForSerialNumber(profilo)
    private fun avvia(intent: Intent) = runCatching { contesto.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess

    private inner class Avvisi : LauncherApps.Callback() {
        private fun rileggi() { daRileggere.trySend(Unit) }

        private fun cambiata(pacchetto: String) {
            Icone.dimentica(pacchetto)
            rileggi()
        }

        override fun onPackageAdded(pacchetto: String, utente: UserHandle) = cambiata(pacchetto)
        override fun onPackageChanged(pacchetto: String, utente: UserHandle) = cambiata(pacchetto)
        override fun onPackageRemoved(pacchetto: String, utente: UserHandle) = rileggi()
        override fun onPackagesAvailable(pacchetti: Array<out String>, utente: UserHandle, sostituiti: Boolean) = rileggi()
        override fun onPackagesUnavailable(pacchetti: Array<out String>, utente: UserHandle, sostituiti: Boolean) = rileggi()
        override fun onPackagesSuspended(pacchetti: Array<out String>, utente: UserHandle) = rileggi()
        override fun onPackagesUnsuspended(pacchetti: Array<out String>, utente: UserHandle) = rileggi()
    }

    private companion object {
        /** Quante ne mostrano le case di Android: di più, e le voci di Filo finirebbero fuori dallo schermo. */
        const val SCORCIATOIE = 4
    }
}
