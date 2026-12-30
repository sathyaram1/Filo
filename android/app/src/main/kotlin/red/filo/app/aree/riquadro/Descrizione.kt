package red.filo.app.aree.riquadro

import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.pulito

// Com'è fatto il riquadro. Lo scrive il modello, e qui si controlla: solo parti note, dentro misure che stanno in una casa. Un
// testo resta testo, qualunque cosa ci sia scritta.

internal enum class Misura(val sp: Int) { PICCOLA(14), NORMALE(18), GRANDE(32), ENORME(64) }
internal enum class Colore { TESTO, TENUE, ACCENTO }
internal enum class Lato { SINISTRA, CENTRO, DESTRA, SPARSO }
internal enum class Fondo { NESSUNO, VELO, BORDO }

internal sealed interface Cosa {
    data class Ora(val secondi: Boolean = false, val zona: String? = null, val citta: String? = null) : Cosa
    data class Data(val lunga: Boolean = true) : Cosa

    /** [lat] e [lon] con un decimale: una zona di una decina di chilometri, ed è tutto ciò che il servizio del meteo riceve. */
    data class Meteo(val citta: String, val lat: Double, val lon: Double, val quando: Quando = Quando.ADESSO) : Cosa {
        enum class Quando { ADESSO, OGGI, DOMANI }
    }

    data class Impegno(val quanti: Int = 1) : Cosa
    data object Batteria : Cosa

    /** [verso]: AAAA-MM-GG, o con l'ora AAAA-MM-GGTHH:MM. */
    data class Conto(val verso: String, val nome: String) : Cosa
    data class Quotazione(val di: String, val valuta: String) : Cosa
    data class Testo(val testo: String) : Cosa
    data class Passi(val passi: List<Passo>) : Cosa
    data class Passo(val testo: String, val fatto: Boolean = false)
}

internal data class Parte(val cosa: Cosa, val misura: Misura = Misura.NORMALE, val colore: Colore = Colore.TESTO)

internal data class Descrizione(val nome: String, val righe: List<List<Parte>>, val lato: Lato = Lato.SINISTRA, val fondo: Fondo = Fondo.NESSUNO) {
    val parti get() = righe.flatten()

    /** Se è lo stesso riquadro, a parte i passi segnati nel frattempo. */
    fun comE(altra: Descrizione) = senzaFatti() == altra.senzaFatti()
    private fun senzaFatti() = conPassi { it.copy(fatto = false) }

    fun conPassi(come: (Cosa.Passo) -> Cosa.Passo) = copy(righe = righe.map { r -> r.map { p -> (p.cosa as? Cosa.Passi)?.let { c -> p.copy(cosa = Cosa.Passi(c.passi.map(come))) } ?: p } })

    /** [riga] e [posto]: dove sta la lista. [quale]: il passo toccato. */
    fun segna(riga: Int, posto: Int, quale: Int) = copy(righe = righe.mapIndexed { r, parti ->
        parti.mapIndexed { p, parte ->
            val lista = parte.cosa as? Cosa.Passi
            if (r != riga || p != posto || lista == null) parte else parte.copy(cosa = Cosa.Passi(lista.passi.mapIndexed { i, x -> if (i == quale) x.copy(fatto = !x.fatto) else x }))
        }
    })
}

/** [message]: cosa non va, letto da chi usa il telefono e dal modello che riprova. */
internal class Rifiuto(motivo: String) : Exception(motivo)

internal const val RIGHE_MASSIME = 4
internal const val PARTI_PER_RIGA = 3
internal const val PASSI_MASSIMI = 8
internal const val TESTO_MASSIMO = 200
private const val NOME_MASSIMO = 40

/** Le criptovalute che il servizio delle quotazioni conosce di sicuro, e le valute della Banca centrale europea. */
internal val CRIPTO = setOf("BTC", "ETH", "SOL", "XRP", "ADA", "DOGE", "LTC", "DOT", "LINK", "AVAX")
internal val VALUTE = setOf(
    "EUR", "USD", "GBP", "CHF", "JPY", "AUD", "BRL", "CAD", "CNY", "CZK", "DKK", "HKD", "HUF", "IDR", "ILS", "INR", "ISK",
    "KRW", "MXN", "MYR", "NOK", "NZD", "PHP", "PLN", "RON", "SEK", "SGD", "THB", "TRY", "ZAR",
)

/** Lancia [Rifiuto] se [json] non è un riquadro. */
internal fun leggiDescrizione(json: String): Descrizione = leggiDescrizione(runCatching { JSONObject(json) }.getOrNull() ?: throw Rifiuto("Il riquadro è scritto male"))

internal fun leggiDescrizione(o: JSONObject): Descrizione {
    val righe = (o.optJSONArray("righe") ?: throw Rifiuto("Il riquadro è scritto male")).tutti { riga ->
        // Una parte sola fuori dalla sua riga si capisce lo stesso.
        ((riga as? JSONArray) ?: JSONArray().put(riga)).tutti { p -> parte(p as? JSONObject ?: throw Rifiuto("Il riquadro è scritto male")) }
    }.filter { it.isNotEmpty() }
    if (righe.isEmpty()) throw Rifiuto("Il riquadro è vuoto")
    if (righe.size > RIGHE_MASSIME) throw Rifiuto("Il riquadro ha ${righe.size} righe: ce ne stanno al massimo $RIGHE_MASSIME")
    righe.maxOf { it.size }.let { if (it > PARTI_PER_RIGA) throw Rifiuto("Una riga del riquadro ha $it cose: ce ne stanno al massimo $PARTI_PER_RIGA") }
    return Descrizione(o.testo("nome", NOME_MASSIMO, "il nome").ifEmpty { "Riquadro" }, righe, o.scelta("allinea", Lato.SINISTRA), o.scelta("fondo", Fondo.NESSUNO))
}

private fun parte(p: JSONObject): Parte {
    val cosa = when (val tipo = p.optString("parte")) {
        "ora" -> {
            val zona = p.testo("fuso", 60, "il fuso").ifEmpty { null }
            if (zona != null && runCatching { ZoneId.of(zona) }.isFailure) throw Rifiuto("Non conosco il fuso orario «$zona»")
            Cosa.Ora(p.optBoolean("secondi"), zona, p.testo("citta", NOME_MASSIMO, "la città").ifEmpty { null })
        }
        "data" -> Cosa.Data(p.optString("forma") != "breve")
        "meteo" -> {
            val citta = p.testo("citta", NOME_MASSIMO, "la città").ifEmpty { throw Rifiuto("Per il meteo mi serve la città") }
            val (lat, lon) = p.optDouble("lat") to p.optDouble("lon")
            if (!(lat in -90.0..90.0 && lon in -180.0..180.0)) throw Rifiuto("Non so dove sta $citta")
            Cosa.Meteo(citta, lat.zona(), lon.zona(), p.scelta("quando", Cosa.Meteo.Quando.ADESSO))
        }
        "impegno" -> Cosa.Impegno(p.optInt("quanti", 1).coerceAtLeast(1).also { if (it > 3) throw Rifiuto("Gli impegni sono $it: ce ne stanno al massimo 3") })
        "batteria" -> Cosa.Batteria
        "conto" -> {
            val verso = p.optString("verso").trim()
            if (giorno(verso) == null && momento(verso) == null) throw Rifiuto("Per il conto alla rovescia mi serve la data")
            Cosa.Conto(verso, p.testo("nome", 60, "il nome del conto alla rovescia"))
        }
        "quotazione" -> {
            val (di, valuta) = p.optString("di").trim().uppercase() to p.optString("in").trim().uppercase().ifEmpty { "EUR" }
            if (valuta !in VALUTE || di !in VALUTE && di !in CRIPTO || di == valuta) throw Rifiuto("Non conosco la quotazione di ${di.pulito().take(20)}")
            Cosa.Quotazione(di, valuta)
        }
        "testo" -> Cosa.Testo(p.testo("testo", TESTO_MASSIMO, "il testo").ifEmpty { throw Rifiuto("Il testo è vuoto") })
        "passi" -> {
            val passi = (p.optJSONArray("passi") ?: JSONArray()).tutti { x ->
                val o = x as? JSONObject
                Cosa.Passo((o?.testo("testo", TESTO_MASSIMO, "un passo") ?: "$x".pulito().entro(TESTO_MASSIMO, "un passo")).ifEmpty { throw Rifiuto("Un passo è vuoto") }, o?.optBoolean("fatto") == true)
            }
            if (passi.isEmpty()) throw Rifiuto("La lista è vuota")
            if (passi.size > PASSI_MASSIMI) throw Rifiuto("I passi sono ${passi.size}: ce ne stanno al massimo $PASSI_MASSIMI")
            Cosa.Passi(passi)
        }
        else -> throw Rifiuto("Non so mostrare «${tipo.pulito().take(NOME_MASSIMO)}»")
    }
    return Parte(cosa, p.scelta("misura", Misura.NORMALE), p.scelta("colore", Colore.TESTO))
}

internal fun Descrizione.inJson(): JSONObject = JSONObject().put("nome", nome).put("allinea", lato.scritto).put("fondo", fondo.scritto)
    .put("righe", JSONArray(righe.map { r -> JSONArray(r.map { it.inJson() }) }))

private fun Parte.inJson(): JSONObject = JSONObject().put("misura", misura.scritto).put("colore", colore.scritto).apply {
    when (cosa) {
        is Cosa.Ora -> put("parte", "ora").put("secondi", cosa.secondi).putOpt("fuso", cosa.zona).putOpt("citta", cosa.citta)
        is Cosa.Data -> put("parte", "data").put("forma", if (cosa.lunga) "lunga" else "breve")
        is Cosa.Meteo -> put("parte", "meteo").put("citta", cosa.citta).put("lat", cosa.lat).put("lon", cosa.lon).put("quando", cosa.quando.scritto)
        is Cosa.Impegno -> put("parte", "impegno").put("quanti", cosa.quanti)
        Cosa.Batteria -> put("parte", "batteria")
        is Cosa.Conto -> put("parte", "conto").put("verso", cosa.verso).put("nome", cosa.nome)
        is Cosa.Quotazione -> put("parte", "quotazione").put("di", cosa.di).put("in", cosa.valuta)
        is Cosa.Testo -> put("parte", "testo").put("testo", cosa.testo)
        is Cosa.Passi -> put("parte", "passi").put("passi", JSONArray(cosa.passi.map { JSONObject().put("testo", it.testo).put("fatto", it.fatto) }))
    }
}

internal fun giorno(testo: String): LocalDate? = runCatching { LocalDate.parse(testo) }.getOrNull()
internal fun momento(testo: String): LocalDateTime? = runCatching { LocalDateTime.parse(testo.replace(' ', 'T')) }.getOrNull()

private fun Double.zona() = Math.round(this * 10) / 10.0
private fun <T> JSONArray.tutti(come: (Any) -> T): List<T> = List(length()) { come(get(it)) }
private fun JSONObject.testo(nome: String, massimo: Int, cosa: String) = (if (isNull(nome)) "" else optString(nome)).pulito().entro(massimo, cosa)
private fun String.entro(massimo: Int, cosa: String) = also { if (it.length > massimo) throw Rifiuto("È troppo lungo $cosa: $length lettere, ce ne stanno $massimo") }
private val Enum<*>.scritto get() = name.lowercase()

/** Un aspetto che non esiste non vale un rifiuto: si usa quello di sempre. */
private inline fun <reified E : Enum<E>> JSONObject.scelta(nome: String, partenza: E): E = optString(nome).trim().uppercase().let { v -> enumValues<E>().find { it.name == v } } ?: partenza
