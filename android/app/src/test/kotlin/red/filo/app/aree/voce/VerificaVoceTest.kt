package red.filo.app.aree.voce

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.math.PI
import kotlin.math.sin
import kotlin.random.Random
import kotlinx.coroutines.channels.Channel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** Le prove del giro 1 sulla logica del microfono. Le lancia giro1-*.spec.mjs, che copia questo file fra le prove dell'app. */
@RunWith(AndroidJUnit4::class)
class VerificaVoceTest {
    /** Un suono dalla forza vera: con questa sorgente Android chiede ai telefoni 2.500 per un suono da 90 dB (CDD, 5.4). */
    private fun forza(decibel: Int) = 2_500 * Math.pow(10.0, (decibel - 90) / 20.0)

    @Suppress("UNCHECKED_CAST")
    private suspend fun OrecchioFinto.suona(secondi: Double, decibel: Int) {
        val caso = Random(1)
        val suoni = OrecchioFinto::class.java.getDeclaredField("suoni").apply { isAccessible = true }.get(this) as Channel<Suono>
        // Una stanza silenziosa: 35 dB.
        val stanza = forza(35)
        repeat((secondi * 20).toInt()) { n ->
            // Sillabe: forte, poi quasi niente, come `parla`.
            val quanto = if (n % 5 == 0) stanza else forza(decibel) * 1.41
            suoni.send(Suono.Pezzo(ShortArray(AL_SECONDO / 20) { i -> (quanto * sin(2 * PI * 220 * i / AL_SECONDO) + stanza * caso.nextDouble(-1.0, 1.0)).toInt().toShort() }))
        }
    }

    private fun siSente(decibel: Int) = conLaVoce {
        server.sente = { "Timer dieci minuti" }
        ascolta()
        orecchio.suona(3.0, decibel)
        orecchio.taci(9.0)
        aspetta("che finisca") { mandate.isNotEmpty() || riga() != null }
        assertEquals("una voce da $decibel dB. Sopra la barra: ${riga()}", listOf("Timer dieci minuti"), mandate.map { it.first })
    }

    @Test
    fun `r3 una voce normale col telefono in mano si sente`() = siSente(70)

    @Test
    fun `r3 una voce normale a un metro dal telefono si sente`() = siSente(60)

    @Test
    fun `r4 un sì detto e fermato in fretta, se non si capisce, lo dice`() = conLaVoce {
        server.sente = { "" }
        ascolta()
        orecchio.parla(0.8)
        aspetta("che senta") { barra.livello.value > 0.3f }
        barra.tocca()
        aRiposo()
        assertTrue("l'audio è partito", server.sentite.isNotEmpty())
        assertEquals("Non ho sentito parole · Riprova", riga())
    }
}
