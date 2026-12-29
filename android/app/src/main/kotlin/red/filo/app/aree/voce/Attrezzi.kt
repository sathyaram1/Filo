package red.filo.app.aree.voce

import android.app.Application
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import red.filo.app.comune.Cifra
import red.filo.app.comune.CifraDelTelefono
import red.filo.app.comune.Servizi
import red.filo.app.comune.Telefono
import red.filo.app.comune.TelefonoVero
import red.filo.app.comune.davanti
import red.filo.app.comune.tornaLaRete

/** Ciò che sta fuori dall'app, e che nelle prove è finto. */
internal class Attrezzi(
    val router: OpenRouter,
    val cifra: Cifra,
    val orecchio: Orecchio,
    val parlante: Parlante,
    val tornaLaRete: Flow<Unit>,
    /** Chiede ad Android di trascrivere ciò che aspetta anche se Filo viene chiuso. */
    val sveglia: () -> Unit,
    /** Se Filo è sullo schermo. */
    val davanti: StateFlow<Boolean>,
    val telefono: Telefono,
    val adesso: () -> Long = System::currentTimeMillis,
)

/** Il microfono del telefono, o delle cuffie. */
internal interface Orecchio {
    /** Ascolta finché qualcuno raccoglie: 16.000 campioni al secondo, mono. Mette in pausa la musica, e smettendo la fa ripartire. */
    fun ascolta(): Flow<Suono>
}

internal sealed interface Suono {
    class Pezzo(val campioni: ShortArray) : Suono

    /** Una chiamata, una sveglia o un'altra app ha preso il microfono: dopo non arriva più niente. */
    data object Preso : Suono
}

/** La voce del telefono. */
internal interface Parlante {
    /** Una voce per la lingua di [testo] che funziona senza rete, o il testo uscirebbe da qui. Nullo se il telefono non l'ha. */
    suspend fun voceDi(testo: String): String?

    /**
     * Fa tacere la musica per tutto [cosa]. Se un'altra app vuole il suono, o le cuffie si staccano, [cosa] si interrompe:
     * dall'altoparlante non si continua mai.
     */
    suspend fun daSolo(cosa: suspend () -> Unit)

    /** Dice una frase e aspetta che finisca. [velocita] in centesimi: 100 è quella normale. */
    suspend fun di(frase: String, voce: String, velocita: Int)
}

internal fun attrezziVeri(servizi: Servizi): Attrezzi {
    val contesto = servizi.contesto
    return Attrezzi(
        router = OpenRouter(),
        cifra = CifraDelTelefono,
        orecchio = OrecchioDelTelefono(contesto),
        parlante = ParlanteDelTelefono(contesto),
        tornaLaRete = tornaLaRete(contesto),
        sveglia = { LavoroDellaVoce.metti(contesto) },
        davanti = davanti(contesto.applicationContext as Application),
        telefono = TelefonoVero(contesto),
    )
}
