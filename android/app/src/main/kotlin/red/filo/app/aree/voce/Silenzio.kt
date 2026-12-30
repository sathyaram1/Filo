package red.filo.app.aree.voce

import kotlin.math.log10
import kotlin.math.sqrt

/** Campioni al secondo: quelli che i modelli della voce ascoltano. Uno solo, mono, a 16 bit. */
internal const val AL_SECONDO = 16_000

/** Dice se si sta parlando, e quanto forte. Il rumore di fondo lo impara mentre ascolta: una radio accesa non è una voce. */
internal class Silenzio {
    private val finestra = ShortArray(AL_SECONDO / 20)
    private var piene = 0
    private val ultimi = ArrayDeque<Double>()
    private var forti = 0

    var campioni = 0
        private set

    /** Dove finisce l'ultima voce sentita, in campioni. Zero: nessuno ha ancora parlato. */
    var ultimaVoce = 0
        private set

    /** Fin dove trascrivere: il silenzio che segue la voce fa inventare parole a chi trascrive. */
    val finoAllaVoce get() = (ultimaVoce + AL_SECONDO / 4).coerceAtMost(campioni)

    /** Fra 0 e 1. */
    var livello = 0f
        private set

    fun senti(pezzo: ShortArray) = pezzo.forEach { campione ->
        finestra[piene++] = campione
        campioni++
        if (piene == finestra.size) guarda()
    }

    private fun guarda() {
        piene = 0
        val forza = sqrt(finestra.sumOf { it.toDouble() * it } / finestra.size)
        ultimi.addLast(forza)
        if (ultimi.size > RICORDA) ultimi.removeFirst()
        // Fra una sillaba e l'altra una voce cala quasi a niente, un rumore no: il fondo sono i momenti più bassi.
        val fondo = ultimi.sorted()[ultimi.size / 10]
        val soglia = (fondo * 2.5).coerceAtLeast(MINIMA)
        // Un colpo o un clic riempie una finestra sola.
        forti = if (campioni <= VIBRA) 0 else (forti shl 1 or if (forza > soglia) 1 else 0) and 0b111
        if (Integer.bitCount(forti) >= 2) ultimaVoce = campioni
        livello = ((20 * log10(forza.coerceAtLeast(1.0) / soglia)) / 35).toFloat().coerceIn(0f, 1f)
    }

    private companion object {
        /** Cinque secondi. */
        const val RICORDA = 100

        /**
         * 54 decibel, coi 2.500 che Android chiede ai microfoni per 90 (CDD, 5.4.2): una voce normale a un metro ne ha 60, il
         * telefono appoggiato la sente così.
         */
        const val MINIMA = 40.0

        /** Il telefono vibra appena comincia ad ascoltare, e il suo microfono lo sente: non è una voce. Si trascrive lo stesso. */
        const val VIBRA = AL_SECONDO * 3 / 10
    }
}

/** L'audio com'è, con davanti le 44 lettere che dicono come leggerlo. */
internal fun wav(campioni: ShortArray, quanti: Int = campioni.size): ByteArray {
    val byte = java.nio.ByteBuffer.allocate(44 + quanti * 2).order(java.nio.ByteOrder.LITTLE_ENDIAN)
    byte.put("RIFF".toByteArray()).putInt(36 + quanti * 2).put("WAVEfmt ".toByteArray())
        .putInt(16).putShort(1).putShort(1).putInt(AL_SECONDO).putInt(AL_SECONDO * 2).putShort(2).putShort(16)
        .put("data".toByteArray()).putInt(quanti * 2)
    byte.asShortBuffer().put(campioni, 0, quanti)
    return byte.array()
}
