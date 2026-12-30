package red.filo.app.comune

/** I nomi che esistono solo nella rete di casa: quelli di `src/shared/urlNav.js` (sentinella in tests/unit/android.test.mjs). */
val FINALI_DI_CASA = setOf("local", "lan", "home", "internal", "intranet", "private", "box", "homenet", "localdomain", "corp", "ip")

private val NUMERI_DI_CASA = Regex("""(10|127|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))(\.\d+){2,3}|0\.0\.0\.0|::1?|f[cd][0-9a-f]{2}:.*|fe[89ab][0-9a-f]:.*""")

/** Il telefono stesso, o un apparecchio di casa: il modem, la stampante. Lì numeri e assenza di protezione sono normali. */
fun diCasa(ospite: String): Boolean {
    val nome = ospite.lowercase().removeSurrounding("[", "]").removeSuffix(".")
    if (nome == "localhost" || nome.endsWith(".localhost") || NUMERI_DI_CASA.matches(nome)) return true
    return nome == "home.arpa" || nome.endsWith(".home.arpa") || '.' in nome && nome.substringAfterLast('.') in FINALI_DI_CASA
}
