package red.filo.app.comune.contratti

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.flowOf

/** Chi ascolta dalla barra: lo porta un'area sola. La barra disegna lo [stato] e passa i tocchi, il resto lo decide lui. */
interface Microfono {
    val stato: StateFlow<Ascolto>

    /** Fra 0 e 1. In ascolto quanto è forte la voce, in attesa quanto manca alla partenza: dai dati, anche ad animazioni spente. */
    val livello: StateFlow<Float>

    /** La pressione lunga sul microfono, e sull'invio. */
    val menu: Flow<Menu?>

    /** A riposo comincia, in ascolto si ferma e tiene il detto, in attesa non fa più partire la richiesta. */
    fun tocca()

    /** Si ferma, e ciò che è stato detto resta nella barra: non parte. */
    fun trattieni()

    /** «Continua a voce»: ciò che si dice va nel testo già scritto, al posto [dove]. */
    fun continua(dove: Int)

    /** Lo dice chi manda le domande: questa, nel filo, viene da una frase con `aVoce`. */
    fun nataAVoce(domanda: Long) {}

    /** Ciò che ne sta sotto i messaggi del filo: si legge da `Aree.sotto`, insieme a quello di chi manda le domande. */
    val sotto: Flow<Map<Long, SottoIlMessaggio>> get() = flowOf(emptyMap())
}

/** I testi sono interi: ciò che era già scritto e, al suo posto, ciò che si è detto. */
sealed interface Ascolto {
    /** Manca la chiave: il microfono non si vede. */
    data object Assente : Ascolto
    data object Riposo : Ascolto

    /** [registra]: il telefono sta davvero registrando. Il [testo] è provvisorio. */
    data class InAscolto(val registra: Boolean, val testo: String = "") : Ascolto

    /** Ha smesso di ascoltare e aspetta le ultime parole. */
    data class Trascrive(val testo: String) : Ascolto

    /** Ha capito [testo], che parte fra poco. */
    data class InAttesa(val testo: String) : Ascolto
}

val Ascolto.attivo get() = this != Ascolto.Assente && this != Ascolto.Riposo

const val CONTINUA_A_VOCE = "Continua a voce"
