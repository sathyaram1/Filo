package red.filo.app.aree.browserazioni

import red.filo.app.comune.UN_DOLLARO
import red.filo.app.comune.circa
import red.filo.app.comune.contratti.Offerto
import red.filo.app.comune.dollari

/** Quanto può fare un compito prima di fermarsi e chiedere. Il nome del valore si salva. */
internal enum class Misura(val passi: Int, val spesa: Long) {
    PICCOLA(20, UN_DOLLARO * 2 / 5),
    MEDIA(40, UN_DOLLARO * 4 / 5),
    GRANDE(80, UN_DOLLARO * 8 / 5),
    MOLTO_GRANDE(150, UN_DOLLARO * 3),
    ;

    val detta get() = "$passi passi o ${dollari(spesa)}"
}

/** Quanto continua quando esci da Filo. Android non lascia lavorare molto più di dieci minuti. */
internal enum class Fuori(val minuti: Int, val nome: String) {
    MAI(0, "Si ferma subito"),
    POCO(3, "3 minuti"),
    TANTO(10, "10 minuti"),
}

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

// Un compito tipico: dieci passi, e a ognuno il modello riceve una pagina nuova e rilegge quelle di prima. Una riletta costa un
// decimo o meno, una nuova un quarto in più: in tutto quanto 66.000 token letti una volta.
internal const val INGRESSO = 66_000L
internal const val USCITA = 2_500L
internal const val AL_MESE = 10

/** Microdollari per un compito. */
internal fun costoDi(modello: Offerto): Long = (INGRESSO * modello.ingresso + USCITA * modello.uscita) / 1_000_000
internal fun costoDetto(modello: Offerto) = "${circa(costoDi(modello))} a compito, ${circa(costoDi(modello) * AL_MESE)} per $AL_MESE al mese"

/** Per dieci passi: la velocità dichiarata dei modelli, più un secondo a passo di pagina, misurato sul telefono finto. */
internal val TEMPI = mapOf("HAIKU" to "mezzo minuto", "SONNET" to "un minuto", "OPUS" to "un minuto e mezzo", "FABLE" to "due minuti")
