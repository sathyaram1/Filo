package red.filo.app.aree.azioni

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.CalendarContract
import android.provider.CalendarContract.Events
import android.provider.Settings
import androidx.core.net.toUri
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import org.json.JSONObject
import red.filo.app.comune.contratti.Anteprima
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.Seguito

// Le azioni che aprono qualcosa già pronto e si fermano lì: mappe, evento, pannelli, link, impostazioni.

internal class ApriMappe(telefono: Telefono) : AzioneDelTelefono(telefono) {
    override val nome = "apri_mappe"
    override val descrizione = "Apre le mappe su una meta. Se l'utente dice «lì» e non è chiaro quale indirizzo intende, chiedilo."
    override val parametri = listOf(Parametro("meta", "L'indirizzo o il luogo, per intero: via, numero e città se si sanno"))
    override val costo = Costo.SI_DISFA
    override val portaFuori = true

    override suspend fun anteprima(argomenti: JSONObject) = argomenti.testo("meta")?.let { Anteprima("Aprire le mappe su: $it", "Apri", argomenti) }

    override suspend fun fai(argomenti: JSONObject): EsitoAzione {
        val meta = argomenti.testo("meta") ?: return EsitoAzione.NonRiuscita("Dove? Scrivi l'indirizzo o il nome del posto")
        val mappe = Intent(Intent.ACTION_VIEW, "geo:0,0?q=${Uri.encode(meta)}".toUri())
        val aperto = telefono.apri(mappe, Intent(Intent.ACTION_VIEW, "https://www.google.com/maps/search/?api=1&query=${Uri.encode(meta)}".toUri()))
            ?: return EsitoAzione.NonRiuscita("Su questo telefono non c'è un'app di mappe né un browser")
        val riapri = argomenti.seguito("Apri", resta = true)
        return EsitoAzione.Fatta(if (aperto === mappe) "Aperte le mappe su: $meta" else "Aperta la mappa nel browser su: $meta", tocco = riapri, seguiti = listOf(riapri))
    }
}

internal class PreparaEvento(telefono: Telefono) : AzioneDelTelefono(telefono) {
    override val nome = "prepara_evento"
    override val descrizione = "Apre il calendario con un evento già compilato. Non lo salva: lo fa l'utente. Non legge gli eventi che ci sono."
    override val parametri = listOf(
        Parametro("titolo", "Di cosa si tratta"),
        Parametro("inizio", "AAAA-MM-GGTHH:MM, o AAAA-MM-GG se dura tutto il giorno o l'ora non si sa"),
        Parametro("fine", "Come inizio. Vuoto se non è stata detta", obbligatorio = false),
        Parametro("luogo", "L'indirizzo o il posto", obbligatorio = false),
        Parametro("note", "Il resto che serve ricordare", obbligatorio = false),
    )
    override val costo = Costo.SI_DISFA

    /** Con [ora] nulla dura tutto il giorno. */
    private class Momento(val giorno: LocalDate, val ora: LocalDateTime?)

    private fun leggi(testo: String?): Momento? {
        val scritto = testo?.replace(' ', 'T') ?: return null
        runCatching { LocalDate.parse(scritto) }.getOrNull()?.let { return Momento(it, null) }
        val ora = runCatching { LocalDateTime.parse(scritto) }.recoverCatching { OffsetDateTime.parse(scritto).atZoneSameInstant(ZoneId.systemDefault()).toLocalDateTime() }.getOrNull()
        return ora?.let { Momento(it.toLocalDate(), it) }
    }

    private fun detto(a: JSONObject, inizio: Momento, fine: Momento?): String {
        val oggi = telefono.adesso().ora().toLocalDate()
        val finisce = when {
            fine == null -> null
            fine.giorno != inizio.giorno -> "fino a ${fine.giorno.detto(oggi)}" + fine.ora?.let { ", ${it.toLocalTime().inOre()}" }.orEmpty()
            else -> fine.ora?.let { "fino alle ${it.toLocalTime().inOre()}" }
        }
        return listOfNotNull(inizio.giorno.detto(oggi), inizio.ora?.toLocalTime()?.inOre() ?: "tutto il giorno", finisce, a.testo("titolo"), a.testo("luogo")).joinToString(", ")
    }

    /** Quando finisce. Uno già passato mentre lo si chiede si vuole segnare lo stesso: passato è quello che ha aspettato troppo. */
    override fun momento(argomenti: JSONObject): Long? {
        fun Momento.comincia() = (ora ?: giorno.atStartOfDay()).atZone(ZoneId.systemDefault()).millis
        fun Momento.oltre() = ora?.let { it.plusHours(1).atZone(ZoneId.systemDefault()).millis } ?: giorno.plusDays(1).atStartOfDay(ZoneId.systemDefault()).millis
        val inizio = leggi(argomenti.testo("inizio")) ?: return null
        val doveaVenire = (if (inizio.ora == null) inizio.oltre() else inizio.comincia()) >= argomenti.scritta(telefono)
        if (!doveaVenire) return null
        // Una fine scritta al rovescio non lo fa sembrare passato: è un altro errore, e ha la sua frase.
        return leggi(argomenti.testo("fine"))?.let { if (it.ora != null) it.comincia() else it.oltre() }?.coerceAtLeast(inizio.comincia()) ?: inizio.oltre()
    }

    override suspend fun anteprima(argomenti: JSONObject): Anteprima? =
        leggi(argomenti.testo("inizio"))?.let {
            Anteprima("Evento: ${detto(argomenti, it, leggi(argomenti.testo("fine")))}" + argomenti.testo("note")?.let { n -> "\nNote: $n" }.orEmpty(), "Prepara", argomenti)
        }

    override suspend fun fai(argomenti: JSONObject): EsitoAzione {
        val inizio = leggi(argomenti.testo("inizio")) ?: return EsitoAzione.NonRiuscita("Quando? Aggiungi il giorno, e l'ora se c'è")
        val fine = leggi(argomenti.testo("fine"))
        val alRovescio = fine != null && (fine.giorno < inizio.giorno || fine.ora != null && inizio.ora != null && fine.ora <= inizio.ora)
        if (alRovescio) return EsitoAzione.NonRiuscita("La fine viene prima dell'inizio: riscrivi quando comincia e quando finisce")
        val intento = Intent(Intent.ACTION_INSERT, Events.CONTENT_URI)
            .putExtra(Events.TITLE, argomenti.testo("titolo")).putExtra(Events.EVENT_LOCATION, argomenti.testo("luogo")).putExtra(Events.DESCRIPTION, argomenti.testo("note"))
        if (inizio.ora == null) {
            // Per il calendario un giorno intero va da mezzanotte a mezzanotte di Greenwich, e la fine è il giorno dopo l'ultimo.
            intento.putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, true).putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, inizio.giorno.atStartOfDay(ZoneOffset.UTC).millis)
            if (fine != null && fine.giorno > inizio.giorno) intento.putExtra(CalendarContract.EXTRA_EVENT_END_TIME, fine.giorno.plusDays(1).atStartOfDay(ZoneOffset.UTC).millis)
        } else {
            fun LocalDateTime.millis() = atZone(ZoneId.systemDefault()).millis
            intento.putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, inizio.ora.millis())
                .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, (fine?.ora ?: inizio.ora.plusHours(1)).millis())
        }
        telefono.apri(intento) ?: return EsitoAzione.NonRiuscita(
            "Su questo telefono non c'è un calendario che prende eventi da Filo",
            listOf(Seguito("Cerca un calendario", "apri_app", JSONObject().put("nome", "calendario").put(NEL_NEGOZIO, true).toString(), resta = true)),
        )
        val riapri = argomenti.seguito("Apri", resta = true)
        return EsitoAzione.Fatta(
            "Evento preparato: ${detto(argomenti, inizio, fine)}",
            ricevuta = "preparato", dopo = "Se l'hai salvato, toglilo dal calendario", tocco = riapri, seguiti = listOf(riapri),
        )
    }

    /** Un evento non salvato non lascia niente: si toglie la riga, e il suo [Seguito] che lo riaprirebbe. */
    override suspend fun annulla(ricevuta: String) = true
}

internal class ApriPannello(telefono: Telefono) : AzioneDelTelefono(telefono) {
    private enum class Pannello(val detto: String, val intenti: () -> List<Intent>) {
        WIFI("il pannello del Wi-Fi", { listOfNotNull(Settings.Panel.ACTION_WIFI.dalla(29), Settings.ACTION_WIFI_SETTINGS).map(::Intent) }),
        BLUETOOTH("il pannello del Bluetooth", { listOf(Intent(Settings.ACTION_BLUETOOTH_SETTINGS)) }),
        DATI("il pannello dei dati", { listOfNotNull(Settings.Panel.ACTION_INTERNET_CONNECTIVITY.dalla(29), Settings.ACTION_DATA_ROAMING_SETTINGS, Settings.ACTION_WIRELESS_SETTINGS).map(::Intent) }),
        AEREO("il pannello della modalità aereo", { listOf(Settings.ACTION_AIRPLANE_MODE_SETTINGS, Settings.ACTION_WIRELESS_SETTINGS).map(::Intent) }),
    }

    override val nome = "apri_pannello"
    override val descrizione = "Apre il pannello di Wi-Fi, Bluetooth, dati del telefono o modalità aereo. Accenderli o spegnerli tocca all'utente: Android non lo lascia fare a un'app."
    override val parametri = listOf(Parametro("cosa", "Quale pannello", scelte = Pannello.entries.map { it.name.lowercase() }))
    override val costo = Costo.SI_DISFA

    private fun quale(a: JSONObject) = Pannello.entries.find { it.name.lowercase() == a.testo("cosa") }

    override suspend fun anteprima(argomenti: JSONObject) = quale(argomenti)?.let { Anteprima("Aprire ${it.detto}", "Apri", argomenti) }

    override suspend fun fai(argomenti: JSONObject): EsitoAzione {
        val pannello = quale(argomenti) ?: return EsitoAzione.NonRiuscita("Quale pannello: Wi-Fi, Bluetooth, dati o modalità aereo?")
        telefono.apri(*pannello.intenti().toTypedArray(), Intent(Settings.ACTION_SETTINGS)) ?: return EsitoAzione.NonRiuscita("Il telefono non ha aperto ${pannello.detto}")
        val riapri = argomenti.seguito("Apri", resta = true)
        return EsitoAzione.Fatta("Aperto ${pannello.detto}: lo cambi da lì", tocco = riapri, seguiti = listOf(riapri))
    }
}

private fun String.dalla(versione: Int) = takeIf { Build.VERSION.SDK_INT >= versione }

internal class ApriLink(telefono: Telefono) : AzioneDelTelefono(telefono) {
    override val nome = "apri_link"
    override val descrizione = "Apre un sito nel browser."
    override val parametri = listOf(Parametro("indirizzo", "L'indirizzo del sito, http o https"))
    override val costo = Costo.SI_DISFA
    override val portaFuori = true

    /** Solo siti: `intent:`, `tel:` e gli altri possono comandare un'app. */
    private fun sito(a: JSONObject): HttpUrl? {
        val scritto = a.testo("indirizzo") ?: return null
        return scritto.toHttpUrlOrNull() ?: SENZA_HTTP.matchEntire(scritto)?.let { "https://$scritto".toHttpUrlOrNull() }
    }

    override suspend fun anteprima(argomenti: JSONObject) = sito(argomenti)?.let { Anteprima("Aprire ${it.host}: $it", "Apri", argomenti) }

    override suspend fun fai(argomenti: JSONObject): EsitoAzione {
        val sito = sito(argomenti) ?: return EsitoAzione.NonRiuscita("Non è l'indirizzo di un sito: Filo apre solo quelli")
        telefono.apri(Intent(Intent.ACTION_VIEW, sito.toString().toUri()).addCategory(Intent.CATEGORY_BROWSABLE))
            ?: return EsitoAzione.NonRiuscita("Su questo telefono non c'è un browser")
        val riapri = argomenti.seguito("Apri", resta = true)
        return EsitoAzione.Fatta("Aperto ${sito.host}", tocco = riapri, seguiti = listOf(riapri))
    }

    private companion object {
        val SENZA_HTTP = Regex("""[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+([/:?#]\S*)?""")
    }
}

internal class ApriImpostazioni(telefono: Telefono) : AzioneDelTelefono(telefono) {
    /** [azione]: quella di Android; le poche scritte per esteso ci sono sui telefoni ma non fra i nomi per le app. */
    private enum class Pagina(val detta: String, val azione: String) {
        SCHERMO("dello schermo", Settings.ACTION_DISPLAY_SETTINGS),
        SUONI("dei suoni", Settings.ACTION_SOUND_SETTINGS),
        BATTERIA("della batteria", Intent.ACTION_POWER_USAGE_SUMMARY),
        RISPARMIO_ENERGETICO("del risparmio energetico", Settings.ACTION_BATTERY_SAVER_SETTINGS),
        APP("delle app", Settings.ACTION_MANAGE_APPLICATIONS_SETTINGS),
        APP_PREDEFINITE("delle app predefinite", Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS),
        NOTIFICHE("delle notifiche", "android.settings.NOTIFICATION_SETTINGS"),
        ECCEZIONI_NON_DISTURBARE("di chi può passare con «Non disturbare»", Settings.ACTION_ZEN_MODE_PRIORITY_SETTINGS),
        POSIZIONE("della posizione", Settings.ACTION_LOCATION_SOURCE_SETTINGS),
        SICUREZZA("della sicurezza", Settings.ACTION_SECURITY_SETTINGS),
        PRIVACY("della privacy", Settings.ACTION_PRIVACY_SETTINGS),
        ACCOUNT("degli account", Settings.ACTION_SYNC_SETTINGS),
        LINGUA("della lingua", Settings.ACTION_LOCALE_SETTINGS),
        TASTIERA("della tastiera", Settings.ACTION_INPUT_METHOD_SETTINGS),
        DATA_E_ORA("di data e ora", Settings.ACTION_DATE_SETTINGS),
        MEMORIA("dello spazio di archiviazione", Settings.ACTION_INTERNAL_STORAGE_SETTINGS),
        ACCESSIBILITA("dell'accessibilità", Settings.ACTION_ACCESSIBILITY_SETTINGS),
        RETE("della rete", Settings.ACTION_WIRELESS_SETTINGS),
        HOTSPOT("dell'hotspot", "android.settings.TETHER_SETTINGS"),
        VPN("della VPN", Settings.ACTION_VPN_SETTINGS),
        NFC("dei pagamenti senza contatto", Settings.ACTION_NFC_SETTINGS),
        STAMPA("della stampa", Settings.ACTION_PRINT_SETTINGS),
        AGGIORNAMENTI("degli aggiornamenti", "android.settings.SYSTEM_UPDATE_SETTINGS"),
        INFORMAZIONI("delle informazioni sul telefono", Settings.ACTION_DEVICE_INFO_SETTINGS),
    }

    override val nome = "apri_impostazioni"
    override val descrizione = "Apre una pagina delle impostazioni del telefono. La apre soltanto: cambiare la voce tocca all'utente. Wi-Fi, Bluetooth, dati e modalità aereo hanno apri_pannello."
    override val parametri = listOf(Parametro("pagina", "Quale. Vuoto per aprirle dall'inizio", obbligatorio = false, scelte = Pagina.entries.map { it.name.lowercase() }))
    override val costo = Costo.SI_DISFA

    private fun quale(a: JSONObject) = Pagina.entries.find { it.name.lowercase() == a.testo("pagina") }

    override suspend fun anteprima(argomenti: JSONObject) = Anteprima("Aprire " + (quale(argomenti)?.let { "la pagina ${it.detta}" } ?: "le impostazioni"), "Apri", argomenti)

    override suspend fun fai(argomenti: JSONObject): EsitoAzione {
        val pagina = quale(argomenti)
        val tutte = Intent(Settings.ACTION_SETTINGS)
        val aperto = telefono.apri(*listOfNotNull(pagina?.let { Intent(it.azione) }, tutte).toTypedArray()) ?: return EsitoAzione.NonRiuscita("Il telefono non ha aperto le impostazioni")
        val frase = when {
            aperto !== tutte -> "Aperta la pagina ${pagina!!.detta}"
            pagina != null -> "Su questo telefono la pagina ${pagina.detta} non si apre da sola: aperte le impostazioni dall'inizio"
            else -> "Aperte le impostazioni" + argomenti.testo("pagina")?.let { " dall'inizio: «$it» cercalo lì" }.orEmpty()
        }
        val riapri = argomenti.seguito("Apri", resta = true)
        return EsitoAzione.Fatta(frase, tocco = riapri, seguiti = listOf(riapri))
    }
}
