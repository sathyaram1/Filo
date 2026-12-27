package red.filo.app.aree.condividere

import java.util.Locale
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.LimitiDelModello
import red.filo.app.comune.contratti.StatoArgomento
import red.filo.app.comune.contratti.inFrase

// Quanto pesa ogni argomento per il modello, cosa ci sta e cosa si dice. Solo conti: chi li fa vedere è ArgomentiVeri.

internal const val PDF = "application/pdf"

/** Un file di testo di suo non ha pagine: gliele si danno per dire quanto è lungo, e per leggerne una parte. */
internal const val LETTERE_PER_PAGINA = 3_000

/**
 * Cinque byte di testo contano quattro token, come nel testo più fitto: una tabella di numeri ne fa uno ogni 1,7 byte coi
 * contatori pubblici, e i modelli nuovi di Claude ne contano il 30% in più. L'italiano ne fa meno della metà, ma un conto
 * sotto il vero fa rifiutare la domanda. Byte e non lettere: un ideogramma ne prende tre.
 */
private const val TOKEN_OGNI_CINQUE_BYTE = 4
private fun tokenDi(byte: Long) = byte * TOKEN_OGNI_CINQUE_BYTE / 5

/**
 * Di una pagina di PDF il modello legge il testo, da 1.500 a 3.000 token, e guarda l'immagine, fino a 1.568 (guida ai PDF di
 * Claude, dicembre 2026). Contata così, duecento pagine fitte stanno in un milione di token e lasciano posto ad altro.
 */
private const val TOKEN_PER_PAGINA = 4_300L

internal data class Peso(val pagine: Int = 0, val byte: Long = 0, val token: Long = 0) {
    operator fun plus(altro: Peso) = Peso(pagine + altro.pagine, byte + altro.byte, token + altro.token)
    fun ciSta(limiti: LimitiDelModello) = pagine <= limiti.pagine && byte <= limiti.byte && token <= limiti.token
}

internal fun peso(allegato: Allegato, limiti: LimitiDelModello): Peso = when (allegato) {
    is Allegato.Testo -> Peso(token = allegato.testo.toByteArray().size.toLong() / BYTE_PER_TOKEN)
    is Allegato.Link -> Peso(token = 100)
    // Già rimpicciolita, un JPEG di quella misura di rado arriva a tanto.
    is Allegato.Immagine -> Peso(byte = 2_000_000L * allegato.pezzi, token = limiti.tokenFoto * allegato.pezzi)
    is Allegato.File -> {
        val byte = allegato.dimensione ?: 0
        val tutte = allegato.pagine
        val lette = tutte?.let { (allegato.a ?: it) - (allegato.da ?: 1) + 1 } ?: 1
        val parte = if (tutte == null) byte else byte * lette / tutte
        if (allegato.tipo == PDF) Peso(lette, parte, lette * TOKEN_PER_PAGINA) else Peso(byte = parte, token = parte / BYTE_PER_TOKEN)
    }
}

/** Quante pagine di quel file il modello legge in una volta. */
internal fun pagineAllaVolta(file: Allegato.File, limiti: LimitiDelModello): Int {
    val tutte = file.pagine ?: return 1
    val byte = file.dimensione ?: 0
    if (file.tipo != PDF) return (limiti.token * BYTE_PER_TOKEN * tutte / byte.coerceAtLeast(1)).coerceIn(1, Int.MAX_VALUE.toLong()).toInt()
    val perByte = if (byte > limiti.byte) limiti.byte * tutte / byte else Long.MAX_VALUE
    // Alla decina: «200 per volta» si legge meglio di 209, e i pezzi cominciano a 201 e a 401.
    val perToken = (limiti.token / TOKEN_PER_PAGINA).let { if (it > 10) it / 10 * 10 else it }
    return minOf(limiti.pagine.toLong(), perToken, perByte).coerceAtLeast(1).toInt()
}

/** Un file troppo lungo si legge dall'inizio, finché l'utente non sceglie altre pagine. */
internal fun conLePagine(file: Allegato.File, limiti: LimitiDelModello): Allegato.File {
    val tutte = file.pagine ?: return file
    val perVolta = pagineAllaVolta(file, limiti)
    if (file.da == null && file.a == null) return if (tutte > perVolta) file.copy(da = 1, a = perVolta) else file
    val da = (file.da ?: 1).coerceIn(1, tutte)
    val a = (file.a ?: tutte).coerceIn(da, min(tutte, da + perVolta - 1))
    return if (da == 1 && a == tutte) file.copy(da = null, a = null) else file.copy(da = da, a = a)
}

/** I pezzi in cui si può leggere un file troppo lungo: «Da 1 a 200», «Da 201 a 300». Nessuno se ci sta intero. */
internal fun intervalli(file: Allegato.File, limiti: LimitiDelModello): List<IntRange> {
    val tutte = file.pagine ?: return emptyList()
    val perVolta = pagineAllaVolta(file, limiti)
    return if (tutte <= perVolta) emptyList() else (1..tutte step perVolta).map { it..min(tutte, it + perVolta - 1) }
}

/** Cosa si legge sotto ognuno, nell'ordine in cui sono nella barra: le pagine, il costo, e chi insieme agli altri non ci sta. */
internal fun note(allegati: List<Allegato>, limiti: LimitiDelModello): Map<Allegato, StatoArgomento?> {
    var insieme = Peso()
    return allegati.associateWith { allegato ->
        val con = insieme + peso(allegato, limiti)
        if (!con.ciSta(limiti)) {
            StatoArgomento("Insieme al resto non ci sta. Togli qualcosa, o questo resta fuori.", StatoArgomento.Tipo.NON_CI_STA)
        } else {
            insieme = con
            listOfNotNull((allegato as? Allegato.File)?.let { pagineInFrase(it, limiti) }, costoInFrase(allegato, limiti))
                .takeIf { it.isNotEmpty() }?.let { StatoArgomento(it.joinToString(" · "), StatoArgomento.Tipo.NOTA) }
        }
    }
}

private fun pagineInFrase(file: Allegato.File, limiti: LimitiDelModello): String? {
    val tutte = file.pagine ?: return null
    val lette = ((file.da ?: 1)..(file.a ?: tutte)).takeIf { it != 1..tutte } ?: return null
    val perVolta = pagineAllaVolta(file, limiti)
    return if (tutte > perVolta) "Ne leggo $perVolta per volta. ${lette.inFrase()}" else lette.inFrase()
}

/** Detto solo quando è molto più del solito: una domanda qualunque costa pochi centesimi. */
private fun costoInFrase(allegato: Allegato, limiti: LimitiDelModello): String? {
    val prezzo = limiti.prezzo ?: return null
    val dollari = peso(allegato, limiti).token * prezzo / 1_000_000 / 1_000_000.0
    return when {
        dollari < 0.20 -> null
        dollari < 1 -> String.format(Locale.ITALY, "circa %.1f0 $", dollari)
        else -> "circa ${dollari.roundToInt()} $"
    }
}

internal fun pesoInFrase(byte: Long): String = when {
    byte < 1_000 -> if (byte == 1L) "1 byte" else "$byte byte"
    byte < 1_000_000 -> "${(byte / 1_000.0).roundToInt()} kB"
    byte < 1_000_000_000 -> String.format(Locale.ITALY, "%.1f MB", byte / 1e6).replace(",0 ", " ")
    else -> String.format(Locale.ITALY, "%.1f GB", byte / 1e9).replace(",0 ", " ")
}

/** La misura a cui il modello guarda davvero una foto: oltre la rimpicciolirebbe lui, e sarebbe solo attesa. */
internal fun misuraFoto(larga: Int, alta: Int, limiti: LimitiDelModello): Pair<Int, Int> {
    fun token(l: Int, a: Int) = ceil(l / QUADRETTO).toLong() * ceil(a / QUADRETTO).toLong()
    var scala = minOf(1.0, limiti.latoFoto.toDouble() / max(larga, alta), sqrt(limiti.tokenFoto * QUADRETTO * QUADRETTO / (larga.toDouble() * alta)))
    while (true) {
        val l = max(1, (larga * scala).roundToInt())
        val a = max(1, (alta * scala).roundToInt())
        if (token(l, a) <= limiti.tokenFoto || max(l, a) <= QUADRETTO) return l to a
        scala *= 0.99
    }
}

/**
 * La misura in cui si tiene una foto. Di solito è [misuraFoto]; una schermata lunga presa scorrendo lì diventerebbe un filo
 * illeggibile, e si tiene larga abbastanza da leggerla a [strisce].
 */
internal fun misuraTenuta(larga: Int, alta: Int, limiti: LimitiDelModello): Pair<Int, Int> {
    if (!vaAStrisce(larga, alta, limiti)) return misuraFoto(larga, alta, limiti)
    val scala = minOf(1.0, larghezzaDiStriscia(limiti) / larga.toDouble(), ALTA_AL_MASSIMO / alta, sqrt(PUNTI_AL_MASSIMO / (larga.toDouble() * alta)))
    return max(1, (larga * scala).roundToInt()) to max(1, (alta * scala).roundToInt())
}

/** Le righe di ogni foto che il modello guarda, dall'alto in basso: una sola se ci sta intera. */
internal fun strisce(larga: Int, alta: Int, limiti: LimitiDelModello): List<IntRange> {
    if (!vaAStrisce(larga, alta, limiti)) return listOf(0 until alta)
    val quante = ceil((alta - RIPETUTE) / (limiti.latoFoto - RIPETUTE).toDouble()).toInt()
    val ognuna = ceil((alta + (quante - 1) * RIPETUTE) / quante.toDouble()).toInt()
    return List(quante) { i -> (i * (ognuna - RIPETUTE)).let { it until min(alta, it + ognuna) } }
}

private fun vaAStrisce(larga: Int, alta: Int, limiti: LimitiDelModello) =
    alta > larga && misuraFoto(larga, alta, limiti).first < min(larga, larghezzaDiStriscia(limiti)) * SI_LEGGE_ANCORA

/** Quanto può essere larga una foto alta quanto il modello ammette. */
private fun larghezzaDiStriscia(limiti: LimitiDelModello) = (limiti.tokenFoto / ceil(limiti.latoFoto / QUADRETTO) * QUADRETTO).toInt()

/** Rimpicciolita fin qui, una schermata si legge ancora. */
private const val SI_LEGGE_ANCORA = 0.7

/** Le righe in fondo a una striscia tornano in cima a quella dopo: una frase tagliata a metà si legge intera in una delle due. */
private const val RIPETUTE = 112

/** Un JPEG non può essere più alto, e la foto intera sta in memoria mentre si prepara. */
private const val ALTA_AL_MASSIMO = 65_000.0
private const val PUNTI_AL_MASSIMO = 40_000_000.0

/** Il modello guarda una foto a quadretti di questo lato, e ognuno vale un token. */
private const val QUADRETTO = 28.0
