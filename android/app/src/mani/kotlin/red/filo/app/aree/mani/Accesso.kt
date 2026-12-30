package red.filo.app.aree.mani

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.security.advancedprotection.AdvancedProtectionManager
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import red.filo.app.comune.Partenze
import red.filo.app.comune.Restrizioni
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Impostazione

/**
 * Il permesso di Android e il sì dell'utente, che valgono solo insieme. Spento, il permesso si restituisce davvero: non resta
 * concesso e inutilizzato.
 */
internal object Accesso {
    /** Prima di Android 14 non c'è modo di sapere se una schermata è protetta: Filo leggerebbe ciò che non deve. */
    const val DA = 34

    /** Da questa versione Android può tenere bloccata la voce per un'app arrivata da un file. */
    private const val BLOCCATA_DA = 33

    /** Il numero delle righe che l'utente ha letto: quando cambia ciò che Filo vede o a chi va, si alza e si richiede. */
    private const val RIGHE = "1"

    /** Non esce col file dei dati: un sì così si dà su questo telefono. */
    val CONSENSO = Impostazione.testo("mani.consenso", if (Partenze.USO_DELLE_ALTRE_APP) RIGHE else "", segreta = true)

    enum class Come { SPENTO, ACCESO, VIETATO }

    private val _come = MutableStateFlow(Come.SPENTO)
    val come: StateFlow<Come> = _come

    /** Tornati dalla pagina di Android senza il permesso: può essere bloccata, e allora si dice come si sblocca. */
    private val _aiuto = MutableStateFlow<String?>(null)
    val aiuto: StateFlow<String?> = _aiuto

    /** Fra il sì e il ritorno dalla pagina di Android. */
    @Volatile private var inViaggio = false

    val possibile get() = Build.VERSION.SDK_INT >= DA

    fun consentito(servizi: Servizi) = servizi.impostazioni.leggi(CONSENSO) == RIGHE

    private fun servizio(contesto: Context) = ComponentName(contesto.packageName, ServizioMani::class.java.name)

    private fun dato(contesto: Context) = Settings.Secure.getString(contesto.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty()
        .split(':').any { ComponentName.unflattenFromString(it) == servizio(contesto) }

    /** Legge com'è adesso, e se il permesso non c'è più rimette tutto spento: si riaccende solo dalla pagina di Filo. */
    fun guarda(servizi: Servizi) {
        val c = servizi.contesto
        // Mentre l'utente è nella pagina di Android il pezzo resta acceso, o la riga gli sparirebbe da sotto il dito.
        if (inViaggio && !dato(c)) return
        inViaggio = false
        val si = consentito(servizi) && dato(c)
        if (!si) restituisci(servizi)
        _come.value = if (si) Come.ACCESO else if (protezioneAvanzata(c)) Come.VIETATO else Come.SPENTO
    }

    /** Dopo le tre righe. Porta alla pagina di Android, sulla riga di Filo dove il telefono lo permette. */
    fun accendi(servizi: Servizi, apri: (Intent) -> Unit = { servizi.contesto.startActivity(it) }) {
        val c = servizi.contesto
        if (!possibile || protezioneAvanzata(c)) return guarda(servizi)
        inViaggio = true
        servizi.impostazioni.scrivi(CONSENSO, RIGHE)
        metti(c, PackageManager.COMPONENT_ENABLED_STATE_ENABLED)
        val riga = servizio(c).flattenToString()
        apri(
            Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                .putExtra(":settings:fragment_args_key", riga).putExtra(":settings:show_fragment_args", Bundle().apply { putString(":settings:fragment_args_key", riga) }),
        )
    }

    /** La schermata di Filo è di nuovo davanti. Un no resta un no: niente seconda richiesta. */
    fun torna(servizi: Servizi) {
        val veniva = inViaggio
        inViaggio = false
        guarda(servizi)
        val restrizioni = Restrizioni(servizi.contesto)
        _aiuto.value = if (veniva && come.value == Come.SPENTO && restrizioni.stato(BLOCCATA_DA) != Restrizioni.Stato.LIBERA) "${restrizioni.avviso(BLOCCATA_DA)}. ${Restrizioni.SBLOCCA}. Poi torna qui e riprova." else null
    }

    fun spegni(servizi: Servizi) {
        inViaggio = false
        Mani.collegato.value?.ferma("Hai spento «Filo può usare le altre app»")
        restituisci(servizi)
        _come.value = if (protezioneAvanzata(servizi.contesto)) Come.VIETATO else Come.SPENTO
    }

    /** Spento il pezzo nel manifesto, Android toglie il permesso e la riga dal suo elenco. */
    private fun restituisci(servizi: Servizi) {
        if (servizi.impostazioni.scritta(CONSENSO)) servizi.impostazioni.azzera(CONSENSO)
        val c = servizi.contesto
        if (c.packageManager.getComponentEnabledSetting(servizio(c)) != PackageManager.COMPONENT_ENABLED_STATE_DEFAULT) metti(c, PackageManager.COMPONENT_ENABLED_STATE_DEFAULT)
    }

    private fun metti(c: Context, stato: Int) = c.packageManager.setComponentEnabledSetting(servizio(c), stato, PackageManager.DONT_KILL_APP)

    private fun protezioneAvanzata(c: Context) =
        Build.VERSION.SDK_INT >= 36 && runCatching { c.getSystemService(AdvancedProtectionManager::class.java)?.isAdvancedProtectionEnabled == true }.getOrDefault(false)
}
