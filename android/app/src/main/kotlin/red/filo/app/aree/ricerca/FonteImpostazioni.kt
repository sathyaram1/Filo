package red.filo.app.aree.ricerca

import android.content.Context
import android.content.Intent
import android.provider.Settings
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Icona
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca

/**
 * Una pagina delle impostazioni di Android. [nome] è come la chiama la gente e [diAndroid] come la chiama il telefono, se è
 * diverso: si leggono tutti e due. [azioni]: si apre la prima che questo telefono ha.
 */
class Luogo(val chiave: String, val nome: String, val diAndroid: String?, val parole: String, vararg val azioni: String) {
    fun voce(uri: String, icona: Icona? = null) = VoceDiRicerca(
        FonteImpostazioni.NOME, chiave, TipoDiVoce.IMPOSTAZIONE, nome, diAndroid ?: "Impostazioni del telefono", icona,
        (listOfNotNull(nome, diAndroid) + parole.split(", ")).distinct().map { Parola(it, Origine.NOME) },
        apri = Apertura.Intento(uri),
    )
}

val LUOGHI = listOf(
    Luogo("internet", "Internet", "Wi-Fi", "wifi, wireless, rete, connessione, modem, router, linea", Settings.Panel.ACTION_INTERNET_CONNECTIVITY, Settings.ACTION_WIFI_SETTINGS),
    Luogo("bluetooth", "Cuffie e altri dispositivi", "Bluetooth", "auricolari, cassa, altoparlante, vivavoce, macchina, orologio, collegare", Settings.ACTION_BLUETOOTH_SETTINGS),
    Luogo("giga", "Giga usati", "Utilizzo dati", "dati, consumo, traffico", Settings.ACTION_DATA_USAGE_SETTINGS),
    Luogo("estero", "Telefono all'estero", "Roaming", "viaggio, sim, operatore", Settings.ACTION_DATA_ROAMING_SETTINGS),
    Luogo("aereo", "Modalità aereo", null, "volo, uso in aereo", Settings.ACTION_AIRPLANE_MODE_SETTINGS),
    Luogo("hotspot", "Hotspot", null, "condividere internet, tethering, router wifi portatile", "android.settings.TETHER_SETTINGS", Settings.ACTION_WIRELESS_SETTINGS),
    Luogo("schermo", "Luminosità e schermo", "Display", "luce, tema scuro, scritte grandi, caratteri grandi, sfondo", Settings.ACTION_DISPLAY_SETTINGS),
    Luogo("notte", "Luce notturna", null, "occhi, luce blu, luce gialla", Settings.ACTION_NIGHT_DISPLAY_SETTINGS),
    Luogo("suoni", "Volume e suonerie", "Suoni e vibrazione", "suoneria, silenzioso, audio, vibrare", Settings.ACTION_SOUND_SETTINGS),
    Luogo("silenzio", "Non disturbare", null, "silenzio, modalità sonno, interruzioni", "android.settings.ZEN_MODE_SETTINGS", Settings.ACTION_ZEN_MODE_PRIORITY_SETTINGS),
    Luogo("batteria", "Batteria", null, "carica, risparmio energetico, scarica", Intent.ACTION_POWER_USAGE_SUMMARY, Settings.ACTION_BATTERY_SAVER_SETTINGS),
    Luogo("memoria", "Memoria del telefono", "Spazio di archiviazione", "spazio pieno, liberare spazio", Settings.ACTION_INTERNAL_STORAGE_SETTINGS),
    Luogo("notifiche", "Notifiche", null, "avvisi, pallini", Settings.ACTION_ALL_APPS_NOTIFICATION_SETTINGS, Settings.ACTION_APPLICATION_SETTINGS),
    Luogo("app", "App installate", null, "applicazioni, programmi, disinstallare, cancellare app", Settings.ACTION_MANAGE_APPLICATIONS_SETTINGS),
    Luogo("predefinite", "App predefinite", null, "app iniziale, browser predefinito, aprire con", Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS),
    Luogo("posizione", "Posizione", null, "gps, geolocalizzazione, dove sono", Settings.ACTION_LOCATION_SOURCE_SETTINGS),
    Luogo("sicurezza", "Blocco schermo", "Sicurezza", "pin, impronta, password, sblocco, volto, codice, segno", Settings.ACTION_SECURITY_SETTINGS),
    Luogo("privacy", "Privacy", null, "permessi, autorizzazioni", Settings.ACTION_PRIVACY_SETTINGS),
    Luogo("account", "Account", null, "account google, sincronizzazione, profilo", Settings.ACTION_SYNC_SETTINGS),
    Luogo("lingua", "Lingua del telefono", null, "italiano, inglese, traduzione", Settings.ACTION_LOCALE_SETTINGS),
    Luogo("tastiera", "Tastiera", null, "correttore, correzione, dettatura", Settings.ACTION_INPUT_METHOD_SETTINGS),
    Luogo("ora", "Data e ora", null, "orario, fuso orario, ora legale", Settings.ACTION_DATE_SETTINGS),
    Luogo("accessibilita", "Vista e udito", "Accessibilità", "ingrandire, lettura dello schermo, talkback, sordo, contrasto", Settings.ACTION_ACCESSIBILITY_SETTINGS),
    Luogo("nfc", "Pagare col telefono", "NFC", "contactless, pagamenti", Settings.ACTION_NFC_SETTINGS),
    Luogo("stampa", "Stampante", "Stampa", "stampare", Settings.ACTION_PRINT_SETTINGS),
    Luogo("tv", "Schermo sulla TV", "Trasmetti", "televisione, tele, duplicare schermo, proiettare", Settings.ACTION_CAST_SETTINGS),
    Luogo("vpn", "VPN", null, "rete privata", Settings.ACTION_VPN_SETTINGS),
    Luogo("aggiornamento", "Aggiornamento del telefono", null, "aggiornare, versione di android", "android.settings.SYSTEM_UPDATE_SETTINGS", Settings.ACTION_DEVICE_INFO_SETTINGS),
    Luogo("telefono", "Informazioni sul telefono", null, "modello, imei, seriale, mio numero", Settings.ACTION_DEVICE_INFO_SETTINGS),
)

class FonteImpostazioni(private val contesto: Context) : FonteDiRicerca {
    override val nome = NOME

    override suspend fun aggiorna(tabella: TabellaDiRicerca) {
        val icona = Intent(Settings.ACTION_SETTINGS).resolveActivity(contesto.packageManager)?.let { Icona.App(it.packageName) }
        tabella.scrivi(NOME, LUOGHI.mapNotNull { luogo ->
            luogo.azioni.map(::Intent).firstOrNull { it.resolveActivity(contesto.packageManager) != null }?.let { luogo.voce(it.toUri(Intent.URI_INTENT_SCHEME), icona) }
        })
    }

    companion object {
        const val NOME = "impostazioni"
    }
}
