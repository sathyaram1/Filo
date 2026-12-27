package red.filo.app.aree.casa

import java.time.DayOfWeek
import java.time.Instant
import java.time.ZoneId
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.min
import kotlin.math.pow
import red.filo.app.comune.archivio.RigaUso
import red.filo.app.comune.contratti.AppInstallata

// Quali app servono adesso, e in quale posto. Solo conti, nessun Android. È codice e non un modello perché deve essere
// pronto quando si accende lo schermo, anche senza rete, e perché l'uso delle app non esce dal telefono.

const val QUANTE = 4
const val SE_FOSSERO = 8

/** Ciò che si sa del momento per cui si sceglie. [prima]: la `chiaveUso` dell'app appena chiusa. */
data class Momento(val quando: Long, val prima: String? = null, val cuffie: Boolean? = null, val fuso: ZoneId = ZoneId.systemDefault())

data class Valutata(val app: AppInstallata, val punti: Double)

/** Le app dalla più probabile. [comuni]: i pacchetti di telefono, messaggi, fotocamera, browser e simili: valgono finché non si sa altro. */
fun classifica(app: List<AppInstallata>, uso: List<RigaUso>, comuni: List<String>, momento: Momento): List<Valutata> {
    val ora = momento.ora()
    val punti = HashMap<String, Double>()
    for (riga in uso) if (riga.quando <= momento.quando) punti.merge(riga.pacchetto, peso(riga, momento, ora), Double::plus)
    comuni.forEachIndexed { i, pacchetto -> punti.merge(pacchetto, DI_PARTENZA * (1 - i * 0.1).coerceAtLeast(0.1), Double::plus) }
    return app.filter { !it.altraCasa }
        // Un pacchetto con più icone ha un uso solo: un posto solo.
        .distinctBy { it.chiaveUso }
        .map { Valutata(it, punti[it.chiaveUso] ?: 0.0) }
        .sortedWith(compareByDescending<Valutata> { it.punti }.thenBy { it.app.nome })
}

private class Ora(val delGiorno: Double, val festa: Boolean)

private fun Momento.ora() = ora(quando, fuso)

private fun ora(quando: Long, fuso: ZoneId) = Instant.ofEpochMilli(quando).atZone(fuso).let {
    Ora(it.hour + it.minute / 60.0, it.dayOfWeek == DayOfWeek.SATURDAY || it.dayOfWeek == DayOfWeek.SUNDAY)
}

/** Quanto un'apertura passata dice di adesso: recente, alla stessa ora, nello stesso tipo di giorno, dopo la stessa app. */
private fun peso(riga: RigaUso, momento: Momento, ora: Ora): Double {
    val allora = ora(riga.quando, momento.fuso)
    val giorni = (momento.quando - riga.quando) / GIORNO.toDouble()
    val distanza = abs(ora.delGiorno - allora.delGiorno).let { min(it, 24 - it) }
    var peso = 0.5.pow(giorni / 14) * (0.05 + exp(-distanza * distanza / (2 * 1.5 * 1.5)))
    if (ora.festa != allora.festa) peso *= 0.4
    if (momento.prima != null && momento.prima == riga.prima) peso *= 2
    if (momento.cuffie != null && riga.cuffie != null) peso *= if (momento.cuffie != riga.cuffie) 0.3 else if (momento.cuffie) 3.0 else 1.0
    return peso
}

/**
 * I quattro posti. [prima]: chi c'era; chi resta non si muove. [bloccate]: posto → chi l'utente ci ha messo. Una nuova prende
 * il posto della meno probabile solo con un margine chiaro: due app quasi pari si scambierebbero a ogni sblocco.
 * Con [soloVuoti] nessuno se ne va: è lo schermo acceso.
 */
fun posti(prima: List<String?>, classifica: List<Valutata>, bloccate: Map<Int, String>, soloVuoti: Boolean = false): List<String?> {
    val punti = classifica.associate { it.app.chiave to it.punti }
    val posti = MutableList(QUANTE) { i -> bloccate[i] ?: prima.getOrNull(i)?.takeIf { it in punti && it !in bloccate.values } }
    val fuori = classifica.filter { !it.app.spenta && it.app.chiave !in posti }.toMutableList()
    for (i in posti.indices) if (posti[i] == null) posti[i] = fuori.removeFirstOrNull()?.app?.chiave
    if (soloVuoti) return posti
    for (nuova in fuori) {
        val debole = posti.indices.filter { it !in bloccate }.minByOrNull { punti[posti[it]] ?: 0.0 } ?: break
        if (nuova.punti <= (punti[posti[debole]] ?: 0.0) * MARGINE) break
        posti[debole] = nuova.app.chiave
    }
    return posti
}

/** Chi ci sarebbe con otto posti: le quattro, e le più probabili fra le altre. */
fun seFosseroOtto(quattro: List<String?>, classifica: List<Valutata>): List<String> =
    (quattro.filterNotNull() + classifica.filter { !it.app.spenta }.map { it.app.chiave }).distinct().take(SE_FOSSERO)

/** Un'apertura vera di oggi a quest'ora vale 1: bastano due usi per passare davanti alle app di tutti. */
private const val DI_PARTENZA = 0.5
private const val MARGINE = 1.25
const val GIORNO = 86_400_000L
