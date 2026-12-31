package red.filo.app.comune.lavoro

import android.util.Log
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Filo
import red.filo.app.comune.contratti.SCRITTA
import red.filo.app.comune.contratti.SottoIlMessaggio

/**
 * La frase che ha chiesto il lavoro. Le parole dell'utente le dà il filo: quelle che riporta il modello può averle prese da un
 * testo di altri.
 */
internal suspend fun Filo.domandaDi(argomenti: JSONObject): CosaNelFilo.Domanda? =
    flusso(RECENTI).first().lastOrNull { it.quando == argomenti.optLong(SCRITTA) && it.cosa is CosaNelFilo.Domanda }?.cosa as? CosaNelFilo.Domanda

/** Quante righe del filo possono essere arrivate dopo quella frase. */
private const val RECENTI = 100

/** Il compito di adesso, uno alla volta: chi lo comincia, chi lo ferma, e com'è finito. */
internal abstract class Turno<G : Giro>(val servizi: Servizi, val attrezzi: Attrezzi) {
    protected val ambito = CoroutineScope(servizi.ambito.coroutineContext + attrezzi.dove)
    protected val corrente = MutableStateFlow<G?>(null)
    private var giro: Job? = null

    @OptIn(ExperimentalCoroutinesApi::class)
    open val sotto: Flow<Map<Long, SottoIlMessaggio>> = corrente.flatMapLatest { c -> c?.sotto?.map { s -> if (s == null) emptyMap() else mapOf(c.evento to s) } ?: flowOf(emptyMap()) }

    /** Lascia ciò che non è partito, e scrive la riga di com'è andata. */
    private class BastaCosi : CancellationException("basta così")

    fun ferma(): Boolean = corrente.value?.also { giro?.cancel(BastaCosi()) } != null

    /** Quello di prima lascia il posto, e ha già scritto com'è andata. */
    protected suspend fun libera() { if (ferma()) giro?.join() }

    protected fun parte(compito: G) {
        corrente.value = compito
        giro = ambito.launch { fai(compito) }
    }

    /** Per tutta la durata del compito, accanto a lui. */
    protected open suspend fun accanto(compito: G) = Unit

    /** Dopo che il compito ha scritto com'è andata. */
    protected open suspend fun finito(compito: G, come: Finito) = Unit

    private suspend fun fai(compito: G) {
        val guardia = ambito.launch { accanto(compito) }
        var come: Finito? = null
        try {
            compito.lavora()
        } catch (e: Finito) {
            come = e
        } catch (_: BastaCosi) {
            come = Finito(perche = "Mi hai fermato")
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Log.w("Filo", "Il compito si è rotto", e)
            come = Finito(perche = "Non ci sono riuscito")
        } finally {
            withContext(NonCancellable) {
                guardia.cancel()
                come?.let { compito.chiudi(it); finito(compito, it) }
                if (corrente.value === compito) corrente.value = null
            }
        }
    }

    /** Come si dice che non c'è nessun compito. */
    protected abstract val niente: String

    /** Ciò che l'utente ha scritto per il compito di adesso, vedi [Giro.rispondi]. → cosa non va, o niente se va avanti. */
    suspend fun rispondi(parole: String, capito: String, puliti: Boolean): String? = withContext(attrezzi.dove) { corrente.value.let { if (it == null) niente else it.rispondi(parole, capito, puliti) } }
}
