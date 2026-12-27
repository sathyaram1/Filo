package red.filo.app.aree.dati

import android.Manifest
import android.app.NotificationManager
import android.app.job.JobScheduler
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import java.io.File
import java.io.FileOutputStream
import java.nio.file.Files
import java.security.KeyStore
import org.json.JSONObject
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Componente
import red.filo.app.comune.ComponentiAndroid
import red.filo.app.comune.Servizi

/**
 * «Cancella tutto». Al sì resta scritto un segno e Filo riparte: si svuota alla partenza, prima che qualcosa apra un file,
 * così non c'è niente che riscriva mentre si toglie. Il segno va via per ultimo: spento a metà, riprende da lì.
 */
internal object Cancellazione {
    /** Com'è andata, per la schermata della fine. [copia]: il nome della copia rimasta sul telefono. */
    class Esito(val errori: List<String>, val copia: String?) {
        val intera get() = errori.isEmpty()
    }

    /** Nullo se a questa partenza non c'era niente da cancellare. */
    @Volatile
    var esito: Esito? = null

    /** Le prove non possono chiudere il processo in cui girano. */
    @Volatile
    var riparti: (Context) -> Unit = ::ripartiDavvero

    private fun segno(contesto: Context) = File(contesto.dataDir, "cancella-tutto")

    fun conferma(servizi: Servizi, copia: String?) {
        FileOutputStream(segno(servizi.contesto)).use {
            it.write(JSONObject().put("copia", copia).toString().toByteArray())
            it.fd.sync()
        }
        riparti(servizi.contesto)
    }

    /** Da `FiloApp`, prima di ogni altra cosa. */
    fun completa(contesto: Context) {
        val segno = segno(contesto)
        if (!segno.exists()) return
        val copia = runCatching { JSONObject(segno.readText()).optString("copia").ifEmpty { null } }.getOrNull()
        val passi = listOf<() -> Unit>(
            // Prima l'ascolto: le notifiche ancora nella tendina rientrerebbero nell'archivio vuoto. Il tasto casa resta,
            // o il telefono si troverebbe senza.
            { ComponentiAndroid(contesto).run { Componente.entries.filter { it != Componente.CASA }.forEach(::spegni) } },
            { contesto.getSystemService(JobScheduler::class.java)?.cancelAll() },
            {
                contesto.getSystemService(NotificationManager::class.java)?.run {
                    cancelAll()
                    notificationChannels.forEach { deleteNotificationChannel(it.id) }
                }
            },
            { contesto.contentResolver.run { persistedUriPermissions.toList().forEach { releasePersistableUriPermission(it.uri, it.permessi()) } } },
            ::togliChiaviDiAndroid,
            { togliPermessi(contesto) },
            { contesto.dataDir.svuota(segno) },
            { contesto.createDeviceProtectedStorageContext().dataDir.svuota(segno) },
            { (contesto.getExternalFilesDirs(null) + contesto.externalCacheDirs).filterNotNull().forEach { it.svuota(segno) } },
        )
        // Ognuno per sé: uno che non va non deve lasciare al loro posto i dati degli altri, né fermare la casa.
        val errori = passi.mapNotNull { passo -> runCatching(passo).exceptionOrNull()?.let { Log.w("Filo", "Cancella tutto", it); it.toString() } }
        esito = Esito(errori.ifEmpty { if (segno.delete()) errori else listOf("Resta il segno") }, copia)
    }

    private fun android.content.UriPermission.permessi() =
        (if (isReadPermission) Intent.FLAG_GRANT_READ_URI_PERMISSION else 0) or (if (isWritePermission) Intent.FLAG_GRANT_WRITE_URI_PERMISSION else 0)

    private fun togliChiaviDiAndroid() {
        val chiavi = runCatching { KeyStore.getInstance("AndroidKeyStore").apply { load(null) } }.getOrNull() ?: return
        chiavi.aliases().toList().forEach(chiavi::deleteEntry)
    }

    /** Android li toglie quando l'app si chiude, e solo da 13 in poi. Gli altri si tolgono dalle sue pagine. */
    private fun togliPermessi(contesto: Context) {
        if (Build.VERSION.SDK_INT < 33) return
        val dati = listOf(Manifest.permission.READ_CONTACTS, Manifest.permission.READ_CALENDAR, Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS)
            .filter { contesto.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }
        if (dati.isNotEmpty()) contesto.revokeSelfPermissionsOnKill(dati)
    }

    /** Lancia se qualcosa resta: il resto della cartella va via lo stesso. */
    private fun File.svuota(segno: File) {
        // `lib` è il programma, non i dati.
        val restano = listFiles().orEmpty().filter { it.name != "lib" && it != segno && !it.via() }
        check(restano.isEmpty()) { "Restano: ${restano.joinToString { it.name }}" }
    }

    /** Un collegamento si toglie senza entrarci. */
    private fun File.via(): Boolean {
        if (isDirectory && !Files.isSymbolicLink(toPath())) listFiles().orEmpty().forEach { it.via() }
        return delete()
    }

    private fun ripartiDavvero(contesto: Context) {
        contesto.startActivity(Intent.makeRestartActivityTask(ComponentName(contesto, AttivitaPrincipale::class.java)))
        Runtime.getRuntime().exit(0)
    }
}
