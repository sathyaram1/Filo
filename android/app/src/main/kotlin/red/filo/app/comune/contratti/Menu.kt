package red.filo.app.comune.contratti

/**
 * Il menu della pressione lunga. In testa ha il nome intero della cosa e, se serve, una spiegazione: sul telefono è il
 * posto di ciò che sul PC si legge passando il mouse.
 */
data class Menu(
    val titolo: String,
    val spiegazione: String? = null,
    val voci: List<VoceDiMenu> = emptyList(),
    /** Se la cosa si trascina sulla barra: allora il menu ha da sé «Chiedi a Filo», che fa lo stesso senza trascinare. */
    val cosa: CosaTrascinabile? = null,
    /** Sotto «Chiedi a Filo»: solo ciò che toglie la cosa, lontano dalle altre. */
    val inFondo: List<VoceDiMenu> = emptyList(),
)

data class VoceDiMenu(val testo: String, val alTocco: () -> Unit)

/** Le voci come si vedono: «Chiedi a Filo» sta dopo [Menu.voci], e la mette solo questa funzione. */
fun Menu.vociConChiedi(chiedi: (CosaTrascinabile) -> Unit): List<VoceDiMenu> =
    voci + listOfNotNull(cosa?.let { VoceDiMenu(CHIEDI_A_FILO) { chiedi(it) } }) + inFondo

const val CHIEDI_A_FILO = "Chiedi a Filo"
