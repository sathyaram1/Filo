package red.filo.app.aree.qr

import com.google.zxing.BarcodeFormat
import com.google.zxing.Result
import com.google.zxing.client.result.AddressBookParsedResult
import com.google.zxing.client.result.CalendarParsedResult
import com.google.zxing.client.result.EmailAddressParsedResult
import com.google.zxing.client.result.GeoParsedResult
import com.google.zxing.client.result.ResultParser
import com.google.zxing.client.result.SMSParsedResult
import com.google.zxing.client.result.TelParsedResult
import com.google.zxing.client.result.URIParsedResult
import com.google.zxing.client.result.WifiParsedResult

/** Cosa c'è scritto in un codice. L'ha scritto un estraneo: ciò che non si riconosce è testo da copiare, mai un comando. */
internal sealed interface Contenuto {
    class Sito(val indirizzo: Indirizzo) : Contenuto
    data class Negozio(val app: String?, val uri: String) : Contenuto
    data class Wifi(val rete: String, val password: String?, val chiusa: Chiusa, val nascosta: Boolean) : Contenuto {
        enum class Chiusa { APERTA, WPA, WPA3, ALTRO }
    }
    data class Persona(
        val nome: String, val telefoni: List<String>, val posta: List<String>, val azienda: String?, val ruolo: String?, val dove: List<String>, val siti: List<String>, val nota: String?,
    ) : Contenuto
    data class Telefono(val numero: String) : Contenuto
    data class Sms(val numeri: List<String>, val testo: String?) : Contenuto
    data class Posta(val a: List<String>, val copia: List<String>, val nascosti: List<String>, val oggetto: String?, val testo: String?) : Contenuto

    /** [oraDi]: l'orologio con cui è scritto, se il telefono non lo conosce e non ha potuto convertirlo. */
    data class Impegno(val titolo: String?, val inizio: Long, val fine: Long?, val tuttoIlGiorno: Boolean, val dove: String?, val nota: String?, val oraDi: String? = null) : Contenuto

    /** [punto]: latitudine e longitudine, nullo se c'è solo un indirizzo da cercare. */
    data class Luogo(val punto: String?, val nome: String?) : Contenuto

    /** [pacchetti]: le app fatte per quel pagamento. [uri]: per le altre, ciò che Android sa a chi dare. [sito]: se è anche una pagina. */
    data class Pagamento(val pacchetti: List<String>, val uri: String?, val sito: Indirizzo?) : Contenuto

    /** Il segreto di un accesso in due passaggi: chi lo legge entra. Non si mostra e non si scrive da nessuna parte. */
    data class Segreto(val uri: String) : Contenuto
    data class Testo(val testo: String) : Contenuto
}

internal fun contenutoDi(testo: String): Contenuto {
    val t = testo.trim()
    val schema = Regex("^([a-z][a-z0-9+.-]*):", RegexOption.IGNORE_CASE).find(t)?.groupValues?.get(1)?.lowercase()
    when (schema) {
        "http", "https" -> return Indirizzo.leggi(t)?.let(::webODiUnApp) ?: Contenuto.Testo(testo)
        // «URL:…», «URLTO:titolo:…»: l'indirizzo com'è scritto, senza il titolo.
        "url", "urlto" -> return Indirizzo.leggi(Regex("https?://.*", RegexOption.IGNORE_CASE).find(t)?.value ?: t.substringAfterLast(':'))?.let(::webODiUnApp) ?: Contenuto.Testo(testo)
        "otpauth", "otpauth-migration" -> return Contenuto.Segreto(t)
        "market" -> return Regex("[?&]id=([\\w.]+)").find(t)?.groupValues?.get(1).let { Contenuto.Negozio(it, if (it == null) t else "market://details?id=$it") }
        "geo" -> return luogo(t) ?: Contenuto.Testo(testo)
        "satispay" -> return Contenuto.Pagamento(listOf(SATISPAY), t, null)
        in MONETE -> return Contenuto.Pagamento(emptyList(), t, null)
    }
    if (t.startsWith("PAGOPA|")) return Contenuto.Pagamento(listOf(APP_IO), null, null)
    // Il bonifico europeo e i codici da cassa: nessuna app dichiara ad Android di saperli aprire.
    if (Regex("^BCD\\r?\\n00[12]\\r?\\n").containsMatchIn(t) || Regex("^000201.*6304[0-9A-Fa-f]{4}$").matches(t)) return Contenuto.Pagamento(emptyList(), null, null)
    Indirizzo.leggi(t)?.let { return webODiUnApp(it) }
    return runCatching { daZxing(testo) }.getOrNull() ?: Contenuto.Testo(testo)
}

private fun webODiUnApp(sito: Indirizzo): Contenuto {
    val host = sito.url.host.removePrefix("www.")
    val percorso = sito.url.encodedPath
    return when {
        sito.avvisi.any { it != Indirizzo.Avviso.NON_PROTETTO } -> Contenuto.Sito(sito)
        host == "play.google.com" && percorso.startsWith("/store/apps") -> Contenuto.Negozio(sito.url.queryParameter("id"), "${sito.url}")
        host == "satispay.com" && percorso.startsWith("/app/") -> Contenuto.Pagamento(listOf(SATISPAY), "${sito.url}", sito)
        host == "paypal.me" || host == "paypal.com" && (percorso.startsWith("/qrcodes/") || percorso.startsWith("/paypalme/")) -> Contenuto.Pagamento(listOf(PAYPAL), "${sito.url}", sito)
        else -> Contenuto.Sito(sito)
    }
}

private fun daZxing(testo: String): Contenuto? = when (val r = ResultParser.parseResult(Result(testo, null, emptyArray(), BarcodeFormat.QR_CODE))) {
    is WifiParsedResult -> r.ssid?.takeIf { it.isNotEmpty() }?.let { rete ->
        val password = r.password?.takeIf { it.isNotEmpty() }
        val come = r.networkEncryption.orEmpty().uppercase()
        val chiusa = when {
            r.eapMethod != null || "EAP" in come -> Contenuto.Wifi.Chiusa.ALTRO
            come.isEmpty() && password == null || come == "NOPASS" -> Contenuto.Wifi.Chiusa.APERTA
            // Chiusa e senza password: la rete c'è, ma da soli non ci si collega.
            password == null -> Contenuto.Wifi.Chiusa.ALTRO
            come.isEmpty() -> Contenuto.Wifi.Chiusa.WPA
            come == "SAE" || come == "WPA3" -> Contenuto.Wifi.Chiusa.WPA3
            come.startsWith("WPA") -> Contenuto.Wifi.Chiusa.WPA
            else -> Contenuto.Wifi.Chiusa.ALTRO
        }
        Contenuto.Wifi(rete, password, chiusa, r.isHidden)
    }
    is AddressBookParsedResult -> {
        val telefoni = r.phoneNumbers.pieni()
        val posta = r.emails.pieni()
        val azienda = r.org?.ifBlank { null }
        // Ciò che la scheda di Android non ha un posto per ricevere finisce nella nota: nel codice c'era.
        val nota = listOfNotNull(
            r.note?.ifBlank { null }, r.nicknames.pieni().ifEmpty { null }?.joinToString(prefix = "Soprannome: "), r.birthday?.ifBlank { null }?.let { "Compleanno: $it" }, r.instantMessenger?.ifBlank { null }?.let { "Chat: $it" },
        ).joinToString("\n").ifEmpty { null }
        (r.names.pieni().firstOrNull() ?: azienda ?: telefoni.firstOrNull() ?: posta.firstOrNull())?.let {
            Contenuto.Persona(it.replace(Regex("\\s+"), " "), telefoni, posta, azienda, r.title?.ifBlank { null }, r.addresses.pieni(), r.urLs.pieni(), nota)
        }
    }
    // Un numero con * o # è un comando per la rete del telefono, non qualcuno da chiamare.
    is TelParsedResult -> r.number.comeNumero()?.let(Contenuto::Telefono)
    is SMSParsedResult -> r.numbers.pieni().flatMap { it.split(',', ';') }.filter(String::isNotBlank).map { it.comeNumero() ?: return null }.ifEmpty { null }?.let { numeri ->
        Contenuto.Sms(numeri, listOfNotNull(r.subject, r.body).filter(String::isNotBlank).joinToString("\n").ifEmpty { null })
    }
    is EmailAddressParsedResult -> {
        // Se uno solo non è un indirizzo si copia tutto: mandarla agli altri senza dirlo sarebbe peggio.
        val (a, copia, nascosti) = listOf(r.tos, r.cCs, r.bcCs).map { tutti -> tutti.pieni().onEach { if (!UN_INDIRIZZO.matches(it)) return null } }
        if (a.isEmpty()) null else Contenuto.Posta(a, copia, nascosti, r.subject?.ifBlank { null }, r.body?.ifBlank { null })
    }
    is CalendarParsedResult -> r.startTimestamp.takeIf { it > 0 }?.let { impegno(r, testo) }
    // A ciò che è scritto senza schema la libreria mette http davanti: qui si legge com'era.
    is URIParsedResult -> Indirizzo.leggi(if (r.uri in testo) r.uri else r.uri.removePrefix("http://"))?.let(::webODiUnApp)
    else -> null
}

/**
 * `geo:41.9,12.5;u=35?q=Colosseo`. Android legge due cose dopo la `q`: il nome da dare a quel punto, anche nella forma
 * `41.9,12.5(Colosseo)`, e con le coordinate a zero l'indirizzo da cercare.
 */
private fun luogo(testo: String): Contenuto? {
    val (primo, secondo, dopo) = Regex("""geo:([-+0-9.]+),([-+0-9.]+)(?:[,;][^?]*)?(?:\?(.*))?""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)).matchEntire(testo)?.destructured ?: return null
    fun punto(a: String, b: String) = (a.toDoubleOrNull()?.takeIf { it in -90.0..90.0 } ?: return null) to (b.toDoubleOrNull()?.takeIf { it in -180.0..180.0 } ?: return null)
    val punto = punto(primo, secondo) ?: return null
    val cercato = dopo.split('&').firstOrNull { it.startsWith("q=", ignoreCase = true) }?.drop(2)?.replace('+', ' ')?.let(Uri::decode)?.trim()?.ifEmpty { null }
    val (a, b, nome) = Regex("""([-+0-9.]+),\s*([-+0-9.]+)\s*(?:\((.*)\))?""", RegexOption.DOT_MATCHES_ALL).matchEntire(cercato.orEmpty())?.destructured
        ?: return Contenuto.Luogo(punto.takeIf { it != 0.0 to 0.0 || cercato == null }?.inParole(), cercato)
    return Contenuto.Luogo((punto(a, b) ?: punto).inParole(), nome.trim().ifEmpty { null })
}

private fun Pair<Double, Double>.inParole() = "$first,$second"

private fun impegno(r: CalendarParsedResult, testo: String): Contenuto.Impegno {
    var oraDi: String? = null
    // La libreria legge l'ora scritta come se fosse quella del telefono, e di che Paese è non lo dice.
    val evento = testo.substringAfter("BEGIN:VEVENT")
    fun daLi(campo: String, quando: Long): Long {
        val (dove, giorno) = Regex("""^$campo;(?:[^:\r\n]*;)?TZID=("[^"\r\n]*"|[^:;\r\n]*)[^:\r\n]*:(\d{8}T\d{6})(?!Z)""", setOf(RegexOption.IGNORE_CASE, RegexOption.MULTILINE)).find(evento)?.destructured ?: return quando
        val zona = zonaDi(dove.trim('"', ' ')) ?: return quando.also { oraDi = dove.trim('"', ' ') }
        return LocalDateTime.parse(giorno, DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss")).atZone(zona).toInstant().toEpochMilli()
    }
    val inizio = daLi("DTSTART", r.startTimestamp)
    val scritta = daLi("DTEND", r.endTimestamp)
    // Senza un DTEND la fine viene dalla durata, che va contata dall'inizio giusto.
    val fine = if (scritta == r.endTimestamp && !Regex("(?im)^DTEND[;:]").containsMatchIn(evento)) r.endTimestamp + (inizio - r.startTimestamp) else scritta
    val nota = listOfNotNull(r.description?.ifBlank { null }, r.organizer?.ifBlank { null }?.let { "Organizza: $it" }, r.attendees.pieni().ifEmpty { null }?.joinToString(prefix = "Invitati: "))
    return Contenuto.Impegno(r.summary?.ifBlank { null }, inizio, fine.takeIf { r.endTimestamp > 0 && it > inizio }, r.isStartAllDay, r.location?.ifBlank { null }, nota.joinToString("\n").ifEmpty { null }, oraDi)
}

/** «Europe/Rome», «/esempio.org/Europe/Rome», e «W. Europe Standard Time», che è il nome che le dà Windows. */
private fun zonaDi(nome: String): ZoneId? {
    val pezzi = nome.split('/').filter { it.isNotEmpty() }
    val nomi = pezzi.indices.map { pezzi.drop(it).joinToString("/") } + listOfNotNull(TimeZone.getIDForWindowsID(nome, null))
    return nomi.firstNotNullOfOrNull { n -> runCatching { ZoneId.of(n) }.getOrNull() }
}

private fun Array<String?>?.pieni(): List<String> = this?.mapNotNull { it?.trim()?.ifEmpty { null } } ?: emptyList()

private fun String.comeNumero(): String? = trim().takeIf { Regex("\\+?[0-9 ()./-]{2,30}").matches(it) }

private const val SATISPAY = "com.satispay.customer"
private const val APP_IO = "it.pagopa.io.app"
private const val PAYPAL = "com.paypal.android.p2pmobile"
private val MONETE = setOf("bitcoin", "lightning", "ethereum", "upi", "payto")

/** Come si mostra un testo di altri: senza i segni che non si vedono, e senza quelli che girano la scrittura al contrario. */
internal fun String.pulito(): String = buildString {
    var i = 0
    while (i < this@pulito.length) {
        val c = this@pulito.codePointAt(i)
        i += Character.charCount(c)
        when (Character.getType(c).toByte()) {
            Character.FORMAT, Character.PRIVATE_USE, Character.SURROGATE, Character.UNASSIGNED -> Unit
            Character.CONTROL, Character.LINE_SEPARATOR, Character.PARAGRAPH_SEPARATOR, Character.SPACE_SEPARATOR -> if (!endsWith(' ')) append(' ')
            else -> appendCodePoint(c)
        }
    }
}.trim()

/** Un taglio si vede sempre. */
internal fun String.taglia(quanto: Int): String = if (length <= quanto) this else take(quanto - 1).trimEnd().trimEnd { it.isHighSurrogate() } + "…"
