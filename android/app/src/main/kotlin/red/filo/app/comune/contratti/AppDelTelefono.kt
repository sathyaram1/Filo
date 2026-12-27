package red.filo.app.comune.contratti

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow

/** Le app del telefono: chi le elenca, chi le apre. Ogni apertura passa di qui o lo dice a [segnaAperta], da qualunque area parta, così [aperte] le conta tutte. */
interface AppDelTelefono {
    /** Tutte quelle con un'icona, tranne Filo; si aggiorna da sé. Nullo finché non sono state lette. */
    val tutte: StateFlow<List<AppInstallata>?>

    /** Quelle aperte da Filo, nel momento in cui si aprono. */
    val aperte: Flow<AppInstallata>

    fun apri(app: AppInstallata): EsitoApertura

    /** L'ha appena aperta un'area con una strada sua, come la ricerca. */
    fun segnaAperta(pacchetto: String)

    /** Le scorciatoie dell'app. Android le dà solo a chi è la casa del telefono: a tutti gli altri una lista vuota. */
    suspend fun scorciatoie(app: AppInstallata): List<Scorciatoia>

    fun apri(scorciatoia: Scorciatoia): Boolean

    /** Le pagine di Android: «Informazioni», e «Disinstalla», che chiede conferma lui. */
    fun informazioni(app: AppInstallata)
    fun disinstalla(app: AppInstallata)

    /** I pacchetti che il telefono usa per telefonare, i messaggi, la fotocamera, il browser, e poi le altre cose comuni. */
    suspend fun diTutti(): List<String>
}

data class AppInstallata(
    val pacchetto: String,
    val attivita: String,
    val nome: String,
    /** Il numero di serie del profilo in cui sta, se non è quello dell'utente. */
    val profilo: Long? = null,
    /** Sta nel profilo di lavoro. */
    val lavoro: Boolean = false,
    /** Il suo profilo è spento, o chi lo gestisce l'ha sospesa: l'icona resta, grigia. */
    val spenta: Boolean = false,
    val siDisinstalla: Boolean = true,
    /** È un'altra schermata iniziale. */
    val altraCasa: Boolean = false,
) {
    /** Dice qual è fra tutte: la gemella nel profilo di lavoro ne ha un'altra. Si salva, e non cambia. */
    val chiave: String get() = "$pacchetto/$attivita${diProfilo(profilo)}"

    /** Con che nome sta nella tabella dell'uso, che conta per app e non per icona. */
    val chiaveUso: String get() = pacchetto + diProfilo(profilo)
    val icona: Icona.App get() = Icona.App(pacchetto, attivita, profilo)

    private fun diProfilo(numero: Long?) = numero?.let { "@$it" }.orEmpty()
}

enum class EsitoApertura {
    APERTA,

    /** Il profilo di lavoro era spento: ad Android è stato chiesto di riaccenderlo. */
    SI_RIACCENDE,

    /** Era spento e Android non lo lascia riaccendere a chi non è la casa: si è aperta la pagina dove si fa. */
    SI_RIACCENDE_DALLE_IMPOSTAZIONI,

    NON_SI_APRE,
}

data class Scorciatoia(val id: String, val nome: String, val pacchetto: String, val profilo: Long? = null)
