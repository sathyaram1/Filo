package red.filo.app.aree.browserazioni

import red.filo.app.comune.circa
import red.filo.app.comune.contratti.Offerto

/** Quanto continua quando esci da Filo. Android non lascia lavorare molto più di dieci minuti. */
internal enum class Fuori(val minuti: Int, val nome: String) {
    MAI(0, "Si ferma subito"),
    POCO(3, "3 minuti"),
    TANTO(10, "10 minuti"),
}

// Un compito tipico: dieci passi, e a ognuno il modello riceve una pagina nuova e rilegge quelle di prima. Una riletta costa un
// decimo o meno, una nuova un quarto in più: in tutto quanto 66.000 token letti una volta.
internal const val INGRESSO = 66_000L
internal const val USCITA = 2_500L
internal const val AL_MESE = 10

/** Microdollari per un compito. */
internal fun costoDi(modello: Offerto): Long = modello.costo(1, INGRESSO, USCITA)
internal fun costoDetto(modello: Offerto) = "${circa(costoDi(modello))} a compito, ${circa(costoDi(modello) * AL_MESE)} per $AL_MESE al mese"

/** Per dieci passi: la velocità dichiarata dei modelli, più un secondo a passo di pagina, misurato sul telefono finto. */
internal val TEMPI = mapOf("HAIKU" to "mezzo minuto", "SONNET" to "un minuto", "OPUS" to "un minuto e mezzo", "FABLE" to "due minuti")
