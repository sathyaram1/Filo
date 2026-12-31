package red.filo.app.comune

import android.util.Log
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flowOf
import red.filo.app.comune.contratti.Accesso
import red.filo.app.comune.contratti.AppGuidate
import red.filo.app.comune.contratti.Argomenti
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CopiaDeiDati
import red.filo.app.comune.contratti.CorrezioniDelleNotifiche
import red.filo.app.comune.contratti.Domande
import red.filo.app.comune.contratti.FiltroDelleNotifiche
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Microfono
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.PagineGuidate
import red.filo.app.comune.contratti.RegistroDelleNotifiche
import red.filo.app.comune.contratti.Risultati
import red.filo.app.comune.contratti.RiquadroInCasa
import red.filo.app.comune.contratti.Segnalazioni
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.Trovatore

/** Ciò che portano tutte le aree insieme, ognuno chiesto una volta sola. L'elenco delle aree sta in `aree/Elenco.kt`. */
class Aree(private val aree: List<Area>, private val servizi: Servizi) {
    val fonti: List<FonteDiRicerca> by lazy { senzaDoppioni("fonte", aree.flatMap { it.fonti(servizi) }) { it.nome } }
    val azioni: List<Azione> by lazy { senzaDoppioni("azione", aree.flatMap { it.azioni(servizi) }) { it.nome } }
    val proposte: List<FonteDiProposte> by lazy { aree.flatMap { it.proposte(servizi) } }

    /** Se un'area si rompe qui manca solo la sua voce: da questa pagina si torna alla casa di prima, e deve aprirsi sempre. */
    val vociDiPagina: List<VoceDiPagina> by lazy {
        aree.flatMap { area ->
            runCatching { area.vociDiPagina(servizi) }.onFailure { Log.e("Filo", "Le voci di ${area.nome} non si leggono", it) }.getOrDefault(emptyList())
        }.sortedBy { it.posto }
    }
    val schermate: List<Schermata> by lazy { senzaDoppioni("schermata", aree.flatMap { it.schermate(servizi) }) { it.nome } }
    val impostazioni: List<Impostazione<*>> by lazy { senzaDoppioni("impostazione", aree.flatMap { it.impostazioni }) { it.chiave } }
    val modello: Modello? by lazy { unoSolo("il modello") { it.modello(servizi) } }
    val risultati: Risultati? by lazy { unoSolo("i risultati") { it.risultati(servizi) } }
    val trovatore: Trovatore? by lazy { unoSolo("il trovatore") { it.trovatore(servizi) } }
    val domande: Domande? by lazy { unoSolo("le domande") { it.domande(servizi) } }
    val argomenti: Argomenti? by lazy { unoSolo("gli argomenti") { it.argomenti(servizi) } }
    val correzioni: CorrezioniDelleNotifiche? by lazy { unoSolo("le correzioni sulle notifiche") { it.correzioni(servizi) } }
    val microfono: Microfono? by lazy { unoSolo("il microfono") { it.microfono(servizi) } }

    /** Cosa sta sotto ogni messaggio del filo, per id. Dove chi risponde ha già qualcosa da dire, il microfono sta nella pressione lunga. */
    val sotto: Flow<Map<Long, SottoIlMessaggio>> by lazy {
        combine((listOf(domande?.stati, microfono?.sotto) + aree.map { it.sotto(servizi) }).map { (it ?: flowOf(emptyMap())).catch { emit(emptyMap()) } }) { tutti ->
            val (primi, suoi) = tutti
            tutti.drop(2).fold(primi) { insieme, altri -> insieme + altri } + suoi.mapValues { (id, suo) ->
                val primo = primi[id] ?: return@mapValues suo
                if (primo.testo == null && primo.risposte.isEmpty()) primo.copy(risposte = suo.risposte, voci = primo.voci + suo.voci)
                else primo.copy(voci = primo.voci + suo.risposte + suo.voci)
            }
        }
    }

    val accesso: Accesso? by lazy { unoSolo("l'accesso") { it.accesso(servizi) } }
    val registroNotifiche:RegistroDelleNotifiche? by lazy { unoSolo("il registro delle notifiche") { it.registroNotifiche(servizi) } }
    val filtro: FiltroDelleNotifiche? by lazy { unoSolo("il filtro delle notifiche") { it.filtro(servizi) } }
    val pagineGuidate: PagineGuidate? by lazy { unoSolo("le pagine guidate") { it.pagineGuidate(servizi) } }
    val appGuidate: AppGuidate? by lazy { unoSolo("le app guidate") { it.appGuidate(servizi) } }
    val segnalazioni: Segnalazioni? by lazy { unoSolo("le segnalazioni") { it.segnalazioni(servizi) } }
    val copiaDeiDati: CopiaDeiDati? by lazy { unoSolo("la copia dei dati") { it.copiaDeiDati(servizi) } }
    val riquadro: RiquadroInCasa? by lazy { unoSolo("il riquadro di casa") { it.riquadro(servizi) } }

    suspend fun capisci(frase: String): Intesa? = aree.firstNotNullOfOrNull { it.capisci(servizi, frase) }

    suspend fun testoDi(indirizzo: String): String? = aree.firstNotNullOfOrNull { it.testoDi(servizi, indirizzo) }

    fun apriIlLink(indirizzo: String): Boolean = aree.any { it.apriIlLink(servizi, indirizzo) }

    fun avvia() = aree.forEach { it.avvia(servizi) }

    private fun <T : Any> unoSolo(cosa: String, di: (Area) -> T?): T? =
        aree.mapNotNull(di).also { check(it.size < 2) { "Due aree portano $cosa" } }.firstOrNull()

    /** Due cose con lo stesso nome si coprirebbero in silenzio: ci si ferma alla prima prova. */
    private fun <T> senzaDoppioni(cosa: String, tutte: List<T>, nome: (T) -> String): List<T> {
        val doppi = tutte.groupBy(nome).filterValues { it.size > 1 }.keys
        check(doppi.isEmpty()) { "Più di una $cosa si chiama ${doppi.joinToString()}" }
        return tutte
    }
}
