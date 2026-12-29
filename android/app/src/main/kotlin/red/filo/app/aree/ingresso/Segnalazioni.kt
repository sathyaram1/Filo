package red.filo.app.aree.ingresso

import java.security.SecureRandom
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import org.json.JSONObject
import red.filo.app.comune.contratti.Impostazioni

/**
 * Chi ha risposto e non doveva, detto all'owner: il documento che manda il PC (`src/shared/contatoriServizio.js`), con dentro
 * solo il modello, il nome di chi ha servito e quante volte. Mai la domanda. Ne passa uno all'ora: gli altri aspettano.
 */
internal class Segnalazioni(private val impostazioni: Impostazioni, private val servizio: Servizio, private val versione: String, private val adesso: () -> Long) {
    @Synchronized
    fun aggiungi(modello: String, chi: String, perche: String) {
        val nome = chi.replace(FUORI_FORMA, "").trim().take(48).takeIf { it.isNotEmpty() && it.split(' ').size <= 4 } ?: "altro"
        val chiave = listOf("filo-chat", modello.takeIf(MODELLO::matches) ?: "altro", nome, perche, "personal").joinToString("|")
        scrivi(leggi().apply { put(chiave, optInt(chiave) + 1) })
    }

    suspend fun manda() {
        val conti = leggi().takeIf { it.length() > 0 } ?: return
        val ora = Instant.ofEpochMilli(adesso()).atZone(ZoneId.systemDefault())
        val giorno = ora.format(DateTimeFormatter.ISO_LOCAL_DATE)
        val quale = ora.format(DateTimeFormatter.ofPattern("HH"))
        fun testo(valore: String) = JSONObject().put("stringValue", valore)
        fun mappa(campi: JSONObject) = JSONObject().put("mapValue", JSONObject().put("fields", campi))
        val campi = JSONObject().put("v", JSONObject().put("integerValue", "1"))
            .put("pseudonimo", testo(pseudonimo())).put("giorno", testo(giorno)).put("mese", testo(giorno.take(7))).put("ora", testo(quale))
            .put("app", testo(versione.takeIf(VERSIONE::matches) ?: "0.0.0")).put("os", testo("altro"))
        VUOTE.forEach { campi.put(it, mappa(JSONObject())) }
        campi.put("politica_violata", mappa(JSONObject().also { m -> conti.keys().forEach { m.put(it, testo("${conti.getInt(it)}")) } }))
        if (servizio.crea("contatori-servizio", "${pseudonimo()}_${giorno}_$quale", campi) != true) return
        togli(conti)
    }

    /** Intanto può esserne arrivata un'altra. */
    @Synchronized
    private fun togli(mandati: JSONObject) = scrivi(
        leggi().also { rimasti ->
            mandati.keys().forEach { k -> (rimasti.optInt(k) - mandati.getInt(k)).let { if (it > 0) rimasti.put(k, it) else rimasti.remove(k) } }
        },
    )

    private fun leggi() = runCatching { JSONObject(impostazioni.leggi(DA_SEGNALARE)) }.getOrDefault(JSONObject())
    private fun scrivi(conti: JSONObject) { impostazioni.scrivi(DA_SEGNALARE, conti.toString()) }

    /** Un nome a caso: dice solo che due segnalazioni vengono dallo stesso telefono. */
    private fun pseudonimo(): String = impostazioni.leggi(PSEUDONIMO).ifEmpty {
        val caso = ByteArray(10).also(SecureRandom()::nextBytes).joinToString("") { "%02x".format(it) }
        impostazioni.scrivi(PSEUDONIMO, caso)
    }

    private companion object {
        val FUORI_FORMA = Regex("^[^A-Za-z0-9]+|[^A-Za-z0-9 ._-]")
        val MODELLO = Regex("[a-z0-9][a-z0-9._-]{0,59}/[a-z0-9][a-z0-9._-]{0,79}")
        val VERSIONE = Regex("""\d{1,4}\.\d{1,4}\.\d{1,6}""")

        /** Il server vuole tutti i campi: di questi il telefono non ha niente da dire. */
        val VUOTE = listOf(
            "servita_ignota", "nessun_host", "pesi_aperti", "zdr", "mai_partita", "ripiego", "chiave_fonte", "chiave_ripiego", "avviso_crediti", "saldo_spesa",
            "invito", "identita", "accesso", "f4", "f4_proposta", "coda_feedback",
        )
    }
}
