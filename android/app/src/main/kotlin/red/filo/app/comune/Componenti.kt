package red.filo.app.comune

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import red.filo.app.comune.contratti.Permessi
import red.filo.app.comune.contratti.Permesso

/**
 * I pezzi che Android vede dal manifesto: il tasto casa, l'ascolto, il menu «Condividi». Nel manifesto sono spenti, così
 * Filo non compare dove ancora non sa fare niente. Quelli con un permesso li accende chi lo chiede ([componente]), gli
 * altri la loro area.
 */
interface Componenti {
    fun acceso(componente: Componente): Boolean
    fun accendi(componente: Componente)
    fun spegni(componente: Componente)
}

enum class Componente(val classe: String) {
    CASA("aree.diventarecasa.CasaDelTelefono"),
    ASCOLTO("aree.ascolto.ServizioAscolto"),
    CONDIVIDI("aree.condividere.AttivitaCondividi"),
    TESTO_SELEZIONATO("aree.condividere.TestoSelezionato"),
    ASSISTENTE("aree.sopraleapp.AttivitaAssistente"),
    LINK("aree.browser.AttivitaLink"),
}

/**
 * Il pezzo che va acceso perché Android mostri Filo nel suo elenco. Lo accende e lo rispegne [Permessi.chiedi], mai l'area:
 * dopo un no resterebbe un secondo tasto casa che nessuno ha scelto, e Android farebbe una domanda a ogni pressione.
 */
val Permesso.componente: Componente?
    get() = when (this) {
        Permesso.CASA -> Componente.CASA
        Permesso.NOTIFICHE -> Componente.ASCOLTO
        Permesso.ASSISTENTE -> Componente.ASSISTENTE
        Permesso.LINK -> Componente.LINK
        else -> null
    }

class ComponentiAndroid(private val contesto: Context) : Componenti {
    private fun Componente.nome() = ComponentName(contesto.packageName, "red.filo.app.$classe")

    override fun acceso(componente: Componente) =
        contesto.packageManager.getComponentEnabledSetting(componente.nome()) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED

    override fun accendi(componente: Componente) = metti(componente, PackageManager.COMPONENT_ENABLED_STATE_ENABLED)

    override fun spegni(componente: Componente) = metti(componente, PackageManager.COMPONENT_ENABLED_STATE_DEFAULT)

    private fun metti(componente: Componente, stato: Int) =
        contesto.packageManager.setComponentEnabledSetting(componente.nome(), stato, PackageManager.DONT_KILL_APP)
}
