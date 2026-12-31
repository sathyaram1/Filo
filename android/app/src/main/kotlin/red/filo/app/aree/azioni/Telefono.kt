package red.filo.app.aree.azioni

import android.app.Activity
import android.app.Application
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.SystemClock
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.cheAspetta
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.SCRITTA
import red.filo.app.comune.contratti.Seguito

/**
 * Se Filo è davanti. Quando non lo è Android ignora in silenzio chi apre un'altra app: senza guardarlo, la riga direbbe
 * «Aperta» di una cosa mai successa.
 */
internal object Davanti : Application.ActivityLifecycleCallbacks {
    val adesso = MutableStateFlow(false)

    @Volatile
    private var ultima = -DOPO_UNA

    /** Appena aperta un'altra app Filo per un attimo è ancora davanti: si aspetta di saperlo. */
    suspend fun ce(): Boolean {
        val manca = ultima + DOPO_UNA - SystemClock.elapsedRealtime()
        if (manca > 0) delay(manca)
        return adesso.value || withTimeoutOrNull(1_000) { adesso.first { it } } == true
    }

    fun aperta() {
        ultima = SystemClock.elapsedRealtime()
    }

    override fun onActivityResumed(activity: Activity) { adesso.value = true }
    override fun onActivityPaused(activity: Activity) { adesso.value = false }
    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) = Unit
    override fun onActivityStarted(activity: Activity) = Unit
    override fun onActivityStopped(activity: Activity) = Unit
    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
    override fun onActivityDestroyed(activity: Activity) = Unit

    private const val DOPO_UNA = 700L
}

internal class NonDavanti : Exception()

/** Ciò che le azioni chiedono al telefono. [adesso] si cambia nelle prove. */
internal class Telefono(val servizi: Servizi, val adesso: () -> Long = System::currentTimeMillis) {
    val contesto: Context get() = servizi.contesto

    /** Prova [intenti] in ordine. → quale si è aperto, o nullo se nessuna app li prende. */
    suspend fun apri(vararg intenti: Intent): Intent? {
        if (!Davanti.ce()) throw NonDavanti()
        for (intento in intenti) {
            try {
                contesto.startActivity(intento.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                Davanti.aperta()
                return intento
            } catch (_: ActivityNotFoundException) {
            } catch (_: SecurityException) { // C'è, ma il produttore del telefono non la lascia aprire a nessuno.
            }
        }
        return null
    }

    fun ce(pacchetto: String) = contesto.packageManager.getLaunchIntentForPackage(pacchetto) != null
}

/** Senza Filo davanti l'azione non apre niente sopra a ciò che stai facendo: resta la sua riga, e parte al tocco. */
internal abstract class AzioneDelTelefono(protected val telefono: Telefono) : Azione {
    protected val servizi get() = telefono.servizi
    protected val contesto get() = telefono.contesto
    override val senzaRete get() = true

    protected abstract suspend fun fai(argomenti: JSONObject): EsitoAzione

    final override suspend fun esegui(argomenti: JSONObject): EsitoAzione = try {
        fai(argomenti)
    } catch (_: NonDavanti) {
        anteprima(argomenti)?.cheAspetta(nome) ?: EsitoAzione.NonRiuscita("Non ho capito cosa fare: scrivilo in un altro modo")
    }

    /** Un seguito di questa stessa azione, con gli argomenti di adesso cambiati in [cambi]. */
    protected fun JSONObject.seguito(testo: String, vararg cambi: Pair<String, Any?>, resta: Boolean = false) =
        Seguito(testo, nome, con(*cambi).toString(), resta)
}

internal fun JSONObject.con(vararg cambi: Pair<String, Any?>) = JSONObject(toString()).apply { cambi.forEach { (nome, valore) -> put(nome, valore) } }

// Argomenti che si passano solo i seguiti: `Servizi.esegui` li toglie a chi arriva da fuori.
internal const val CAMBIA = "_cambia"
internal const val AL_POSTO_DI = "_al_posto_di"
internal const val RIAPRI = "_riapri"
internal const val CHIEDI = "_chiedi"

// Il modello può scrivere un numero fra virgolette, o un testo vuoto per dire niente.
internal fun JSONObject.testo(nome: String): String? = opt(nome)?.takeIf { it != JSONObject.NULL }?.toString()?.trim()?.takeIf { it.isNotEmpty() }
internal fun JSONObject.numero(nome: String): Double? = testo(nome)?.replace(',', '.')?.toDoubleOrNull()?.takeIf { it.isFinite() }
internal fun JSONObject.siNo(nome: String): Boolean? = testo(nome)?.toBooleanStrictOrNull()
internal fun JSONObject.scritta(telefono: Telefono): Long = optLong(SCRITTA, telefono.adesso())
