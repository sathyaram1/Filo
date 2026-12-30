package red.filo.app.aree.qr

import kotlin.math.acos
import kotlin.math.sqrt

/**
 * Dai soli scossoni del telefono, se chi lo tiene sta inquadrando qualcosa: l'ha mosso, e adesso lo tiene fermo in mano.
 * Le misure sono in m/s². L'inclinazione da sola non esclude niente: un codice sul tavolo si inquadra col telefono quasi
 * orizzontale, un poster col telefono dritto. In mezzo, dove si tiene per leggere, serve un movimento più deciso.
 */
internal class Gesto(private val soglie: Soglie = Soglie()) {
    /** Scelte sulle registrazioni di `GestoTest`, che dice anche quante volte sbagliano. */
    data class Soglie(
        /** Sotto non è una mano: anche la più ferma trema, un tavolo no. */
        val tavolo: Double = 0.035,
        val fermo: Double = 0.30,
        val mosso: Double = 0.55,
        /** Di quanto deve essersi girato, in gradi, un telefono mosso piano. */
        val girato: Double = 14.0,
        /**
         * L'inclinazione di chi legge, in gradi da orizzontale, e di quanto ci si deve essere girati per dire che non sta
         * leggendo. Gli scossoni non contano: chi cammina e si ferma a leggere ne ha appena fatti tanti.
         */
        val lettura: ClosedFloatingPointRange<Double> = 32.0..62.0,
        val giratoDeciso: Double = 22.0,
    )

    private class Finestra(val x: Double, val y: Double, val z: Double, val scarto: Double)

    private val campioni = ArrayList<DoubleArray>()
    private val finestre = ArrayDeque<Finestra>()
    private var inizio = Long.MIN_VALUE
    private var posa: Finestra? = null
    private var mosso = false
    private var deciso = false
    private var posato = false
    private var puntata: Finestra? = null

    /** Vero finché resta dov'era quando ha inquadrato: né mosso, né girato, né posato. */
    val puntato get() = puntata != null

    /** Un campione dell'accelerometro, [t] in millisecondi. → vero nel momento in cui sta inquadrando; poi serve un movimento nuovo. */
    fun arriva(t: Long, x: Float, y: Float, z: Float): Boolean {
        if (inizio == Long.MIN_VALUE) inizio = t
        if (t - inizio >= FINESTRA && campioni.size >= 3) {
            val finita = finestra(campioni)
            campioni.clear()
            inizio = t
            campioni += doubleArrayOf(x.toDouble(), y.toDouble(), z.toDouble())
            return finita(finita)
        }
        campioni += doubleArrayOf(x.toDouble(), y.toDouble(), z.toDouble())
        return false
    }

    private fun finita(f: Finestra): Boolean {
        val girato = posa?.let { gradi(it, f) } ?: 0.0
        if (f.scarto > soglie.mosso || girato > soglie.girato) mosso = true
        if (f.scarto <= soglie.mosso && girato > soglie.giratoDeciso) deciso = true
        if (f.scarto > soglie.mosso || puntata?.let { gradi(it, f) > soglie.girato } == true) puntata = null
        if (f.scarto > soglie.fermo) {
            finestre.clear()
            return false
        }
        finestre += f
        if (finestre.size > QUANTE) finestre.removeFirst()
        if (finestre.size < QUANTE || gradi(finestre.first(), f) > FERMA_LA_POSA) return false
        val scarto = sqrt(finestre.sumOf { it.scarto * it.scarto } / QUANTE)
        posa = f
        val muoveva = mosso
        // Preso dal tavolo e portato davanti agli occhi: si gira tanto, ma è chi vuole guardare lo schermo.
        val conDecisione = deciso && !posato
        mosso = false
        deciso = false
        posato = scarto <= soglie.tavolo
        if (posato) puntata = null
        val inclinato = Math.toDegrees(acos((f.z / lungo(f)).coerceIn(-1.0, 1.0)))
        val inquadra = muoveva && !posato && inclinato < A_TESTA_IN_GIU && f.y > CAPOVOLTO && (inclinato !in soglie.lettura || conDecisione)
        if (inquadra) puntata = f
        return inquadra
    }

    private fun finestra(c: List<DoubleArray>): Finestra {
        val (x, y, z) = List(3) { i -> c.sumOf { it[i] } / c.size }
        return Finestra(x, y, z, sqrt(c.sumOf { (it[0] - x) * (it[0] - x) + (it[1] - y) * (it[1] - y) + (it[2] - z) * (it[2] - z) } / c.size))
    }

    private fun lungo(f: Finestra) = sqrt(f.x * f.x + f.y * f.y + f.z * f.z).coerceAtLeast(0.001)
    private fun gradi(a: Finestra, b: Finestra) = Math.toDegrees(acos(((a.x * b.x + a.y * b.y + a.z * b.z) / (lungo(a) * lungo(b))).coerceIn(-1.0, 1.0)))

    private companion object {
        const val FINESTRA = 150L

        /** Tre finestre di fila: meno di mezzo secondo, che chi inquadra non sente come attesa. */
        const val QUANTE = 3
        const val FERMA_LA_POSA = 6.0

        /** Lo schermo guarda in basso: nessuno lo sta guardando. */
        const val A_TESTA_IN_GIU = 110.0
        const val CAPOVOLTO = -4.0
    }
}

/**
 * Quando accendere la fotocamera, una volta per gesto. Un gesto fatto mentre non si può ancora guardare non è perso: vale
 * finché il telefono resta puntato lì, perché chi ha già mirato non ha motivo di muoversi di nuovo.
 */
internal class Attesa(private val pausa: Pausa) {
    private val gesto = Gesto()
    private var voluto: Long? = null

    /** [libera]: se la fotocamera è pronta e non sta già guardando. */
    fun arriva(s: Scossa, adesso: Long, libera: Boolean): Boolean {
        if (gesto.arriva(s.t, s.x, s.y, s.z)) voluto = adesso
        if (!gesto.puntato) voluto = null
        val da = voluto ?: return false
        if (!libera || !pausa.finita(adesso)) return false
        voluto = null
        return adesso - da <= VALE
    }

    private companion object {
        /** Nessuno resta a puntare più di così: chi è ancora fermo sta facendo altro. */
        const val VALE = 20_000L
    }
}

/** Quanto si aspetta fra un tentativo e l'altro: il doppio dopo ognuno a vuoto, e da capo quando si legge un codice. */
internal class Pausa {
    private var ultimo: Long? = null
    private var quanto = CORTA

    fun finita(adesso: Long) = ultimo.let { it == null || adesso - it >= quanto }

    fun provato(adesso: Long, trovato: Boolean) {
        val fa = ultimo?.let { adesso - it }
        quanto = if (trovato || fa == null || fa > DIMENTICA) CORTA else minOf(quanto * 2, LUNGA)
        ultimo = adesso
    }

    private companion object {
        const val CORTA = 5_000L

        /** Di più, e chi si siede al ristorante dopo una mattina di accensioni a vuoto crederebbe che non funzioni. */
        const val LUNGA = 120_000L
        const val DIMENTICA = 10 * 60_000L
    }
}
