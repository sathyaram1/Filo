package red.filo.app.comune.contratti

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import red.filo.app.comune.Bozza

/** Chi manda a Filo ciò che si è scritto: lo porta un'area sola. Ciò che succede dopo si legge nel filo, e in [stati]. */
interface Domande {
    /**
     * La frase intera coi suoi allegati, già tolta dalla barra: da qui in poi non si deve perdere, nemmeno senza rete.
     * [quando] è l'ora in cui è stata detta, se non è adesso. Dà l'id del messaggio nel filo, o niente se non ne è nato uno.
     */
    suspend fun manda(contenuto: Bozza.Contenuto, quando: Long? = null): Long?

    /**
     * La pressione lunga su «Chiedi a Filo»: quale modello risponde, con costo e tempo della frase che c'è adesso. Una sua
     * voce prende ciò che sta nella barra e lo manda con quello, per questa volta.
     */
    val menu: Flow<Menu?> get() = flowOf(null)

    /** Cosa sta sotto un messaggio del filo, per id dell'evento: si passa a `MessaggioDelFilo`. */
    val stati: Flow<Map<Long, SottoIlMessaggio>> get() = flowOf(emptyMap())

    /** Le righe di `frasi_in_attesa` a cui si sta rispondendo adesso: sono segnate ferme per la rete, ma non aspettano. */
    val inCorso: Flow<Set<Long>> get() = flowOf(emptySet())
}

/** Lo stato di un messaggio, e cosa ci si può fare. */
data class SottoIlMessaggio(
    val testo: String? = null,
    /** Il sì e il no di una conferma, in quest'ordine. */
    val risposte: List<VoceDiMenu> = emptyList(),
    /** In più nella pressione lunga: «Ferma». */
    val voci: List<VoceDiMenu> = emptyList(),
    /** Perché lo si legge, in testa alla pressione lunga. */
    val spiegazione: String? = null,
    /** Il tocco sul messaggio, se fa qualcosa. */
    val alTocco: (() -> Unit)? = null,
)
