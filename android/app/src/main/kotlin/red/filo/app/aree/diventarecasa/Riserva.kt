package red.filo.app.aree.diventarecasa

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build

/**
 * Quando la casa si è chiusa da sola, e se al suo posto va quella di riserva. Gira prima di tutto il resto e deve reggere
 * quando il resto è rotto: usa un file suo e niente dell'app. Se il file non si legge, vale «mai chiusa».
 */
class Riserva(private val contesto: Context, private val adesso: () -> Long = System::currentTimeMillis) {
    /** [testo]: cosa è successo, per chi costruisce Filo. Senza il messaggio dell'errore, che può avere dentro dati dell'utente. */
    data class Chiusura(val quando: Long, val testo: String)

    // Nello spazio che si legge anche prima del codice di sblocco: come casa, Filo parte già lì.
    private val file = contesto.createDeviceProtectedStorageContext().getSharedPreferences("riserva", Context.MODE_PRIVATE)

    /** Decisa una volta, da [allAvvio]. */
    var accesa = false
        private set

    /** Da qui in poi una chiusura si conta. Prima di ogni altra cosa dell'app, o le rotture dell'avvio non si vedrebbero. */
    fun ascolta() {
        val diPrima = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { filo, errore ->
            runCatching { siRompe(errore) }
            diPrima?.uncaughtException(filo, errore)
        }
    }

    internal fun siRompe(errore: Throwable) = segna(adesso(), racconto(errore))

    fun allAvvio() {
        accesa = runCatching {
            segnaIBlocchi()
            // Una versione nuova può portare la correzione: si riprova da sé solo con quella.
            if (file.getBoolean(ACCESA, false) && file.getLong(VERSIONE, 0) != versione()) spegni()
            file.getBoolean(ACCESA, false)
        }.getOrDefault(false)
    }

    /** Due chiusure in un minuto la accendono. Dopo «Riprova Filo» ne basta una: due lampeggi in più non dicono niente di nuovo. */
    private fun segna(quando: Long, testo: String) {
        val prima = file.getLong(ULTIMA, 0)
        val serve = file.getBoolean(IN_PROVA, false) || prima != 0L && kotlin.math.abs(quando - prima) <= UN_MINUTO
        val cambio = file.edit().putLong(ULTIMA, quando).putLong(QUANDO, quando).putString(TESTO, testo)
        if (serve) cambio.putBoolean(ACCESA, true).putBoolean(IN_PROVA, false).putLong(VERSIONE, versione()).putLong(DA_DIRE, quando).putBoolean(GUARITA, false)
        // Il processo sta morendo: `apply` non farebbe in tempo.
        cambio.commit()
    }

    /** Filo che non risponde, e le rotture sotto Java: da qui dentro non si vedono arrivare, e le racconta Android dopo. */
    private fun segnaIBlocchi() {
        if (Build.VERSION.SDK_INT < 30) return
        val uscite = contesto.getSystemService(ActivityManager::class.java).getHistoricalProcessExitReasons(null, 0, 10)
        val viste = file.getLong(VISTE, -1)
        uscite.maxOfOrNull { it.timestamp }?.let { file.edit().putLong(VISTE, maxOf(it, viste)).commit() }
        for (uscita in uscite.sortedBy { it.timestamp }) {
            val cosa = COSA_NON_VISTA[uscita.reason] ?: continue
            if (uscita.timestamp > viste) segna(uscita.timestamp, "$cosa\n${telefono()}")
        }
    }

    fun riprova() {
        spegni()
        file.edit().putBoolean(IN_PROVA, true).commit()
        accesa = false
    }

    private fun spegni() = file.edit().remove(ACCESA).remove(ULTIMA).commit()

    /** La casa è rimasta in piedi: il conto riparte da zero. */
    fun avvioBuono() {
        file.edit().remove(ULTIMA).remove(IN_PROVA).putBoolean(GUARITA, file.contains(DA_DIRE)).apply()
    }

    /** Quando si era rotta, se adesso funziona e ancora non si è detto. */
    fun guarita(): Long? = file.getLong(DA_DIRE, 0).takeIf { it != 0L && file.getBoolean(GUARITA, false) }

    fun detto() = file.edit().remove(DA_DIRE).remove(GUARITA).apply()

    fun chiusura(): Chiusura? = runCatching { file.getString(TESTO, null)?.let { Chiusura(file.getLong(QUANDO, 0), it) } }.getOrNull()

    fun dimenticaChiusura() = file.edit().remove(TESTO).remove(QUANDO).remove(DA_DIRE).remove(GUARITA).apply()

    private fun racconto(errore: Throwable): String {
        val cause = generateSequence(errore) { it.cause.takeIf { causa -> causa !== it } }.take(5)
        return (listOf(telefono()) + cause.map { e -> (listOf(e.javaClass.name) + e.stackTrace.take(40).map { "  $it" }).joinToString("\n") }).joinToString("\n")
    }

    private fun telefono(): String {
        val nome = runCatching { contesto.packageManager.getPackageInfo(contesto.packageName, 0).versionName }.getOrNull() ?: "—"
        return "Filo $nome, Android ${Build.VERSION.RELEASE}, ${Build.MANUFACTURER} ${Build.MODEL}"
    }

    private fun versione() = contesto.packageManager.getPackageInfo(contesto.packageName, 0).lastUpdateTime

    companion object {
        const val UN_MINUTO = 60_000L

        // Nel file: non si cambiano, o dopo un aggiornamento il conto non si legge.
        private const val ULTIMA = "ultima"
        private const val ACCESA = "accesa"
        private const val VERSIONE = "versione"
        private const val IN_PROVA = "in_prova"
        private const val QUANDO = "quando"
        private const val TESTO = "testo"
        private const val VISTE = "viste"
        private const val DA_DIRE = "da_dire"
        private const val GUARITA = "guarita"

        /** Le chiusure per memoria o batteria, quelle volute e gli aggiornamenti qui non ci sono: Filo non era rotto. */
        private val COSA_NON_VISTA = if (Build.VERSION.SDK_INT < 30) emptyMap() else mapOf(
            ApplicationExitInfo.REASON_ANR to "Non rispondeva più",
            ApplicationExitInfo.REASON_CRASH_NATIVE to "Si è rotta una parte sotto Java",
            ApplicationExitInfo.REASON_INITIALIZATION_FAILURE to "Non è riuscito a partire",
        )
    }
}
