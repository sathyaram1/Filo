package red.filo.app.aree.qr

import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import com.google.zxing.qrcode.encoder.Encoder
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.random.Random

/**
 * Un QR come lo vede la fotocamera di un telefono in mano: disegnato in prospettiva su un foglio, sfocato, illuminato male,
 * con la grana del sensore. I numeri escono sempre uguali da [seme]. Gradi per le inclinazioni, punti per le grandezze.
 */
internal data class Inquadratura(
    val nome: String,
    val testo: String,
    val lato: Double = 170.0,
    val gira: Double = 0.0,
    val piega: Double = 0.0,
    val storce: Double = 0.0,
    val x: Double = 0.0,
    val y: Double = 0.0,
    val sfocata: Double = 0.7,
    val nero: Double = 35.0,
    val bianco: Double = 205.0,
    val grana: Double = 4.0,
    /** Quanto è forte e largo il riflesso, e dove cade rispetto al centro del codice, in parti del suo lato. */
    val riflesso: Double = 0.0,
    val largo: Double = 0.25,
    val doveX: Double = 0.0,
    val doveY: Double = 0.0,
    /** Su uno schermo: il retino dei punti e le bande scure del suo aggiornamento. */
    val retino: Double = 0.0,
    val chiaroSuScuro: Boolean = false,
    val seme: Int = 1,
) {
    /** [colpo]: quale immagine della raffica. La mano si sposta, il rumore cambia. */
    fun vista(colpo: Int, larga: Int = 640, alta: Int = 480): Luce {
        val scala = larga / 640.0
        val caso = Random(seme * 1000 + colpo)
        fun mossa(quanto: Double) = (caso.nextDouble() - 0.5) * 2 * quanto
        val codice = Encoder.encode(testo, ErrorCorrectionLevel.M).matrix
        val moduli = codice.width
        val g = Math.toRadians(gira + mossa(1.5))
        val p = Math.toRadians(piega + mossa(1.5))
        val s = Math.toRadians(storce + mossa(1.5))
        // Gli assi del foglio visti dalla fotocamera: prima gira su sé stesso, poi si piega in avanti, poi di lato.
        fun asse(u: Double, v: Double): DoubleArray {
            val a = u * cos(g) - v * sin(g)
            val b = u * sin(g) + v * cos(g)
            val y1 = b * cos(p)
            val z1 = b * sin(p)
            return doubleArrayOf(a * cos(s) + z1 * sin(s), y1, -a * sin(s) + z1 * cos(s))
        }
        val eu = asse(1.0, 0.0)
        val ev = asse(0.0, 1.0)
        val n = doubleArrayOf(eu[1] * ev[2] - eu[2] * ev[1], eu[2] * ev[0] - eu[0] * ev[2], eu[0] * ev[1] - eu[1] * ev[0])
        val fuoco = 0.85 * larga
        val lontano = fuoco / (lato * scala)
        val c = doubleArrayOf((x * scala + mossa(4.0)) / fuoco * lontano, (y * scala + mossa(4.0)) / fuoco * lontano, lontano)
        val tutto = moduli + 8.0

        fun foglio(px: Double, py: Double): Double {
            val r = doubleArrayOf((px - larga / 2) / fuoco, (py - alta / 2) / fuoco, 1.0)
            val t = (n[0] * c[0] + n[1] * c[1] + n[2] * c[2]) / (n[0] * r[0] + n[1] * r[1] + n[2] * r[2])
            val d = DoubleArray(3) { t * r[it] - c[it] }
            val u = d[0] * eu[0] + d[1] * eu[1] + d[2] * eu[2]
            val v = d[0] * ev[0] + d[1] * ev[1] + d[2] * ev[2]
            val mu = u * moduli + moduli / 2.0
            val mv = v * moduli + moduli / 2.0
            val dentro = mu >= 0 && mv >= 0 && mu < moduli && mv < moduli
            val scuro = dentro && codice[mu.toInt(), mv.toInt()].toInt() == 1
            val sulFoglio = mu > -4 && mv > -4 && mu < tutto - 4 && mv < tutto - 4
            val luce = when {
                !sulFoglio -> if (chiaroSuScuro) nero else (nero + bianco) / 2 + 12 * sin(px / 23) * sin(py / 31)
                scuro != chiaroSuScuro -> nero
                else -> bianco
            }
            val puntini = if (retino == 0.0) 0.0 else retino * (sin(u * lontano * 900) * sin(v * lontano * 900) + 0.6 * sin(py / alta * 2 * PI * 3 + colpo))
            val bagliore = if (riflesso == 0.0) 0.0 else riflesso * exp(-((u - doveX) * (u - doveX) + (v - doveY) * (v - doveY)) / (2 * largo * largo))
            return luce + puntini + bagliore
        }

        val piena = DoubleArray(larga * alta)
        for (py in 0 until alta) for (px in 0 until larga) {
            var somma = 0.0
            for (sy in 0..1) for (sx in 0..1) somma += foglio(px + 0.25 + sx * 0.5, py + 0.25 + sy * 0.5)
            piena[py * larga + px] = somma / 4
        }
        val sfumata = sfoca(piena, larga, alta, sfocata * scala)
        val punti = ByteArray(larga * alta) { i ->
            val rumore = (caso.nextDouble() + caso.nextDouble() + caso.nextDouble() - 1.5) * 2 * grana
            (sfumata[i] + rumore).roundToInt().coerceIn(0, 255).toByte()
        }
        return Luce(punti, larga, alta)
    }

    private fun sfoca(da: DoubleArray, larga: Int, alta: Int, quanto: Double): DoubleArray {
        if (quanto < 0.2) return da
        val r = (quanto * 3).roundToInt().coerceAtLeast(1)
        val pesi = DoubleArray(2 * r + 1) { exp(-((it - r) * (it - r)) / (2 * quanto * quanto)) }.let { p -> val s = p.sum(); DoubleArray(p.size) { p[it] / s } }
        fun passa(d: DoubleArray, passo: Int) = DoubleArray(d.size) { i ->
            val x = i % larga
            val y = i / larga
            var s = 0.0
            for (k in -r..r) {
                val j = if (passo == 1) y * larga + (x + k).coerceIn(0, larga - 1) else (y + k).coerceIn(0, alta - 1) * larga + x
                s += d[j] * pesi[k + r]
            }
            s
        }
        return passa(passa(da, 1), larga)
    }
}

/** Le trenta della richiesta: storti, piccoli, lucidi, al buio, su uno schermo. */
internal val TRENTA: List<Inquadratura> = run {
    val menu = "https://menu.ristorante.it/tavolo/12"
    val wifi = "WIFI:T:WPA;S:Bar Roma;P:benvenuti2026;;"
    val contatto = "BEGIN:VCARD\nVERSION:3.0\nN:Rossi;Mario\nFN:Mario Rossi\nTEL:+39061234567\nEMAIL:mario@esempio.it\nEND:VCARD"
    val sigla = "MX-20418-B"
    listOf(
        Inquadratura("storto 1: girato di 30°", menu, gira = 30.0),
        Inquadratura("storto 2: a testa in giù", wifi, gira = 172.0),
        Inquadratura("storto 3: sul tavolo, visto da seduti", menu, piega = 45.0, gira = 8.0, lato = 200.0),
        Inquadratura("storto 4: di lato", wifi, storce = 42.0, gira = -12.0, lato = 200.0),
        Inquadratura("storto 5: di lato e dal basso", menu, storce = -30.0, piega = -30.0, gira = 45.0, lato = 200.0),
        Inquadratura("storto 6: molto di taglio", sigla, piega = 60.0, gira = 20.0, lato = 230.0),
        Inquadratura("piccolo 1: 100 punti", menu, lato = 100.0),
        Inquadratura("piccolo 2: 80 punti", menu, lato = 80.0),
        Inquadratura("piccolo 3: 70 punti, in un angolo", sigla, lato = 70.0, x = 180.0, y = -120.0),
        Inquadratura("piccolo 4: 56 punti", sigla, lato = 56.0),
        Inquadratura("piccolo 5: contatto fitto, 130 punti", contatto, lato = 130.0),
        Inquadratura("piccolo 6: contatto fitto e girato, 150 punti", contatto, lato = 150.0, gira = 25.0),
        Inquadratura("lucido 1: riflesso di lato", menu, riflesso = 160.0, largo = 0.18, doveX = 0.35),
        Inquadratura("lucido 2: riflesso in mezzo, piccolo", menu, riflesso = 170.0, largo = 0.10),
        Inquadratura("lucido 3: velo su tutto", wifi, riflesso = 90.0, largo = 0.6, doveY = -0.4),
        Inquadratura("lucido 4: su un angolo di riferimento", menu, riflesso = 120.0, largo = 0.15, doveX = -0.38, doveY = -0.38),
        Inquadratura("lucido 5: targhetta piegata", sigla, riflesso = 150.0, largo = 0.2, doveY = 0.4, piega = 25.0),
        Inquadratura("lucido 6: riflesso forte e largo in mezzo", menu, riflesso = 220.0, largo = 0.28),
        Inquadratura("buio 1: sera in casa", menu, nero = 22.0, bianco = 80.0, grana = 9.0),
        Inquadratura("buio 2: locale semibuio", wifi, nero = 18.0, bianco = 58.0, grana = 11.0),
        Inquadratura("buio 3: e mosso", menu, nero = 20.0, bianco = 70.0, grana = 9.0, sfocata = 1.7),
        Inquadratura("buio 4: e piccolo", sigla, nero = 20.0, bianco = 66.0, grana = 9.0, lato = 90.0),
        Inquadratura("buio 5: e storto", menu, nero = 20.0, bianco = 66.0, grana = 9.0, piega = 40.0, gira = 15.0),
        Inquadratura("buio 6: quasi niente luce", menu, nero = 14.0, bianco = 34.0, grana = 12.0),
        Inquadratura("schermo 1: retino leggero", menu, nero = 20.0, bianco = 225.0, retino = 14.0),
        Inquadratura("schermo 2: retino forte", wifi, nero = 20.0, bianco = 215.0, retino = 32.0),
        Inquadratura("schermo 3: chiaro su scuro", menu, nero = 25.0, bianco = 215.0, retino = 10.0, chiaroSuScuro = true),
        Inquadratura("schermo 4: di lato", menu, storce = 35.0, nero = 25.0, bianco = 205.0, retino = 18.0, lato = 190.0),
        Inquadratura("schermo 5: con un riflesso", menu, nero = 45.0, bianco = 200.0, retino = 14.0, riflesso = 110.0, largo = 0.2, doveX = -0.2, doveY = 0.3),
        Inquadratura("schermo 6: piccolo", sigla, nero = 20.0, bianco = 215.0, retino = 16.0, lato = 80.0),
    ).mapIndexed { i, q -> q.copy(seme = i + 1) }
}
