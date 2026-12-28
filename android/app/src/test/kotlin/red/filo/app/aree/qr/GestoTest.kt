package red.filo.app.aree.qr

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Registrazioni inventate dell'accelerometro, un campione ogni 40 ms: la gravità secondo l'inclinazione, il tremolio della
 * mano a 8-10 Hz, il passo a 2 Hz, i colpi. Vere non ce ne sono: le soglie si riguardano coi numeri della pagina di Filo.
 */
class GestoTest {
    private class Nastro(seme: Int) {
        private val caso = Random(seme)
        val campioni = ArrayList<FloatArray>()
        private var inclinato = 45.0
        private var fase = caso.nextDouble() * 10

        private fun gauss() = caso.nextDouble() + caso.nextDouble() + caso.nextDouble() + caso.nextDouble() - 2.0

        /** Gradi da orizzontale, con lo schermo in su. [trema]: m/s² di scarto; [colpi]: di un passo o di una mossa. */
        fun tiene(secondi: Double, a: Double = inclinato, trema: Double, colpi: Double = 0.0, ritmo: Double = 2.0): Nastro {
            val quanti = (secondi * 25).toInt()
            val da = inclinato
            for (i in 0 until quanti) {
                val t = campioni.size / 25.0 + fase
                val quanto = if (da == a) 1.0 else (i + 1.0) / quanti
                val g = Math.toRadians(da + (a - da) * quanto)
                val onda = colpi * (sin(2 * PI * ritmo * t) + 0.4 * sin(4 * PI * ritmo * t + 1))
                val mano = trema * sqrt(2.0 / 3) * sin(2 * PI * 8.7 * t)
                campioni += floatArrayOf(
                    (mano + 0.5 * onda + trema * gauss() * 0.7).toFloat(),
                    (9.81 * sin(g) + mano + onda + trema * gauss() * 0.7).toFloat(),
                    (9.81 * cos(g) + mano + onda + trema * gauss() * 0.7).toFloat(),
                )
            }
            inclinato = a
            return this
        }

        /** Il telefono si gira e si sposta: accelera e frena. */
        fun porta(a: Double, secondi: Double = 0.7, forza: Double = 1.8) = tiene(secondi, a, 0.15, forza, 1.3)
    }

    /** [da]: il secondo in cui la casa compare, e si comincia ad ascoltare. */
    private fun accensioni(n: Nastro, conPausa: Boolean = true, da: Double = 0.0): Int {
        val pausa = Pausa()
        val attesa = Attesa(pausa)
        var quante = 0
        n.campioni.forEachIndexed { i, c ->
            val t = i * 40L
            if (t >= da * 1000 && attesa.arriva(Scossa(t, c[0], c[1], c[2]), t, libera = true)) {
                quante++
                if (conPausa) pausa.provato(t, trovato = false)
            }
        }
        return quante
    }

    private val inquadra = mapOf<String, (Int) -> Nastro>(
        "un foglio sul tavolo" to { s -> Nastro(s).tiene(2.0, 48.0, 0.09).porta(12.0).tiene(1.5, 12.0, 0.08 + s % 5 * 0.015) },
        "un foglio sul tavolo, piano" to { s -> Nastro(s).tiene(2.0, 40.0, 0.08).porta(10.0, 1.2, 0.8).tiene(1.5, 10.0, 0.07) },
        "un cartello sul muro" to { s -> Nastro(s).tiene(2.0, 45.0, 0.09).porta(82.0).tiene(1.5, 82.0, 0.10 + s % 5 * 0.02) },
        "una targhetta in basso" to { s -> Nastro(s).tiene(2.0, 50.0, 0.1).porta(3.0, 0.8, 2.2).tiene(1.5, 3.0, 0.16) },
        "un cartoncino in piedi" to { s -> Nastro(s).tiene(2.0, 30.0, 0.09).porta(58.0, 0.6, 2.6).tiene(1.5, 58.0, 0.10) },
        "tirato fuori dalla tasca" to { s -> Nastro(s).tiene(2.0, 100.0, 0.5, 2.0).porta(20.0, 0.9, 4.0).tiene(1.5, 20.0, 0.12) },
    )

    @Test
    fun `chi inquadra un codice accende la fotocamera al primo gesto`() {
        for ((nome, fai) in inquadra) {
            val partite = (1..20).count { accensioni(fai(it)) > 0 }
            assertTrue("$nome: $partite su 20", partite >= 19)
        }
    }

    /** In piedi, dove si tiene per leggere, il solo movimento non basta: lì conta anche da dove si è partiti. */
    @Test
    fun `chi sblocca il telefono mentre lo porta sul codice lo legge senza rifare il gesto`() {
        for ((nome, fai) in inquadra - "un cartoncino in piedi") {
            val partite = (1..20).count { accensioni(fai(it), da = 2.2) > 0 }
            assertTrue("$nome: $partite su 20", partite >= 19)
        }
    }

    @Test
    fun `chi corregge la mira durante la pausa e resta puntato è letto appena finisce, una volta sola`() {
        val due = (1..20).map { accensioni(Nastro(it).tiene(2.0, 48.0, 0.09).porta(12.0).tiene(2.0, 12.0, 0.09).porta(8.0, 0.5, 1.5).tiene(18.0, 8.0, 0.09)) }
        assertEquals(List(20) { 2 }, due)
        val posato = (1..20).map { accensioni(Nastro(it).tiene(2.0, 48.0, 0.09).porta(12.0).tiene(2.0, 12.0, 0.09).porta(0.0).tiene(18.0, 0.0, 0.012)) }
        assertEquals("ma chi intanto lo posa no", List(20) { 1 }, posato)
    }

    @Test
    fun `chi legge, cammina o posa il telefono non la accende quasi mai`() {
        val mai = mapOf<String, (Int) -> Nastro>(
            "leggo fermo per un minuto" to { s -> Nastro(s).tiene(60.0, 45.0, 0.09) },
            "appoggio sul tavolo e lo lascio lì" to { s -> Nastro(s).tiene(3.0, 45.0, 0.09).porta(0.0).tiene(0.1, 0.0, 0.2, 3.0, 8.0).tiene(30.0, 0.0, 0.012) },
            "resta sul tavolo, qualcuno lo urta" to { s -> Nastro(s).tiene(5.0, 0.0, 0.012).tiene(0.3, 0.0, 0.05, 1.5, 6.0).tiene(20.0, 0.0, 0.012) },
            "cammino con lo schermo davanti, un minuto" to { s -> Nastro(s).tiene(60.0, 45.0, 0.2, 1.6, 1.9) },
            "in tasca, camminando" to { s -> Nastro(s).tiene(60.0, 95.0, 0.4, 2.5, 1.9) },
            "in tasca, fermo in piedi" to { s -> Nastro(s).tiene(5.0, 120.0, 0.4, 2.0).tiene(30.0, 120.0, 0.05) },
            "a faccia in giù sul tavolo" to { s -> Nastro(s).tiene(2.0, 45.0, 0.09).porta(180.0).tiene(20.0, 180.0, 0.012) },
            "leggo e ogni tanto cambio posizione, cinque minuti" to { s -> Nastro(s).also { n -> repeat(10) { n.tiene(28.0, trema = 0.09).porta(if (it % 2 == 0) 38.0 else 50.0, 0.8, 0.8) } } },
            "cammino e mi fermo a leggere, cinque volte in cinque minuti" to { s -> Nastro(s).also { n -> repeat(5) { n.tiene(40.0, 48.0, 0.2, 1.6, 1.9).tiene(20.0, 48.0, 0.09) } } },
            "lo prendo dal tavolo per guardarlo, dieci volte in dieci minuti" to { s -> Nastro(s).also { n -> repeat(10) { n.tiene(50.0, 0.0, 0.012).porta(45.0).tiene(8.0, 45.0, 0.09).porta(0.0) } } },
        )
        for ((nome, fai) in mai) {
            val inutili = (1..20).sumOf { accensioni(fai(it)) }
            assertEquals(nome, 0, inutili)
        }
    }

    /** Chi si ferma sdraiato, col telefono quasi in piedi, per i sensori è uguale a chi inquadra un cartello. */
    @Test
    fun `a chi sembra inquadrare ma non lo fa, le pause tengono il conto basso`() {
        val sdraiato = { s: Int -> Nastro(s).also { n -> repeat(20) { n.tiene(20.0, 48.0, 0.09).porta(80.0).tiene(9.0, 80.0, 0.09).porta(48.0) } } }
        val senza = (1..20).sumOf { accensioni(sdraiato(it), conPausa = false) } / 20.0
        val inutili = (1..20).sumOf { accensioni(sdraiato(it)) } / 20.0
        assertTrue("$inutili su $senza", senza >= 30 && inutili <= 9)
    }
}
