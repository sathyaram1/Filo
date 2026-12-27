package red.filo.app.aree.qr

import com.google.zxing.common.BitMatrix
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.roundToInt
import kotlin.math.sin

/** Dov'è un QR nell'immagine, e quanti punti fa un suo quadratino. */
internal class Posto(val x: Float, val y: Float, val raggio: Float, val modulo: Float)

/**
 * Trova un QR anche quando il resto non si legge: tre angoli e, fra loro, il righello di quadratini neri e bianchi alternati.
 * Il righello si segue lungo la sua linea, che resta dritta comunque sia tenuto il telefono: né la pendenza né la sfocatura lo spezzano.
 */
internal class Angoli(private val luce: Luce, private val nero: BitMatrix, private val contrario: Boolean = false) {
    private class Verso(val x: Float, val y: Float)
    private class Angolo(var x: Float, var y: Float, var largo: Float, var alto: Float, var volte: Int = 1) { val modulo get() = maxOf(largo, alto) }
    private class Righello(val lato: Int, val buoni: Float)

    fun posti(): List<Posto> {
        val angoli = cerca().filter { it.volte >= 2 }.sortedByDescending { it.volte }.take(MASSIMO)
        val trovati = mutableListOf<Posto>()
        for (i in angoli.indices) for (j in angoli.indices) for (k in j + 1 until angoli.size) {
            if (i != j && i != k) posto(angoli[i], angoli[j], angoli[k])?.let { trovati += it }
        }
        return trovati
    }

    /** Nero, bianco, tre volte nero, bianco, nero: così è fatto un angolo, da qualunque parte lo si attraversi. */
    private fun cerca(): List<Angolo> {
        val angoli = mutableListOf<Angolo>()
        val fini = IntArray(6)
        for (y in 1 until nero.height step 2) {
            var quanti = 0
            var prima = false
            for (x in 0..nero.width) {
                val scuro = x < nero.width && nero[x, y]
                if (scuro == prima && x < nero.width) continue
                prima = scuro
                if (quanti == 6) { System.arraycopy(fini, 1, fini, 0, 5); quanti = 5 }
                fini[quanti++] = x
                // Appena finito un tratto nero, con altri quattro prima.
                if (quanti == 6 && !scuro) angolo(fini, y, angoli)
            }
        }
        return angoli
    }

    private fun angolo(fini: IntArray, y: Int, angoli: MutableList<Angolo>) {
        if (!giusto(fini[1] - fini[0], fini[2] - fini[1], fini[3] - fini[2], fini[4] - fini[3], fini[5] - fini[4])) return
        val x = (fini[2] + fini[3]) / 2
        val (su, alto) = croce(x, y, 0, 1) ?: return
        val (la, largo) = croce(x, su.toInt(), 1, 0) ?: return
        if (maxOf(alto, largo) > minOf(alto, largo) * 3f) return
        if (!tondo(la, su, largo, alto)) return
        // Le righe si leggono dall'alto: lo stesso angolo, se c'è, è fra gli ultimi visti.
        val uguale = angoli.asReversed().take(VICINI).firstOrNull { abs(it.x - la) < it.largo * 2 && abs(it.y - su) < it.alto * 2 && maxOf(it.largo, largo) < minOf(it.largo, largo) * 1.5f }
        if (uguale == null) { angoli += Angolo(la, su, largo, alto); return }
        val n = uguale.volte
        uguale.x = (uguale.x * n + la) / (n + 1)
        uguale.y = (uguale.y * n + su) / (n + 1)
        uguale.largo = (uguale.largo * n + largo) / (n + 1)
        uguale.alto = (uguale.alto * n + alto) / (n + 1)
        uguale.volte = n + 1
    }

    /** Quasi tutto nero vicino al centro e quasi tutto bianco un poco più in là, comunque sia girato: le venature del legno no. */
    private fun tondo(x: Float, y: Float, largo: Float, alto: Float): Boolean {
        fun neri(raggio: Float) = GIRO.count { (dx, dy) -> scuro((x + dx * raggio * largo).toInt(), (y + dy * raggio * alto).toInt()) }
        return neri(0.95f) >= 14 && neri(1.85f) <= 7
    }

    /** → il centro e la larghezza di un quadratino, se anche in questo verso è fatto come un angolo. */
    private fun croce(x: Int, y: Int, dx: Int, dy: Int): Pair<Float, Float>? {
        if (!scuro(x, y)) return null
        fun tratti(segno: Int): IntArray {
            val t = IntArray(3)
            var passi = 1
            for (i in 0..2) while (true) {
                val qui = x + dx * segno * passi
                val li = y + dy * segno * passi
                if (!dentro(qui, li) || nero[qui, li] != (i % 2 == 0)) break
                t[i]++
                passi++
            }
            return t
        }
        val giu = tratti(1)
        val su = tratti(-1)
        if (!giusto(su[2], su[1], su[0] + giu[0] + 1, giu[1], giu[2])) return null
        return (if (dx == 1) x else y) + (giu[0] - su[0]) / 2f + 0.5f to (su.sum() + giu.sum() + 1) / 7f
    }

    private fun giusto(a: Int, b: Int, c: Int, d: Int, e: Int): Boolean {
        val m = (a + b + c + d + e) / 7f
        if (m < 1 || minOf(a, b, minOf(d, e)) == 0) return false
        val largo = m * 0.6f
        return abs(a - m) < largo && abs(b - m) < largo && abs(c - 3 * m) < 3 * largo && abs(d - m) < largo && abs(e - m) < largo
    }

    private fun dentro(x: Int, y: Int) = x in 0 until nero.width && y in 0 until nero.height
    private fun scuro(x: Int, y: Int) = dentro(x, y) && nero[x, y]

    /** Un QR con l'angolo di mezzo in [a] e gli altri due in [b] e [c]. */
    private fun posto(a: Angolo, b: Angolo, c: Angolo): Posto? {
        val lati = floatArrayOf(hypot(b.x - a.x, b.y - a.y), hypot(c.x - a.x, c.y - a.y))
        val moduli = floatArrayOf(a.modulo, b.modulo, c.modulo)
        if (moduli.max() > moduli.min() * 2.2f || lati.max() > lati.min() * 3f || lati.min() < moduli.min() * 4 || lati.max() > moduli.max() * 175) return null
        val u = Verso((b.x - a.x) / lati[0], (b.y - a.y) / lati[0])
        val v = Verso((c.x - a.x) / lati[1], (c.y - a.y) / lati[1])
        if (abs(u.x * v.x + u.y * v.y) > 0.8f) return null
        val passi = listOf(passo(a, u), passo(b, Verso(-u.x, -u.y)), passo(a, v), passo(c, Verso(-v.x, -v.y))).map { it ?: return null }
        val giuB = passo(b, v) ?: return null
        val giuC = passo(c, u) ?: return null
        if (!intero(a, u, passi[0], v, passi[2]) || !intero(b, u, passi[1], v, giuB) || !intero(c, u, giuC, v, passi[3])) return null
        val primi = righelli(a, b, u, v, passi[0], passi[1], passi[2], giuB)
        val secondi = righelli(a, c, v, u, passi[2], passi[3], passi[0], giuC)
        val n = primi.firstOrNull { p -> secondi.any { it.lato == p.lato } }?.lato
            // Una macchia può coprirne uno dei due: allora il lato senza righello dev'essere lungo quanto dice l'altro.
            ?: primi.firstOrNull { it.buoni >= DA_SOLO && lungo(lati[1], passi[2], passi[3], it.lato) }?.lato
            ?: secondi.firstOrNull { it.buoni >= DA_SOLO && lungo(lati[0], passi[0], passi[1], it.lato) }?.lato ?: return null
        return Posto((b.x + c.x) / 2, (b.y + c.y) / 2, hypot(b.x - c.x, b.y - c.y) / 2 + moduli.max() * 6, lati.min() / (n - 7))
    }

    /** I quarantanove quadratini di un angolo, uno per uno: anche le venature attraversate per dritto e per traverso gli somigliano. */
    private fun intero(p: Angolo, u: Verso, mU: Float, v: Verso, mV: Float): Boolean {
        var giusti = 0
        for (i in -3..3) for (j in -3..3) {
            val anello = maxOf(abs(i), abs(j))
            if (scuro((p.x + u.x * mU * i + v.x * mV * j).toInt(), (p.y + u.y * mU * i + v.y * mV * j).toInt()) == (anello != 2)) giusti++
        }
        return giusti >= 40
    }

    private fun lungo(quanto: Float, da: Float, a: Float, lato: Int) = abs(quanto / ((da + a) / 2 * (lato - 7)) - 1) < 0.2f

    /** I lati, in quadratini, che potrebbe avere il codice contando il righello fra [a] e [b]. Nessuno, se lì non c'è un righello. */
    private fun righelli(a: Angolo, b: Angolo, u: Verso, v: Verso, inA: Float, inB: Float, giuA: Float, giuB: Float): List<Righello> {
        val trovati = mutableListOf<Righello>()
        // Il righello passa tre quadratini sotto i centri: di sbieco un poco più su o più giù.
        for (di in floatArrayOf(3f, 2.6f, 3.4f)) for (diB in floatArrayOf(3f, 2.5f, 3.5f)) {
            conta(
                a.x + u.x * inA * 4 + v.x * giuA * di, a.y + u.y * inA * 4 + v.y * giuA * di,
                b.x - u.x * inB * 4 + v.x * giuB * diB, b.y - u.y * inB * 4 + v.y * giuB * diB, inA, inB,
            )?.let { trovati += it }
        }
        return trovati.sortedByDescending { it.buoni }.distinctBy { it.lato }
    }

    /** Quanto è largo un quadratino di quell'angolo in quella direzione: dal centro al bordo ce ne sono tre e mezzo. */
    private fun passo(p: Angolo, v: Verso): Float? {
        var cambi = 0
        var prima = true
        var t = 0f
        while (t < p.modulo * 9) {
            val scuro = scuro((p.x + v.x * t).toInt(), (p.y + v.y * t).toInt())
            if (scuro != prima) { cambi++; prima = scuro; if (cambi == 3) return t / 3.5f }
            t += 0.5f
        }
        return null
    }

    private fun conta(x0: Float, y0: Float, x1: Float, y1: Float, mA: Float, mB: Float): Righello? {
        val lungo = hypot(x1 - x0, y1 - y0)
        val medio = (mA + mB) / 2
        // Otto letture per quadratino, ognuna la media di tre vicine di traverso.
        val quante = (lungo / medio * 8).roundToInt()
        if (quante !in 40..1500) return null
        val nx = -(y1 - y0) / lungo * medio * 0.25f
        val ny = (x1 - x0) / lungo * medio * 0.25f
        val letture = FloatArray(quante) { i ->
            val t = (i + 0.5f) / quante
            val x = x0 + (x1 - x0) * t
            val y = y0 + (y1 - y0) * t
            (punto(x, y) + punto(x + nx, y + ny) + punto(x - nx, y - ny)) / 3
        }
        // Chiaro o scuro rispetto a ciò che c'è intorno, due quadratini per parte.
        val somme = FloatArray(quante + 1).also { for (i in 0 until quante) it[i + 1] = it[i] + letture[i] }
        val tratti = mutableListOf<Int>()
        var chiaro = true
        var lunghi = 0
        for (i in 0 until quante) {
            val da = maxOf(0, i - 16)
            val fino = minOf(quante, i + 17)
            val qui = letture[i] >= (somme[fino] - somme[da]) / (fino - da)
            if (qui == chiaro) lunghi++ else { tratti += lunghi; chiaro = qui; lunghi = 1 }
        }
        tratti += lunghi
        val n = tratti.size + 14
        // I lati possibili sono solo quelli: ventuno e poi di quattro in quattro.
        if (!chiaro || n !in 21..177 || (n - 17) % 4 != 0) return null
        val buoni = tratti.withIndex().count { (i, l) ->
            val dove = (i + 0.5f) / tratti.size
            val mezzo = if (i == 0 || i == tratti.size - 1) 0.5f else 1f
            val atteso = mezzo * quante / (tratti.size - 1) * (mA + (mB - mA) * dove) / medio
            l > atteso * 0.45f && l < atteso * 1.65f
        }.toFloat() / tratti.size
        return if (buoni >= INSIEME) Righello(n, buoni) else null
    }

    private fun punto(x: Float, y: Float): Float {
        val quanto = (luce.punti[y.toInt().coerceIn(0, luce.alta - 1) * luce.larga + x.toInt().coerceIn(0, luce.larga - 1)].toInt() and 255).toFloat()
        return if (contrario) 255 - quanto else quanto
    }

    private companion object {
        const val MASSIMO = 14
        const val VICINI = 300
        val GIRO = List(16) { cos(it * PI / 8).toFloat() to sin(it * PI / 8).toFloat() }

        /** Quanta parte del righello dev'essere regolare: di meno se lo sono tutti e due e contano uguale. */
        const val INSIEME = 0.8f
        const val DA_SOLO = 0.93f
    }
}
