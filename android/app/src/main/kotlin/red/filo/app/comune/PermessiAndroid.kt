package red.filo.app.comune

import android.Manifest
import android.app.AppOpsManager
import android.app.NotificationManager
import android.app.role.RoleManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Process
import android.os.SystemClock
import android.provider.Settings
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts.RequestMultiplePermissions
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.core.net.toUri
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import red.filo.app.comune.contratti.DaAccettare
import red.filo.app.comune.contratti.Dichiarazione
import red.filo.app.comune.contratti.Permessi
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.dichiarazione

/** I nomi che ha per Android, se si dà con un sì e non in una sua pagina: si chiedono insieme. «Cancella tutto» restituisce questi. */
internal fun Permesso.diAndroid(): List<String> = when (this) {
    Permesso.PERSONE -> listOf(Manifest.permission.READ_CONTACTS)
    Permesso.CALENDARIO -> listOf(Manifest.permission.READ_CALENDAR)
    Permesso.FOTOCAMERA -> listOf(Manifest.permission.CAMERA)
    Permesso.MICROFONO -> listOf(Manifest.permission.RECORD_AUDIO)
    // La prima è quella che basta: chi dà solo il punto approssimato ha detto di sì.
    Permesso.POSIZIONE -> listOf(Manifest.permission.ACCESS_COARSE_LOCATION, PUNTO_ESATTO)
    Permesso.FOTO -> when {
        Build.VERSION.SDK_INT >= 34 -> listOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO, SOLO_ALCUNE)
        Build.VERSION.SDK_INT == 33 -> listOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO)
        else -> listOf(Manifest.permission.READ_EXTERNAL_STORAGE)
    }
    Permesso.FOTO_E_FILE -> if (Build.VERSION.SDK_INT < 30) listOf(Manifest.permission.READ_EXTERNAL_STORAGE) else emptyList()
    Permesso.AVVISI -> if (Build.VERSION.SDK_INT >= 33) listOf(Manifest.permission.POST_NOTIFICATIONS) else emptyList()
    else -> emptyList()
}

/** Quello che resta dato quando si scelgono solo alcune foto: da solo non è il permesso intero. */
private const val SOLO_ALCUNE = "android.permission.READ_MEDIA_VISUAL_USER_SELECTED"
private const val PUNTO_ESATTO = Manifest.permission.ACCESS_FINE_LOCATION

/** Se il manifesto di questa edizione lo chiede. */
internal fun Context.dichiara(nome: String): Boolean =
    nome in packageManager.getPackageInfo(packageName, PackageManager.GET_PERMISSIONS).requestedPermissions.orEmpty()

/** I permessi veri. Un'attività li può chiedere dopo [collega]: senza nessuna aperta, [chiedi] dà lo stato e basta. */
class PermessiAndroid(private val contesto: Context, private val componenti: Componenti) : Permessi {
    private class Finestra(val attivita: ComponentActivity, val permesso: ActivityResultLauncher<Array<String>>, val pagina: ActivityResultLauncher<Intent>)

    private val chiesti = contesto.getSharedPreferences("permessi_chiesti", Context.MODE_PRIVATE)
    private val unoAllaVolta = Mutex()

    /** Una sopra l'altra: chiusa la barra sopra un'altra app, la finestra di Filo rimasta sotto può ancora chiedere. */
    private val finestre = ArrayDeque<Finestra>()
    private val finestra get() = finestre.lastOrNull()
    private var risposta: CompletableDeferred<Unit>? = null

    /** Da `onCreate`. Se Android rifà l'attività mentre si aspetta (il telefono che gira), la risposta arriva alla nuova. */
    fun collega(attivita: ComponentActivity) {
        val nuova = Finestra(
            attivita,
            attivita.registerForActivityResult(RequestMultiplePermissions()) { risposta?.complete(Unit) },
            attivita.registerForActivityResult(StartActivityForResult()) { risposta?.complete(Unit) },
        )
        finestre += nuova
        attivita.lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onDestroy(owner: LifecycleOwner) {
                val davanti = finestra === nuova
                finestre -= nuova
                if (davanti && !attivita.isChangingConfigurations) {
                    risposta?.complete(Unit)
                    daDire.value?.rispondi?.invoke(false)
                }
            }
        })
    }

    override fun esiste(permesso: Permesso): Boolean = when (permesso) {
        Permesso.FOTO_E_FILE -> contesto.dichiara(Manifest.permission.MANAGE_EXTERNAL_STORAGE)
        Permesso.INSTALLARE -> contesto.dichiara(Manifest.permission.REQUEST_INSTALL_PACKAGES)
        else -> permesso.diAndroid().firstOrNull()?.let(contesto::dichiara) ?: true
    }

    override val daDire = MutableStateFlow<DaAccettare?>(null)

    override suspend fun accetta(dichiarazione: Dichiarazione): Boolean = withContext(Dispatchers.Main.immediate) { unoAllaVolta.withLock { haAccettato(dichiarazione) } }

    private suspend fun haAccettato(dichiarazione: Dichiarazione): Boolean {
        if (finestra == null) return false
        val risposta = CompletableDeferred<Boolean>()
        daDire.value = DaAccettare(dichiarazione) { risposta.complete(it) }
        return try {
            risposta.await()
        } finally {
            daDire.value = null
        }
    }

    override fun stato(permesso: Permesso): StatoPermesso = when {
        dato(permesso) -> StatoPermesso.DATO
        SOLO_ALCUNE in permesso.diAndroid() && haDaAndroid(SOLO_ALCUNE) -> StatoPermesso.IN_PARTE
        chiesti.getBoolean(permesso.name, false) -> StatoPermesso.NEGATO
        // Chi ha già aperto tutti i file ha aperto anche le foto, se su quelle non ha risposto altro.
        permesso == Permesso.FOTO && dato(Permesso.FOTO_E_FILE) -> StatoPermesso.DATO
        else -> StatoPermesso.MAI_CHIESTO
    }

    override suspend fun chiedi(permesso: Permesso): StatoPermesso = withContext(Dispatchers.Main.immediate) {
        unoAllaVolta.withLock {
            if (!dato(permesso) && finestra == null) return@withLock stato(permesso)
            // «Non ora» non è il no di Android: non si segna, e la prossima volta si può chiedere da capo.
            val daDire = permesso.dichiarazione?.takeIf { stato(permesso) !in listOf(StatoPermesso.DATO, StatoPermesso.IN_PARTE) }
            if (daDire != null && !haAccettato(daDire.copy(testo = listOfNotNull(daDire.testo, permesso.guida?.let { "$it." }).joinToString("\n\n")))) {
                permesso.componente?.let(componenti::spegni)
                return@withLock StatoPermesso.MAI_CHIESTO
            }
            permesso.componente?.let(componenti::accendi)
            if (stato(permesso) == StatoPermesso.DATO) return@withLock StatoPermesso.DATO
            val giaChiesto = stato(permesso) == StatoPermesso.NEGATO
            val nomi = permesso.diAndroid()
            val nome = nomi.firstOrNull()
            if (nome != null) {
                val spiega = finestra?.attivita?.shouldShowRequestPermissionRationale(nome) == true
                aspetta { it.permesso.launch(nomi.toTypedArray()) }
                // Dopo due no Android non mostra più niente e risponde subito: resta la pagina dell'app.
                val muto = giaChiesto && !spiega && finestra?.attivita?.shouldShowRequestPermissionRationale(nome) == false
                // Chi ha dato solo alcune foto ha risposto.
                if (!dato(permesso) && muto && stato(permesso) != StatoPermesso.IN_PARTE) apri(listOf(paginaDiFilo()), "Apri Autorizzazioni e accendi ciò che serve")
            } else {
                val inizio = SystemClock.elapsedRealtime()
                apri(pagine(permesso), permesso.guida)
                // Dopo qualche no Android rifiuta il ruolo da sé, senza mostrare la domanda: nessuno risponde così in fretta.
                val muto = (permesso == Permesso.CASA || permesso == Permesso.LINK) && SystemClock.elapsedRealtime() - inizio < RISPOSTA_DI_UN_DITO
                if (muto && !dato(permesso)) apri(pagine(permesso).takeLast(1), permesso.guida)
            }
            chiesti.edit { putBoolean(permesso.name, true) }
            // Anche se era già acceso da prima: senza il permesso non deve restare.
            if (!dato(permesso)) permesso.componente?.let(componenti::spegni)
            stato(permesso)
        }
    }

    private suspend fun aspetta(lancia: (Finestra) -> Unit) {
        val qui = finestra ?: return
        val attesa = CompletableDeferred<Unit>().also { risposta = it }
        try {
            lancia(qui)
            attesa.await()
        } finally {
            risposta = null
        }
    }

    /** La prima pagina che questo telefono ha: non tutti le hanno tutte. */
    private suspend fun apri(pagine: List<Intent>, guida: String?) {
        for (pagina in pagine + paginaDiFilo()) {
            try {
                aspetta {
                    it.pagina.launch(pagina)
                    if (guida != null) Toast.makeText(contesto, guida, Toast.LENGTH_LONG).show()
                }
                return
            } catch (_: ActivityNotFoundException) {
                continue
            }
        }
    }

    private fun haDaAndroid(nome: String) = ContextCompat.checkSelfPermission(contesto, nome) == PackageManager.PERMISSION_GRANTED

    private fun dato(permesso: Permesso): Boolean {
        permesso.diAndroid().ifEmpty { null }?.let { nomi -> return (nomi - SOLO_ALCUNE - PUNTO_ESATTO).all(::haDaAndroid) }
        return when (permesso) {
            Permesso.AVVISI -> NotificationManagerCompat.from(contesto).areNotificationsEnabled()
            // Finché la memoria non è montata, Android qui lancia invece di dire di no.
            Permesso.FOTO_E_FILE -> Build.VERSION.SDK_INT >= 30 && runCatching { Environment.isExternalStorageManager() }.getOrDefault(false)
            Permesso.USO_DELLE_APP -> usoConcesso()
            Permesso.NOTIFICHE -> contesto.packageName in NotificationManagerCompat.getEnabledListenerPackages(contesto)
            Permesso.NON_DISTURBARE -> contesto.getSystemService(NotificationManager::class.java).isNotificationPolicyAccessGranted
            Permesso.INSTALLARE -> contesto.packageManager.canRequestPackageInstalls()
            Permesso.CASA -> ruolo(CASA) ?: (casaDiAdesso() == contesto.packageName)
            Permesso.LINK -> ruolo(LINK) ?: (chiApreILink() == contesto.packageName)
            Permesso.ASSISTENTE -> ruolo(ASSISTENTE) ?: (Settings.Secure.getString(contesto.contentResolver, "assistant")?.startsWith("${contesto.packageName}/") == true)
            else -> false
        }
    }

    @Suppress("DEPRECATION") // Il nome nuovo c'è dall'API 29, e qui si parte dalla 26.
    private fun usoConcesso(): Boolean {
        val stato = contesto.getSystemService(AppOpsManager::class.java)
            .checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), contesto.packageName)
        return stato == AppOpsManager.MODE_ALLOWED
    }

    private fun ruolo(nome: String): Boolean? =
        if (Build.VERSION.SDK_INT < 29) null else contesto.getSystemService(RoleManager::class.java).isRoleHeld(nome)

    private fun casaDiAdesso(): String? = contesto.packageManager
        .resolveActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName

    private fun chiApreILink(): String? = contesto.packageManager
        .resolveActivity(Intent(Intent.ACTION_VIEW, "https://".toUri()).addCategory(Intent.CATEGORY_BROWSABLE), PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName

    private fun paginaDiFilo() = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, filo())
    private fun filo(): Uri = "package:${contesto.packageName}".toUri()

    private fun pagine(permesso: Permesso): List<Intent> = when (permesso) {
        Permesso.USO_DELLE_APP -> listOf(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, filo()), Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
        Permesso.NOTIFICHE -> listOf(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        Permesso.NON_DISTURBARE -> listOf(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS))
        Permesso.INSTALLARE -> listOf(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, filo()))
        Permesso.AVVISI -> listOf(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, contesto.packageName))
        Permesso.FOTO_E_FILE ->
            if (Build.VERSION.SDK_INT < 30) emptyList() else listOf(Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, filo()))
        Permesso.CASA -> domandaDelRuolo(CASA) + Intent(Settings.ACTION_HOME_SETTINGS)
        Permesso.LINK -> domandaDelRuolo(LINK) + Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS)
        // Il ruolo dell'assistente Android non lo fa chiedere a un'app: si sceglie solo nella sua pagina.
        Permesso.ASSISTENTE -> listOf(Intent(Settings.ACTION_VOICE_INPUT_SETTINGS), Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS))
        else -> emptyList()
    }

    private fun domandaDelRuolo(nome: String): List<Intent> {
        if (Build.VERSION.SDK_INT < 29) return emptyList()
        val ruoli = contesto.getSystemService(RoleManager::class.java)
        return if (ruoli.isRoleAvailable(nome)) listOf(ruoli.createRequestRoleIntent(nome)) else emptyList()
    }

    private companion object {
        const val RISPOSTA_DI_UN_DITO = 600L

        // RoleManager.ROLE_HOME, ROLE_BROWSER e ROLE_ASSISTANT, che prima dell'API 29 non ci sono.
        const val CASA = "android.app.role.HOME"
        const val LINK = "android.app.role.BROWSER"
        const val ASSISTENTE = "android.app.role.ASSISTANT"
    }
}
