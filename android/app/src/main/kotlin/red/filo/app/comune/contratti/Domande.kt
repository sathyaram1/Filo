package red.filo.app.comune.contratti

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import red.filo.app.comune.Bozza

/** Chi manda a Filo ciò che si è scritto: lo porta un'area sola. Ciò che succede dopo si legge nel filo, e in [stati]. */
interface Domande {
    /** La frase intera coi suoi allegati, già tolta dalla barra: da qui in poi non si deve perdere, nemmeno senza rete. */
    suspend fun manda(contenuto: Bozza.Contenuto)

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

/** Una chiave di Anthropic dentro un testo: non deve finire nel filo, in ciò che va al modello né nella frase ricordata. */
val CHIAVE_NEL_TESTO = Regex("""sk-ant-[A-Za-z0-9_-]{16,}""")

/** Ciò che esce dal telefono o si scrive in un file passa di qui. Al posto della chiave resta scritto che c'era: mai un taglio muto. */
fun senzaChiavi(testo: String): String = CHIAVE_NEL_TESTO.replace(testo, "(chiave tolta)")

/** Oltre alla chiave non c'è niente. */
fun soloChiavi(testo: String): Boolean = CHIAVE_NEL_TESTO in testo && CHIAVE_NEL_TESTO.replace(testo, "").isBlank()

/** Le parole che un allegato porta con sé, dove può esserci una chiave. */
val Allegato.scritto: String get() = when (this) {
    is Allegato.Testo -> testo
    is Allegato.Link -> "$indirizzo ${titolo.orEmpty()}"
    is Allegato.File -> "$indirizzo $nome"
    is Allegato.Immagine -> indirizzo
}

/** Gli allegati com'erano, senza chiavi. Uno che era solo la chiave se ne va con lei, e così un file che ce l'ha nell'indirizzo: cambiato non si aprirebbe. */
fun senzaChiavi(allegati: List<Allegato>): List<Allegato> = allegati.mapNotNull { a ->
    when {
        CHIAVE_NEL_TESTO !in a.scritto -> a
        soloChiavi(a.scritto) -> null
        a is Allegato.Testo -> Allegato.Testo(senzaChiavi(a.testo))
        a is Allegato.Link -> Allegato.Link(senzaChiavi(a.indirizzo), a.titolo?.let(::senzaChiavi))
        a is Allegato.File -> a.copy(nome = senzaChiavi(a.nome)).takeIf { CHIAVE_NEL_TESTO !in a.indirizzo }
        else -> null
    }
}
