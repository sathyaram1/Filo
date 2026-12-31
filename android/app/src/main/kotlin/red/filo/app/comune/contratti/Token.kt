package red.filo.app.comune.contratti

import kotlin.math.ceil
import okio.utf8Size

/**
 * Quanti token legge il modello, prima che li conti lui. [diSolito]: per dire quanto costa e quanta conversazione si rimanda.
 * [alMassimo]: dove un conto sotto il vero farebbe rifiutare la domanda, o passare il tetto di spesa.
 */
data class Token(val diSolito: Long = 0, val alMassimo: Long = diSolito) {
    operator fun plus(altri: Token) = Token(diSolito + altri.diSolito, alMassimo + altri.alMassimo)
}

fun Iterable<Token>.somma(): Token = fold(Token(), Token::plus)

/**
 * Di solito un token ogni due byte e mezzo, come dice la documentazione di Anthropic. Al massimo il doppio: una tabella di
 * numeri ne fa uno ogni 1,7 byte coi contatori pubblici, e i modelli nuovi di Claude ne contano il 30% in più. Byte e non
 * lettere: in cirillico o in cinese una lettera ne prende due o tre, e anche i token sono di più.
 */
fun tokenDi(byte: Long) = Token(byte * 2 / 5 + 1, byte * 4 / 5 + 1)

/** [altri]: i byte di ciò che gli sta intorno. */
fun tokenDi(testo: String, altri: Int = 0) = tokenDi(testo.utf8Size() + altri)

/** Il modello guarda una foto a quadretti di questo lato, in pixel, e ognuno vale un token. */
const val QUADRETTO = 28.0

fun tokenDiFoto(larga: Int, alta: Int): Long = ceil(larga / QUADRETTO).toLong() * ceil(alta / QUADRETTO).toLong()
