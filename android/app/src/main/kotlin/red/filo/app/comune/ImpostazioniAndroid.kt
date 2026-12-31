package red.filo.app.comune

import android.content.Context
import android.content.SharedPreferences.OnSharedPreferenceChangeListener
import androidx.core.content.edit
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Impostazioni

/** Le impostazioni vere, in un file dell'app che non esce dal telefono (res/xml/regole_dati.xml). */
class ImpostazioniAndroid(contesto: Context) : Impostazioni {
    private val file = fileDi(contesto)

    override fun <T : Any> leggi(impostazione: Impostazione<T>): T =
        impostazione.daTesto(runCatching { file.getString(impostazione.chiave, null) }.getOrNull())

    override fun <T : Any> flusso(impostazione: Impostazione<T>): Flow<T> = callbackFlow {
        val ascolto = OnSharedPreferenceChangeListener { _, chiave -> if (chiave == null || chiave == impostazione.chiave) trySend(Unit) }
        file.registerOnSharedPreferenceChangeListener(ascolto)
        trySend(Unit)
        awaitClose { file.unregisterOnSharedPreferenceChangeListener(ascolto) }
    }.conflate().map { leggi(impostazione) }.distinctUntilChanged()

    override fun <T : Any> scrivi(impostazione: Impostazione<T>, valore: T): T =
        impostazione.ammesso(valore).also { file.edit { putString(impostazione.chiave, impostazione.inTesto(it)) } }

    override fun azzera(impostazione: Impostazione<*>) = file.edit { remove(impostazione.chiave) }

    override fun scritta(impostazione: Impostazione<*>) = file.contains(impostazione.chiave)

    companion object {
        private fun fileDi(contesto: Context) = contesto.getSharedPreferences("impostazioni", Context.MODE_PRIVATE)

        /** Qualcosa ci ha già scritto: Filo su questo telefono si è usato. */
        internal fun usate(contesto: Context) = fileDi(contesto).all.isNotEmpty()
    }
}
