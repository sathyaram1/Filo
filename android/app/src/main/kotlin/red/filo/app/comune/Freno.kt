package red.filo.app.comune

internal class Fermato : Exception("lasciato a metà")

/**
 * Ferma chi legge un file scritto da altri: quel lavoro non si sospende mai, e un file fatto apposta lo terrebbe occupato
 * per sempre. Chi legge conta i [passo] dentro i suoi giri; [basta] si chiede ogni tanto. Una volta fermo resta fermo:
 * molti errori di lettura si saltano, e questo non deve passare per uno di loro.
 */
internal class Freno(private val basta: () -> Boolean = { false }) {
    private var passi = 0
    private var tirato = false

    fun passo(quanti: Int = 1) {
        passi += quanti
        if (passi < OGNI && !tirato) return
        passi = 0
        if (!tirato) tirato = basta()
        if (tirato) throw Fermato()
    }

    private companion object {
        const val OGNI = 65_536
    }
}
