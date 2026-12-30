package red.filo.app.aree.voce

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Proposta

/** Ciò che il microfono ha da dire nella riga sopra le app: una cosa per volta, e se ne va da sé. */
internal class Riga(private val adesso: () -> Long) : FonteDiProposte {
    private val detta = MutableStateFlow<Proposta?>(null)
    override val proposte: Flow<List<Proposta>> = detta.map(::listOfNotNull)

    /** [ferma]: resta finché non la si toglie. Senza [alTocco] il tocco la manda via. */
    fun di(testo: String, perche: String, ferma: Boolean = false, alTocco: suspend () -> Unit = {}) {
        detta.value = Proposta(
            chiave = "voce", tipo = "voce", testo = testo, perche = perche, ordine = Proposta.Ordine.ADESSO,
            scade = if (ferma) null else adesso() + DURA, menu = Menu(testo, perche), alVia = { zitta() }, nellaBarra = true,
        ) {
            zitta()
            alTocco()
        }
    }

    fun zitta() { detta.value = null }

    private companion object {
        const val DURA = 15_000L
    }
}

internal const val PERCHE_NO = "La tua voce non è arrivata a diventare testo."
