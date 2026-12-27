package red.filo.app.aree.ricerca

import kotlin.math.exp
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.archivio.RigaScelta.Gesto
import red.filo.app.comune.archivio.RigaUso
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca

/** Il `tipo` dei rifiuti di «Cerca anche fra le persone». */
const val CERCA_PERSONE = "cerca_persone"

/** Ciò che si ricava dalle scelte fatte nella ricerca e dall'uso delle app: quanto, quando e come si apre ogni voce. */
class Abitudini(scelte: List<RigaScelta>, uso: List<RigaUso>, private val adesso: Long) {
    // Quella da cui si è tornati indietro per sceglierne un'altra non conta come aperta.
    private val aperte = mutableListOf<RigaScelta>().apply {
        for (s in scelte) if (s.scelta == Gesto.APERTA) add(s) else if (s.scelta == Gesto.SBAGLIATA) indexOfLast { it.cosa == s.cosa }.let { if (it >= 0) removeAt(it) }
    }.groupBy { it.cosa }
    private val perApp = uso.groupBy { it.pacchetto }

    val nascoste = scelte.filter { it.scelta == Gesto.ESCLUSA }.mapTo(HashSet()) { it.cosa }

    /** Quante volte si è mandata via la proposta di cercare fra le persone. */
    val rifiuti = scelte.count { it.scelta == Gesto.RIFIUTATA && it.tipo == CERCA_PERSONE }

    /** Quante volte da poco: una di due settimane fa vale un terzo. L'uso fuori da Filo pesa meno, o direbbe tutto lui. */
    fun quanto(voce: VoceDiRicerca): Double =
        aperte[voce.id].orEmpty().sumOf { recenza(it.quando) } + perApp[voce.app].orEmpty().sumOf { recenza(it.quando) } * 0.1

    /** Nullo se mai. */
    fun ultimaVolta(voce: VoceDiRicerca): Long? = listOfNotNull(aperte[voce.id]?.maxOf { it.quando }, perApp[voce.app]?.maxOf { it.quando }).maxOrNull()

    private fun recenza(quando: Long) = exp(-(adesso - quando).coerceAtLeast(0) / (14.0 * UN_GIORNO))

    private val VoceDiRicerca.app get() = (apri as? Apertura.App)?.takeIf { tipo == TipoDiVoce.APP }?.pacchetto

    companion object {
        /** Dalla chiave di una persona all'ultimo modo con cui la si è aperta. */
        fun ultimiModi(scelte: List<RigaScelta>): Map<String, String> =
            scelte.filter { it.scelta == Gesto.APERTA && it.tipo != null && it.cosa.startsWith("${FontePersone.NOME}/") }
                .associate { it.cosa.substringAfter('/') to it.tipo!! }
    }
}
