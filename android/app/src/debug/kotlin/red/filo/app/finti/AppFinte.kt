package red.filo.app.finti

import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import red.filo.app.comune.contratti.AppDelTelefono
import red.filo.app.comune.contratti.AppInstallata
import red.filo.app.comune.contratti.EsitoApertura
import red.filo.app.comune.contratti.Scorciatoia

/** Un telefono con dentro [iniziali]. [chieste]: cosa gli è stato chiesto, in parole («informazioni Mappe finte»). */
class AppFinte(iniziali: List<AppInstallata>? = emptyList(), private val comuni: List<String> = emptyList()) : AppDelTelefono {
    override val tutte = MutableStateFlow(iniziali)
    override val aperte = MutableSharedFlow<AppInstallata>(extraBufferCapacity = 16)
    val chieste = mutableListOf<String>()
    var esito = EsitoApertura.APERTA
    var conScorciatoie = emptyList<String>()

    override fun apri(app: AppInstallata): EsitoApertura {
        chieste += "apri ${app.nome}"
        if (esito == EsitoApertura.APERTA) aperte.tryEmit(app)
        return esito
    }

    override fun segnaAperta(pacchetto: String) {
        chieste += "aperta $pacchetto"
        tutte.value?.find { it.pacchetto == pacchetto && it.profilo == null }?.let(aperte::tryEmit)
    }

    override suspend fun scorciatoie(app: AppInstallata) = conScorciatoie.map { Scorciatoia(it, it, app.pacchetto, app.profilo) }
    override fun apri(scorciatoia: Scorciatoia) = chieste.add("scorciatoia ${scorciatoia.nome}")
    override fun informazioni(app: AppInstallata) { chieste += "informazioni ${app.nome}" }
    override fun disinstalla(app: AppInstallata) { chieste += "disinstalla ${app.nome}" }
    override suspend fun diTutti() = comuni
}

/** Un'app inventata: il pacchetto nasce dal nome. */
fun appFinta(nome: String, lavoro: Boolean = false, spenta: Boolean = false) =
    AppInstallata("finta.${nome.lowercase().filter { it.isLetterOrDigit() }}", "Principale", nome, profilo = if (lavoro) 10 else null, lavoro = lavoro, spenta = spenta)
