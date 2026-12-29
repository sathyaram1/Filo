package red.filo.app.comune.archivio

import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Bozza
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Icona
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.testoIntero

// Come le cose dei contratti stanno in una colonna. Ciò che è già scritto sui telefoni si deve leggere per sempre: un campo
// nuovo si aggiunge con un valore di partenza, un nome non si cambia. Sentinella: InTestoTest.

private fun oggetto(vararg campi: Pair<String, Any?>) = JSONObject().apply { campi.forEach { (nome, valore) -> if (valore != null) put(nome, valore) } }
private fun JSONObject.testo(nome: String) = if (isNull(nome)) null else getString(nome)
private fun JSONObject.numero(nome: String) = if (isNull(nome)) null else getLong(nome)
private fun JSONObject.intero(nome: String) = if (isNull(nome)) null else getInt(nome)
private fun <T> JSONArray.elenco(leggi: JSONArray.(Int) -> T) = List(length()) { leggi(it) }

private fun Allegato.inJson() = when (this) {
    is Allegato.Testo -> oggetto("tipo" to "testo", "testo" to testo)
    is Allegato.Link -> oggetto("tipo" to "link", "indirizzo" to indirizzo, "titolo" to titolo)
    is Allegato.Immagine -> oggetto(
        "tipo" to "immagine", "indirizzo" to indirizzo, "mime" to tipo, "nome" to nome, "senzaPosizione" to senzaPosizione.takeIf { it }, "pezzi" to pezzi.takeIf { it > 1 },
    )
    is Allegato.File -> oggetto(
        "tipo" to "file", "indirizzo" to indirizzo, "nome" to nome, "mime" to tipo, "dimensione" to dimensione, "pagine" to pagine, "da" to da, "a" to a, "unaVolta" to unaVolta.takeIf { it },
    )
}

private fun allegato(o: JSONObject): Allegato = when (val tipo = o.getString("tipo")) {
    "testo" -> Allegato.Testo(o.getString("testo"))
    "link" -> Allegato.Link(o.getString("indirizzo"), o.testo("titolo"))
    "immagine" -> Allegato.Immagine(o.getString("indirizzo"), o.getString("mime"), o.testo("nome"), o.optBoolean("senzaPosizione"), o.intero("pezzi") ?: 1)
    "file" -> Allegato.File(
        o.getString("indirizzo"), o.getString("nome"), o.getString("mime"), o.numero("dimensione"),
        o.intero("pagine"), o.intero("da"), o.intero("a"), o.optBoolean("unaVolta"),
    )
    else -> error("Allegato di un tipo sconosciuto: $tipo")
}

fun lasciateInTesto(lasciate: List<Bozza.Lasciata>): String =
    JSONArray(lasciate.map {
        oggetto("quando" to it.quando, "testo" to it.contenuto.testo, "allegati" to JSONArray(it.contenuto.allegati.map { a -> a.inJson() }), "aVoce" to it.contenuto.aVoce.takeIf { a -> a })
    }).toString()

/** Una frase che non si legge più non si porta via le altre. */
fun lasciateDaTesto(testo: String): List<Bozza.Lasciata> = JSONArray(testo).elenco { i ->
    runCatching {
        val o = getJSONObject(i)
        Bozza.Lasciata(o.getLong("quando"), Bozza.Contenuto(o.getString("testo"), o.getJSONArray("allegati").cheSiLeggono(), o.optBoolean("aVoce")))
    }.getOrNull()
}.filterNotNull()

/** Il pezzo che un argomento lascia scritto dentro `dati` e `allegati`: `JSONObject` ha la sua maniera di scrivere una «/». */
internal fun comeSta(chi: String): String = oggetto("chi" to chi).toString().removeSurrounding("{\"chi\":", "}")

fun allegatiInTesto(allegati: List<Allegato>): String = JSONArray(allegati.map { it.inJson() }).toString()
fun allegatiDaTesto(testo: String): List<Allegato> = JSONArray(testo).cheSiLeggono()

/** Un allegato che non si legge più non si porta via gli altri, né la frase a cui era attaccato. */
private fun JSONArray.cheSiLeggono(): List<Allegato> = elenco { runCatching { allegato(getJSONObject(it)) }.getOrNull() }.filterNotNull()

internal fun Icona.inTesto(): String = when (this) {
    is Icona.App -> oggetto("tipo" to "app", "pacchetto" to pacchetto, "attivita" to attivita, "profilo" to profilo)
    is Icona.Immagine -> oggetto("tipo" to "immagine", "indirizzo" to indirizzo)
}.toString()

internal fun iconaDaTesto(testo: String): Icona = JSONObject(testo).let {
    if (it.getString("tipo") == "app") Icona.App(it.getString("pacchetto"), it.testo("attivita"), it.numero("profilo")) else Icona.Immagine(it.getString("indirizzo"))
}

internal fun Apertura.inTesto(): String = when (this) {
    is Apertura.App -> oggetto("tipo" to "app", "pacchetto" to pacchetto, "attivita" to attivita, "profilo" to profilo)
    is Apertura.Intento -> oggetto("tipo" to "intento", "uri" to uri)
    is Apertura.Scorciatoia -> oggetto("tipo" to "scorciatoia", "pacchetto" to pacchetto, "id" to id)
    is Apertura.Schermata -> oggetto("tipo" to "schermata", "nome" to nome, "argomento" to argomento)
}.toString()

internal fun aperturaDaTesto(testo: String): Apertura = JSONObject(testo).let {
    when (val tipo = it.getString("tipo")) {
        "app" -> Apertura.App(it.getString("pacchetto"), it.getString("attivita"), it.numero("profilo"))
        "intento" -> Apertura.Intento(it.getString("uri"))
        "scorciatoia" -> Apertura.Scorciatoia(it.getString("pacchetto"), it.getString("id"))
        "schermata" -> Apertura.Schermata(it.getString("nome"), it.testo("argomento"))
        else -> error("Apertura di un tipo sconosciuto: $tipo")
    }
}

private fun Seguito.inJson() = oggetto("testo" to testo, "azione" to azione, "argomenti" to argomenti, "resta" to resta, "frase" to frase)
private fun seguito(o: JSONObject) =
    Seguito(o.getString("testo"), o.getString("azione"), o.getString("argomenti"), o.optBoolean("resta"), o.numero("frase"))

/** [testo]: ciò che si cerca. [dati]: il resto, col testo proprio della cosa (`solo`) quando si cerca anche altro. */
internal data class CosaScritta(val tipo: String, val testo: String, val dati: String)

private fun CosaNelFilo.solo(proprio: String) = "solo" to proprio.takeIf { it != testoIntero }

internal fun CosaNelFilo.scritta(): CosaScritta = when (this) {
    is CosaNelFilo.Domanda -> CosaScritta("domanda", testoIntero, oggetto("allegati" to JSONArray(allegati.map { it.inJson() }), solo(testo)).toString())
    is CosaNelFilo.Risposta -> CosaScritta(
        "risposta",
        testo,
        oggetto("finita" to finita, "errore" to errore?.name, "domanda" to domanda, "haLetto" to haLetto.takeIf { it }, "fonti" to fonti.takeIf { it.isNotEmpty() }?.let(::JSONArray)).toString(),
    )
    is CosaNelFilo.Azione -> CosaScritta(
        "azione",
        testo,
        oggetto(
            "azione" to disfa?.azione, "ricevuta" to disfa?.ricevuta, "annullata" to annullata,
            "parola" to disfa?.parola, "dopo" to disfa?.dopo,
            "tocco" to tocco?.inJson(), "seguiti" to JSONArray(seguiti.map { it.inJson() }), "daScegliere" to daScegliere,
            "domanda" to domanda, "aspetta" to aspetta.takeIf { it }, "haLetto" to haLetto.takeIf { it },
            "perche" to perche, "soloQui" to soloQui.takeIf { it },
        ).toString(),
    )
    is CosaNelFilo.Gruppo -> CosaScritta("gruppo", testoIntero, oggetto("quanti" to quanti, "righe" to JSONArray(righe), "riferimento" to riferimento, "schermata" to schermata, "soloQui" to soloQui, solo(titolo)).toString())
    is CosaNelFilo.Nota -> CosaScritta("nota", testo, "{}")
}

internal fun CosaScritta.letta(): CosaNelFilo {
    val o = JSONObject(dati)
    return when (tipo) {
        "domanda" -> CosaNelFilo.Domanda(o.testo("solo") ?: testo, o.getJSONArray("allegati").elenco { allegato(getJSONObject(it)) })
        "risposta" -> CosaNelFilo.Risposta(
            testo, o.getBoolean("finita"), o.testo("errore")?.let(ErroreModello::valueOf), o.numero("domanda"), o.optBoolean("haLetto"),
            o.optJSONArray("fonti")?.elenco { getString(it) }.orEmpty(),
        )
        "azione" -> CosaNelFilo.Azione(
            testo,
            o.testo("azione")?.let { Disfa(it, o.getString("ricevuta"), o.testo("parola") ?: Disfa.ANNULLA, o.testo("dopo")) },
            o.getBoolean("annullata"),
            o.optJSONObject("tocco")?.let(::seguito),
            o.optJSONArray("seguiti")?.elenco { seguito(getJSONObject(it)) }.orEmpty(),
            o.optBoolean("daScegliere"),
            o.numero("domanda"),
            o.optBoolean("aspetta"),
            o.optBoolean("haLetto"),
            o.testo("perche"),
            o.optBoolean("soloQui"),
        )
        "gruppo" -> CosaNelFilo.Gruppo(
            o.testo("solo") ?: testo, o.getInt("quanti"), o.getJSONArray("righe").elenco { getString(it) }, o.testo("riferimento"), o.testo("schermata"), o.optBoolean("soloQui", false),
        )
        "nota" -> CosaNelFilo.Nota(testo)
        else -> error("Evento di un tipo sconosciuto: $tipo")
    }
}
