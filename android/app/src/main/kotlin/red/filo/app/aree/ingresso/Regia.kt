package red.filo.app.aree.ingresso

import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.contratti.Leggera
import red.filo.app.comune.contratti.ModelloDelPosto
import red.filo.app.comune.contratti.Regia

// Cosa ha deciso l'owner per tutti, letto da `config/models` come fa il PC (`defaultsStore.js`, `profiloLeggero.js`): i
// modelli, quello di quando resta poco, i fornitori esclusi. Sul telefono valgono solo i modelli di Anthropic.

private const val OPUS = "anthropic/claude-opus-5.6"
private const val SONNET = "anthropic/claude-sonnet-5.5"
private const val HAIKU = "anthropic/claude-haiku-5.5"

/** Quelli di `DEFAULT_EXCLUDED_PROVIDERS` in `src/shared/politicaModelli.js` (sentinella in tests/unit/android.test.mjs). */
internal val ESCLUSI = listOf(
    "Google", "OpenAI", "xAI", "DeepSeek", "Mistral", "Moonshot AI", "MiniMax", "Qwen", "Alibaba", "Cohere", "Meta", "Z.AI", "Xiaomi", "NVIDIA", "Hexgrad", "Novita",
)

/** Finché non se n'è letta una. */
internal val REGIA_DI_PARTENZA = Regia(listOf(ModelloDelPosto(OPUS), ModelloDelPosto(SONNET), ModelloDelPosto(HAIKU)), ModelloDelPosto(OPUS), Leggera(HAIKU), ESCLUSI)

private const val CHAT = "filo_chat"
private val SFORZI = setOf("low", "medium", "high", "xhigh", "max")
private val NOME_DI_MODELLO = Regex("[a-z0-9][a-z0-9._-]*/[a-z0-9][a-z0-9._:-]*")

internal fun regiaDa(config: JSONObject): Regia {
    val registro = config.optJSONObject("modelRegistry") ?: JSONObject()
    val catena = config.optJSONObject("models")?.optString(CHAT).orEmpty().split(',').map { it.trim() }.filter { it.isNotEmpty() }.mapNotNull { modello(registro, it) }
    val delRegistro = registro.keys().asSequence().toList().sorted().mapNotNull { nome -> modello(registro, nome)?.let { it to ragiona(registro, nome) } }
        // Dello stesso modello ce n'è più d'uno: vale quello di cui l'owner ha detto quanto deve pensare.
        .sortedByDescending { it.second }.map { it.first }
    val predefinito = catena.firstOrNull() ?: REGIA_DI_PARTENZA.predefinito
    val altri = (catena + delRegistro).ifEmpty { REGIA_DI_PARTENZA.modelli }
    val leggera = config.optJSONObject("profiloLeggero")?.let { leggeraDa(it.opt(CHAT)) } ?: REGIA_DI_PARTENZA.leggera
    val esclusi = config.optJSONArray("excludedProviders")?.let { tutti -> (0 until tutti.length()).map { tutti.optString(it) }.filter { it.isNotBlank() } } ?: ESCLUSI
    return Regia((listOf(predefinito) + altri.sortedBy { it.consumaPoco }).distinctBy { it.id }, predefinito, leggera, esclusi)
}

private fun ragiona(registro: JSONObject, nome: String) = registro.optJSONObject(nome)?.optString("reasoning").orEmpty() in SFORZI

/** Un soprannome del registro, o il nome intero di un modello. */
private fun modello(registro: JSONObject, nome: String): ModelloDelPosto? {
    val voce = registro.optJSONObject(nome) ?: return diAnthropic(registro.optString(nome).ifEmpty { nome }, null)
    val id = if (voce.has("model")) voce.optString("model").takeIf { voce.optString("provider") == "openrouter" } else voce.optString("openrouter")
    return diAnthropic(id, voce.optString("reasoning"))
}

/**
 * Nel profilo leggero: il nome, o `{ model, reasoning }`; ciò che non c'è resta come il normale (`valoreLeggero` in `politicaModelli.js`).
 * Per «spenta» e per i modelli di altri vale la partenza: una domanda dell'utente ha sempre una risposta.
 */
private fun leggeraDa(valore: Any?): Leggera {
    val dati = valore as? JSONObject
    val id = (dati?.optString("model") ?: valore as? String).orEmpty().trim()
    val sforzo = dati?.optString("reasoning").orEmpty().trim().lowercase().let { if (it == "auto") "medium" else sforzoDi(it) }
    return when {
        id.lowercase() == "spenta" -> REGIA_DI_PARTENZA.leggera
        !NOME_DI_MODELLO.matches(id) -> Leggera(sforzo = sforzo)
        else -> diAnthropic(id, null)?.let { Leggera(it.id, sforzo) } ?: REGIA_DI_PARTENZA.leggera
    }
}

private fun diAnthropic(id: String?, sforzo: String?): ModelloDelPosto? {
    if (id == null || !id.startsWith("anthropic/") || !NOME_DI_MODELLO.matches(id)) return null
    return ModelloDelPosto(id, sforzoDi(sforzo) ?: "medium")
}

/** Opus non accetta di non pensare: spento diventa il minimo. */
private fun sforzoDi(ragionamento: String?) = when (ragionamento) { in SFORZI -> ragionamento; "off", "none", "minimal" -> "low"; else -> null }

// ---- Com'è salvata

internal fun Regia.inTesto(): String {
    fun ModelloDelPosto.scritto() = JSONObject().put("id", id).put("sforzo", sforzo)
    return JSONObject().put("modelli", JSONArray(modelli.map { it.scritto() })).put("predefinito", predefinito.scritto())
        .put("leggero", JSONObject().put("id", leggera.id).put("sforzo", leggera.sforzo)).put("esclusi", JSONArray(esclusi)).toString()
}

internal fun regiaDaTesto(testo: String): Regia? = runCatching {
    fun JSONObject.modello() = ModelloDelPosto(getString("id"), getString("sforzo"))
    val o = JSONObject(testo)
    val modelli = o.getJSONArray("modelli")
    val esclusi = o.getJSONArray("esclusi")
    fun JSONObject.seCe(nome: String) = optString(nome).ifEmpty { null }
    val leggera = o.getJSONObject("leggero").let { Leggera(it.seCe("id"), it.seCe("sforzo")) }
    Regia(List(modelli.length()) { modelli.getJSONObject(it).modello() }, o.getJSONObject("predefinito").modello(), leggera, List(esclusi.length()) { esclusi.getString(it) })
}.getOrNull()

// ---- Chi ha risposto (`servedPolicyViolation` in politicaModelli.js)

private val PRODUTTORE = listOf("Anthropic", "Claude Platform on AWS", "claude-on-aws")
private val SPAZI = Regex("\\s+")
private fun pulito(nome: String) = nome.lowercase().replace(SPAZI, " ").trim()

/** «Google Vertex» è di «Google»; «Googleplex-AI» no. */
private fun fra(chi: String, nomi: List<String>) = nomi.map(::pulito).any { base -> base.isNotEmpty() && (chi == base || chi.startsWith(base) && chi[base.length] in " /-,.") }

/** Cosa non va in [chi] ha risposto, con le parole che si aspetta il server. Niente se va bene, o se non si sa chi è stato. */
internal fun violazione(chi: String?, esclusi: List<String>): String? {
    val nome = pulito(chi.orEmpty())
    return when {
        nome.isEmpty() -> null
        fra(nome, esclusi) -> "excluded"
        !fra(nome, PRODUTTORE) -> "not_producer"
        else -> null
    }
}
