package red.filo.app.aree.voce

/**
 * Chi non può trascrivere: la stessa lista del PC, `DEFAULT_EXCLUDED_PROVIDERS` in src/shared/politicaModelli.js, con lo stesso
 * confronto (sentinella in tests/unit/android.test.mjs).
 */
internal val ESCLUSI = listOf(
    "Google", "OpenAI", "xAI", "DeepSeek", "Mistral", "Moonshot AI", "MiniMax", "Qwen", "Alibaba", "Cohere", "Meta", "Z.AI", "Xiaomi", "NVIDIA", "Hexgrad", "Novita",
)

/** Il nome intero, o una sua variante: «Google Vertex» e «google-vertex/eu» sì, «Googleplex» no. */
internal fun escluso(chi: String): Boolean {
    val nome = chi.lowercase().replace(Regex("\\s+"), " ").trim()
    return ESCLUSI.any { e -> nome.startsWith(e.lowercase()) && nome.getOrNull(e.length).let { it == null || it in " /-,." } }
}

/** I modelli del microfono della chat sul PC, nell'ordine in cui si provano: il secondo solo se il primo non può. */
internal val MODELLI = listOf("openai/whisper-large-v3-turbo", "nvidia/parakeet-tdt-0.6b-v3")
