package red.filo.app.aree.azioni

import android.app.Application
import kotlinx.coroutines.launch
import red.filo.app.comune.Area
import red.filo.app.comune.Intesa
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Azione

/** Le cose che Filo fa quando gliele chiedi: apri, timer, sveglie, messaggi, mappe (6.5). */
object Azioni : Area {
    override val nome = "azioni"

    override fun azioni(servizi: Servizi): List<Azione> = azioni(Telefono(servizi))

    internal fun azioni(telefono: Telefono): List<Azione> = listOf(
        ApriApp(telefono, AppInstallate(telefono)),
        MettiTimer(telefono), MettiSveglia(telefono), ApriOrologio(telefono),
        PreparaMessaggio(telefono), PreparaChiamata(telefono),
        ApriMappe(telefono), PreparaEvento(telefono),
        Torcia(telefono), Volume(telefono), NonDisturbare(telefono),
        ApriPannello(telefono), ApriLink(telefono), ApriImpostazioni(telefono),
    )

    override suspend fun capisci(servizi: Servizi, frase: String): Intesa? {
        val app = servizi.aree.azioni.firstNotNullOfOrNull { it as? ApriApp } ?: return null
        val letta = Frasi(app.installate).leggi(frase) ?: return null
        return Intesa(servizi.aree.azioni.first { it.nome == letta.azione }, letta.json(), letta.sicura)
    }

    override fun avvia(servizi: Servizi) {
        (servizi.contesto as Application).registerActivityLifecycleCallbacks(Davanti)
        servizi.ambito.launch { servizi.tieniVeriGliAnnulla() }
        servizi.ambito.launch { servizi.proponiLeFrasiInAttesa { capisci(servizi, it) } }
        // I nomi delle app sono la parte lenta: pronti prima della prima frase.
        servizi.ambito.launch { servizi.aree.azioni.forEach { (it as? ApriApp)?.installate?.tutte() } }
    }
}
