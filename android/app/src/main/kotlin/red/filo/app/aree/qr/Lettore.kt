package red.filo.app.aree.qr

import com.google.zxing.BarcodeFormat
import com.google.zxing.Binarizer
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.LuminanceSource
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.Result
import com.google.zxing.common.GlobalHistogramBinarizer
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.multi.qrcode.QRCodeMultiReader
import com.google.zxing.multi.qrcode.detector.MultiDetector
import com.google.zxing.qrcode.QRCodeReader
import kotlin.math.hypot

/** Un'immagine ridotta alla sola luce, un byte per punto. */
internal class Luce(val punti: ByteArray, val larga: Int, val alta: Int) {
    /** Metà dei lati, con la media di quattro punti: toglie i puntini dello schermo e il rumore del buio. */
    fun meta(): Luce {
        val l = larga / 2
        val a = alta / 2
        val nuovi = ByteArray(l * a)
        for (y in 0 until a) for (x in 0 until l) {
            val i = y * 2 * larga + x * 2
            nuovi[y * l + x] = (((punti[i].toInt() and 255) + (punti[i + 1].toInt() and 255) + (punti[i + larga].toInt() and 255) + (punti[i + larga + 1].toInt() and 255)) / 4).toByte()
        }
        return Luce(nuovi, l, a)
    }

    /** Stretta da un lato solo: un codice visto di taglio torna quasi quadrato, e gli angoli si riconoscono. */
    fun stretta(inLarghezza: Boolean): Luce {
        val l = if (inLarghezza) larga * 7 / 10 else larga
        val a = if (inLarghezza) alta else alta * 7 / 10
        val nuovi = ByteArray(l * a)
        for (y in 0 until a) for (x in 0 until l) {
            // Fra due punti vicini, in 1/256: presi a salti i moduli piccoli verrebbero larghi diversi.
            // In Long: la foto di una fotocamera ha lati che in un Int qui non ci stanno.
            val dove = if (inLarghezza) x * (larga - 1) * 256L / l else y * (alta - 1) * 256L / a
            val intero = (dove / 256).toInt()
            val resto = (dove % 256).toInt()
            val i = if (inLarghezza) y * larga + intero else intero * larga + x
            val dopo = i + if (inLarghezza) 1 else larga
            nuovi[y * l + x] = (((punti[i].toInt() and 255) * (256 - resto) + (punti[dopo].toInt() and 255) * resto) / 256).toByte()
        }
        return Luce(nuovi, l, a)
    }

    /** Coi bordi ripassati: in una foto sfocata i quadratini sottili tornano larghi quanto gli altri. */
    fun nitida(): Luce {
        if (larga <= LATO || alta <= LATO) return this
        val nuovi = punti.copyOf()
        // La somma del quadrato intorno, tenuta in piedi riga per riga.
        val colonne = IntArray(larga)
        for (y in 0 until LATO) for (x in 0 until larga) colonne[x] += punti[y * larga + x].toInt() and 255
        for (y in RAGGIO until alta - RAGGIO) {
            if (y > RAGGIO) for (x in 0 until larga) colonne[x] += (punti[(y + RAGGIO) * larga + x].toInt() and 255) - (punti[(y - RAGGIO - 1) * larga + x].toInt() and 255)
            var qui = 0
            for (x in 0 until LATO) qui += colonne[x]
            for (x in RAGGIO until larga - RAGGIO) {
                if (x > RAGGIO) qui += colonne[x + RAGGIO] - colonne[x - RAGGIO - 1]
                val c = punti[y * larga + x].toInt() and 255
                nuovi[y * larga + x] = (c + FORZA * (c - qui / (LATO * LATO))).coerceIn(0, 255).toByte()
            }
        }
        return Luce(nuovi, larga, alta)
    }

    /** Ingrandita con le sfumature fra un punto e l'altro: coi quadratini di pochi punti la lettura sbaglia dove finiscono. */
    fun grande(volte: Int): Luce {
        val l = larga * volte
        val nuovi = ByteArray(l * alta * volte)
        fun p(k: Int) = punti[k].toInt() and 255
        for (y in 0 until alta * volte) for (x in 0 until l) {
            val a = ((x + 0.5f) / volte - 0.5f).coerceIn(0f, larga - 1f)
            val b = ((y + 0.5f) / volte - 0.5f).coerceIn(0f, alta - 1f)
            val i = b.toInt() * larga + a.toInt()
            val dx = if (a.toInt() < larga - 1) 1 else 0
            val dy = if (b.toInt() < alta - 1) larga else 0
            val fx = a - a.toInt()
            val fy = b - b.toInt()
            nuovi[y * l + x] = ((p(i) * (1 - fx) + p(i + dx) * fx) * (1 - fy) + (p(i + dy) * (1 - fx) + p(i + dy + dx) * fx) * fy).toInt().toByte()
        }
        return Luce(nuovi, l, alta * volte)
    }

    fun pezzo(x: Int, y: Int, l: Int, a: Int): Luce {
        val nuovi = ByteArray(l * a)
        for (r in 0 until a) System.arraycopy(punti, (y + r) * larga + x, nuovi, r * l, l)
        return Luce(nuovi, l, a)
    }

    private companion object {
        const val FORZA = 4
        const val RAGGIO = 3
        const val LATO = 2 * RAGGIO + 1
    }
}

/** [dalCentro]: quanto è lontano dal mezzo dell'immagine, per sapere quale si stava guardando. */
internal data class Letto(val testo: String, val dalCentro: Double)

/** Legge i QR dentro un'immagine, tutti quelli che ci sono, dal più vicino al centro. Non tiene niente. */
internal object Lettore {
    private val indizi = mapOf(DecodeHintType.TRY_HARDER to true, DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.QR_CODE))

    /** Un'immagine della fotocamera, col tempo contato: [giro] cambia il modo di guardare, perché la prossima arriva subito. */
    fun alVolo(luce: Luce, giro: Int): List<Letto> = when (giro % 6) {
        1 -> con(luce.meta(), ::HybridBinarizer)
        2, 5 -> con(luce.stretta(inLarghezza = giro % 6 == 2), ::HybridBinarizer)
        3 -> con(luce, ::GlobalHistogramBinarizer).ifEmpty { con(luce, ::HybridBinarizer, contrario = true) }
        else -> con(luce, ::HybridBinarizer)
    }

    /** Un'immagine ferma: si prova tutto, dal modo che riesce più spesso, e ciò che si trova si somma. */
    fun aFondo(luce: Luce): List<Letto> {
        val piccola = luce.meta()
        val interi = con(luce, ::HybridBinarizer) + con(piccola, ::HybridBinarizer) + con(luce, ::GlobalHistogramBinarizer)
        val trovati = interi.ifEmpty { con(luce, ::HybridBinarizer, contrario = true) + con(piccola, ::GlobalHistogramBinarizer) + listOf(true, false).flatMap { con(luce.stretta(it), ::HybridBinarizer) } }
            // Un codice piccolo in una schermata piena di scritte: da solo nel suo pezzo si trova.
            .ifEmpty { pezzi(luce).flatMap { (p, x, y) -> con(p, ::HybridBinarizer, intero = luce, x = x, y = y) }.toList() }
            .ifEmpty { ingrandito(luce) }
        return trovati.sortedBy { it.dalCentro }.distinctBy { it.testo }
    }

    /** Vero se un QR si vede e non si legge. Solo dopo che [aFondo] non ha trovato niente. */
    fun ceMaNonSiLegge(luce: Luce): Boolean = posti(luce).any()

    /** Dove si vede un QR, anche se non si legge: nell'immagine intera quelli piccoli, rimpicciolita quelli sfocati. */
    private fun posti(luce: Luce): Sequence<Pair<Luce, Posto>> = sequenceOf(false, true).flatMap { contrario ->
        generateSequence(luce) { it.meta().takeIf { m -> minOf(m.larga, m.alta) >= 100 } }.take(4).flatMap { sequenceOf(it, it.nitida()) }.flatMap { l ->
            runCatching { Angoli(l, HybridBinarizer(sorgente(l, contrario)).blackMatrix, contrario).posti() }.getOrDefault(emptyList()).map { l to it }
        }
    }

    /** Un codice coi quadratini di due o tre punti: da solo e ingrandito si legge. */
    private fun ingrandito(luce: Luce): List<Letto> {
        for ((l, p) in posti(luce).filter { (_, p) -> p.modulo <= 9 }.take(TENTATIVI)) {
            val x = (p.x - p.raggio).toInt().coerceIn(0, l.larga - 1)
            val y = (p.y - p.raggio).toInt().coerceIn(0, l.alta - 1)
            val pezzo = l.pezzo(x, y, minOf((p.raggio * 2).toInt(), l.larga - x), minOf((p.raggio * 2).toInt(), l.alta - y))
            for (volte in 2..3) {
                val grande = pezzo.grande(volte)
                val letti = listOf(false, true).flatMap { con(grande, ::HybridBinarizer, it) + con(grande, ::GlobalHistogramBinarizer, it) }
                if (letti.isNotEmpty()) return letti.map { Letto(it.testo, hypot(p.x / l.larga - 0.5, p.y / l.alta - 0.5)) }
            }
        }
        return emptyList()
    }

    /** Uno per volta: di una foto grande, tutti insieme occupano più della foto. */
    private fun pezzi(luce: Luce): Sequence<Triple<Luce, Int, Int>> {
        val lato = maxOf(luce.larga, luce.alta) / 2
        if (lato < 300) return emptySequence()
        val l = minOf(lato, luce.larga)
        val a = minOf(lato, luce.alta)
        fun passi(tutto: Int, parte: Int) = if (tutto == parte) listOf(0) else listOf(0, (tutto - parte) / 2, tutto - parte)
        return passi(luce.alta, a).asSequence().flatMap { y -> passi(luce.larga, l).asSequence().map { x -> Triple(luce.pezzo(x, y, l, a), x, y) } }
    }

    private fun sorgente(l: Luce, contrario: Boolean): LuminanceSource = PlanarYUVLuminanceSource(l.punti, l.larga, l.alta, 0, 0, l.larga, l.alta, false).let { if (contrario) it.invert() else it }

    private fun con(luce: Luce, come: (LuminanceSource) -> Binarizer, contrario: Boolean = false, intero: Luce = luce, x: Int = 0, y: Int = 0): List<Letto> {
        val sorgente = sorgente(luce).let { if (contrario) it.invert() else it }
        // Su immagini strane la libreria non dice solo «non trovato»: esce dai bordi, divide per zero.
        val tutti = runCatching { QRCodeMultiReader().decodeMultiple(BinaryBitmap(come(sorgente)), indizi).toList() }.getOrDefault(emptyList())
        val trovati = tutti.ifEmpty { listOfNotNull(runCatching { QRCodeReader().decode(BinaryBitmap(come(sorgente)), indizi) }.getOrNull()) }
        return trovati.filter { !it.text.isNullOrBlank() }.map { Letto(it.text, dalCentro(it, x, y, intero)) }.sortedBy { it.dalCentro }.distinctBy { it.testo }
    }

    private fun dalCentro(r: Result, x: Int, y: Int, intero: Luce): Double {
        val punti = r.resultPoints?.filterNotNull().orEmpty().ifEmpty { return 1.0 }
        return hypot((punti.map { it.x }.average() + x) / intero.larga - 0.5, (punti.map { it.y }.average() + y) / intero.alta - 0.5)
    }
}
