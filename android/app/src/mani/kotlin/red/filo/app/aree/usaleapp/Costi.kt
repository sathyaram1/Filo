package red.filo.app.aree.usaleapp

import red.filo.app.comune.circa
import red.filo.app.comune.contratti.Offerto
import red.filo.app.comune.lavoro.TEMPI_DI_UN_COMPITO

// Token di un compito, uno nuovo contato un quarto in più e uno riletto un decimo. I tre di `UsaLeAppSulTelefonoTest` ne
// hanno voluti da 2.500 a 4.500: le schermate di una chat o di un negozio vere sono molto più piene.
internal const val INGRESSO = 16_000L
internal const val USCITA = 1_600L

/** Quanto sono costati gli ultimi compiti riusciti, in microdollari: dopo un po' vale più della stima. */
internal class Misure(private val costi: List<Long>) {
    fun con(speso: Long) = Misure((costi + speso).takeLast(ULTIMI))
    fun inTesto() = costi.joinToString(" ")
    val media get() = if (costi.size < ABBASTANZA) null else costi.sum() / costi.size

    companion object {
        private const val ULTIMI = 30
        const val ABBASTANZA = 10
        fun da(testo: String) = Misure(testo.split(' ').mapNotNull { it.toLongOrNull() })
    }
}

internal fun costoDi(modello: Offerto) = modello.costo(1, INGRESSO, USCITA)

/** «Un compito: circa 0,05 $ e un minuto. Al mese: …». [costo] nullo: non si sa, e con Filo non lo paga chi legge. */
internal fun costoDetto(costo: Long?, modello: String): String {
    val tempo = TEMPI_DI_UN_COMPITO[modello]
    val uno = listOfNotNull(costo?.let(::circa) ?: "– $".takeIf { tempo == null }, tempo).joinToString(" e ")
    return "Un compito: $uno" + costo?.let { ". Al mese: ${circa(it * 3 * MESE)} con 3 al giorno, ${circa(it * 6 * MESE)} con 6" }.orEmpty()
}

private const val MESE = 30
