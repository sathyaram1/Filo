package red.filo.app.comune.lavoro

import red.filo.app.comune.UN_DOLLARO
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.dollari

/** Quanto può fare un compito prima di fermarsi e chiedere, in un sito e in un'app. Il nome del valore si salva. */
internal enum class Misura(val passi: Int, val spesa: Long) {
    PICCOLA(20, UN_DOLLARO * 2 / 5),
    MEDIA(40, UN_DOLLARO * 4 / 5),
    GRANDE(80, UN_DOLLARO * 8 / 5),
    MOLTO_GRANDE(150, UN_DOLLARO * 3),
    ;

    val detta get() = "$passi passi o ${dollari(spesa)}"

    companion object {
        /** La dichiara e la mostra l'area dei siti: è nata lì, e il nome resta. */
        val SCELTA = Impostazione.scelta("browserazioni.misura", MEDIA)
    }
}

/**
 * Per dieci passi, per ogni modello: la velocità dichiarata, più un secondo a passo di pagina o di schermata, misurato sul
 * telefono finto.
 */
internal val TEMPI_DI_UN_COMPITO = mapOf("HAIKU" to "mezzo minuto", "SONNET" to "un minuto", "OPUS" to "un minuto e mezzo", "FABLE" to "due minuti")

/** I passi e la spesa di un compito, contro la sua [misura]. */
internal class Tetto(private val misura: Misura) {
    var passi = 0
        private set
    var spesa = 0L
        private set
    private var volte = 1

    fun conta(speso: Long) { passi++; spesa += speso }
    fun allarga() { volte++ }

    private fun oltre(parte: Double) = passi >= misura.passi * volte * parte || spesa >= misura.spesa * volte * parte
    val finito get() = oltre(1.0)

    /** Nullo finché è lontano. */
    val quasi: String? get() = if (!oltre(0.8)) null else detto

    /** Quello dei due che si avvicina di più. */
    val detto: String
        get() = if (spesa.toDouble() / misura.spesa > passi.toDouble() / misura.passi) "Ho speso ${dollari(spesa)} su ${dollari(misura.spesa * volte)}" else "Ho fatto $passi passi su ${misura.passi * volte}"
}
