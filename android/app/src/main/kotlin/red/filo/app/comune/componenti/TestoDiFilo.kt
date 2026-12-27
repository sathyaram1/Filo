package red.filo.app.comune.componenti

import android.net.Uri
import android.os.SystemClock
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import red.filo.app.comune.PRIMA_DEL_TOCCO
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu

/**
 * Il testo scritto dal modello, coi segni letti come sul PC (`src/shared/filoMarkdown.js`): grassetto, link, elenchi,
 * codice, e `{{termine|spiegazione}}`, la parola in corsivo che toccata si spiega. Il testo di altri non passa di qui:
 * un messaggio ricevuto non deve poter disegnare un link di Filo.
 */
@Composable
fun TestoDiFilo(
    testo: String,
    modifier: Modifier = Modifier,
    style: TextStyle = Tema.testo,
    /** Ancora in arrivo. */
    cresce: Boolean = false,
    /** La pressione lunga su una tabella, un codice o un link vale per quello solo. Senza, è quella di ciò che sta attorno. */
    menuDi: MenuDiUnPezzo? = null,
    /** Se il link si apre al primo tocco; se no si legge prima dove porta, e si apre dopo un sì. */
    siApre: (indirizzo: String) -> Boolean = { true },
) {
    val blocchi = remember(testo, cresce) {
        blocchi(testo, cresce).let { if (cresce && it.last() !is Blocco.Frasi) it + Blocco.Frasi("") else it }
    }
    blocchi.singleOrNull()?.let { if (it is Blocco.Frasi) return FrasiDiFilo(it.testo, modifier, style, cresce, menuDi, siApre) }
    Column(modifier, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        blocchi.forEachIndexed { i, blocco ->
            when (blocco) {
                is Blocco.Frasi -> FrasiDiFilo(blocco.testo, stile = style, cresce = cresce && i == blocchi.lastIndex, menuDi = menuDi, siApre = siApre)
                is Blocco.Codice -> BloccoDiCodice(blocco.testo, style, if (menuDi == null) Modifier else Modifier.premibile(menuDi("Questo codice", Allegato.Testo(blocco.testo)), null))
                is Blocco.Tabella -> BloccoTabella(blocco, style, if (menuDi == null) Modifier else Modifier.premibile(menuDi("Questa tabella", Allegato.Testo(blocco.daCopiare())), null), menuDi, siApre)
            }
        }
    }
}

/** Il menu di un pezzo di un testo: come si chiama («Questa tabella»), e che cos'è, già senza segni. */
typealias MenuDiUnPezzo = (nome: String, pezzo: Allegato) -> Menu

@Composable
internal fun FrasiDiFilo(testo: String, modifier: Modifier = Modifier, stile: TextStyle, cresce: Boolean, menuDi: MenuDiUnPezzo?, siApre: (String) -> Boolean) {
    val letto = remember(testo) { leggi(testo) }
    val ambiente = LocalAmbiente.current
    val vibra = LocalHapticFeedback.current
    val menuAdesso by rememberUpdatedState(menuDi)
    val siApreAdesso by rememberUpdatedState(siApre)
    val pagine = LocalUriHandler.current
    var posato by remember { mutableStateOf<TextLayoutResult?>(null) }
    var dove by remember { mutableStateOf(Rect.Zero) }
    fun posto(tocco: Tocco) = (posato?.righe(tocco.da until tocco.a)?.firstOrNull() ?: Rect.Zero).translate(dove.topLeft)
    // Senza un'app che apra quell'indirizzo Android risponde con un errore: il testo resta lì, da copiare.
    fun vai(indirizzo: String) { runCatching { pagine.openUri(indirizzo) } }
    fun apri(tocco: Tocco) = when (tocco) {
        is Tocco.Link -> if (siApreAdesso(tocco.indirizzo)) vai(tocco.indirizzo) else ambiente.apri(primaDiAprire(tocco.indirizzo, ::vai), posto(tocco))
        is Tocco.Spiegazione -> ambiente.apri(Menu(tocco.termine, tocco.testo), posto(tocco))
    }
    fun menuDelLink(tocco: Tocco) = (tocco as? Tocco.Link)?.let { menuAdesso?.invoke("Questo link", Allegato.Link(it.indirizzo, letto.testo.substring(it.da, it.a))) }
    BasicText(
        letto.colorato(Tema.accento, cresce),
        modifier
            .mostraLaCercata(letto.testo, letto.tocchi) { posato }
            .onGloballyPositioned { dove = it.boundsInRoot() }
            .semantics {
                if (letto.tocchi.isNotEmpty()) customActions = letto.tocchi.flatMap { tocco ->
                    listOf(CustomAccessibilityAction(tocco.nome) { apri(tocco); true }) +
                        listOfNotNull(menuDelLink(tocco)?.let { CustomAccessibilityAction("Menu di ${letto.testo.substring(tocco.da, tocco.a)}") { ambiente.apri(it, posto(tocco)); true } })
                }
            }
            .pointerInput(letto) {
                awaitEachGesture {
                    val giu = awaitFirstDown(requireUnconsumed = false)
                    val tocco = posato?.toccato(letto.tocchi, giu.position, Tema.polpastrello.toPx(), 8.dp.toPx()) ?: return@awaitEachGesture
                    val menu = menuDelLink(tocco)
                    // Il dito giù si consuma solo se la pressione lunga è di questo pezzo: se no resta quella del messaggio.
                    if (menu != null) giu.consume()
                    val esito = withTimeoutOrNull(viewConfiguration.longPressTimeoutMillis) { Result.success(waitForUpOrCancellation()) }
                    if (esito != null) {
                        esito.getOrNull()?.let { it.consume(); apri(tocco) }
                    } else if (menu != null) {
                        ambiente.apri(menu, posto(tocco))
                        vibra.performHapticFeedback(HapticFeedbackType.LongPress)
                        portaVia(giu, ambiente, { dove.topLeft }) { menu.cosa }
                    }
                }
            },
        style = stile,
        onTextLayout = { posato = it },
    )
}

/**
 * Dove porta un link di cui non ci si fida: il sito da solo sul comando, e sopra l'indirizzo intero. Si apre ciò che si è letto,
 * già riscritto come lo capisce chi apre: una chiocciola, una barra rovescia o un carattere invisibile non nascondono il sito.
 */
internal fun primaDiAprire(indirizzo: String, apri: (String) -> Unit): Menu {
    val sito = indirizzo.toHttpUrlOrNull()
    val vero = sito?.toString() ?: Uri.encode(indirizzo, "@:/?#&=%,;+!$'()*[]")
    val comando = if (sito != null) "Apri ${sito.host}" else "Prepara la mail".takeIf { indirizzo.startsWith("mailto:", ignoreCase = true) }
    val comparso = SystemClock.uptimeMillis()
    return Menu(
        "Questo link",
        vero + if (comando != null) "\n\nFilo l'ha scritto dopo aver letto un testo di altri: controlla dove porta prima di aprirlo." else "\n\nÈ scritto male, e non si apre.",
        listOfNotNull(comando?.let { VoceDiMenu(it) { if (SystemClock.uptimeMillis() - comparso >= PRIMA_DEL_TOCCO) apri(vero) } }),
    )
}

/** Lo stesso testo senza segni, per una riga sola o un titolo. Per copiarlo o darlo a un'altra app c'è [testoDaCopiare]. */
fun senzaSegni(testo: String): String = blocchi(testo).joinToString("\n") {
    when (it) {
        is Blocco.Frasi -> leggi(it.testo).testo
        is Blocco.Codice -> it.testo
        is Blocco.Tabella -> (listOf(it.testata) + it.righe).joinToString("\n") { riga -> riga.joinToString(", ") { cella -> leggi(cella).testo } }
    }
}

/** Un pezzo di testo che si tocca, da [da] a [a] escluso. */
internal sealed interface Tocco {
    val da: Int
    val a: Int
    val nome: String

    data class Link(override val da: Int, override val a: Int, override val nome: String, val indirizzo: String) : Tocco
    data class Spiegazione(override val da: Int, override val a: Int, val termine: String, val testo: String) : Tocco {
        override val nome get() = "Spiega $termine"
    }
}

internal class Letto(val testo: String, private val stili: List<AnnotatedString.Range<Segno>>, val tocchi: List<Tocco>) {
    internal enum class Segno { GRASSETTO, CODICE }

    fun colorato(accento: androidx.compose.ui.graphics.Color, cresce: Boolean) = AnnotatedString.Builder().apply {
        append(testo)
        if (cresce) append("…")
        stili.forEach {
            addStyle(if (it.item == Segno.GRASSETTO) SpanStyle(fontWeight = FontWeight.SemiBold) else SpanStyle(fontFamily = FontFamily.Monospace), it.start, it.end)
        }
        tocchi.forEach {
            // Il corsivo in Filo vuol dire solo «qui c'è una spiegazione»: l'enfasi del modello esce dritta.
            addStyle(if (it is Tocco.Link) SpanStyle(color = accento, textDecoration = TextDecoration.Underline) else SpanStyle(fontStyle = FontStyle.Italic), it.da, it.a)
        }
    }.toAnnotatedString()
}

/** I segni dentro le frasi. Codice e tabelle, che prendono righe intere, li ha già tolti [blocchi]. */
internal fun leggi(testo: String): Letto = Lettura().apply {
    testo.lines().forEachIndexed { i, riga ->
        if (i > 0) uscita.append('\n')
        val titolo = TITOLO.matchEntire(riga)
        val voce = VOCE.matchEntire(riga)
        when {
            titolo != null -> segna(Letto.Segno.GRASSETTO) { frase(titolo.groupValues[1]) }
            voce != null -> { uscita.append(voce.groupValues[1]).append("• "); frase(voce.groupValues[2]) }
            else -> frase(riga)
        }
    }
}.let { Letto(it.uscita.toString(), it.stili, it.tocchi) }

private class Lettura {
    val uscita = StringBuilder()
    val stili = mutableListOf<AnnotatedString.Range<Letto.Segno>>()
    val tocchi = mutableListOf<Tocco>()

    fun segna(segno: Letto.Segno, scrivi: () -> Unit) {
        val da = uscita.length
        scrivi()
        if (uscita.length > da) stili += AnnotatedString.Range(segno, da, uscita.length)
    }

    fun frase(testo: String) {
        var fin = 0
        for (trovato in SEGNI.findAll(testo)) {
            uscita.append(testo, fin, trovato.range.first)
            fin = trovato.range.last + 1
            val (codice, termine, spiegazione, aMeta, titolo, indirizzo, nudo, grassetto, enfasi) = trovato.destructured
            when {
                codice.isNotEmpty() -> segna(Letto.Segno.CODICE) { uscita.append(codice) }
                termine.isNotBlank() && spiegazione.isNotBlank() -> spiega(termine.trim(), spiegazione.trim())
                aMeta.isNotBlank() -> frase(aMeta.trim())
                titolo.isNotEmpty() -> link(indirizzo) { frase(titolo) }
                nudo.isNotEmpty() -> separaCoda(nudo).let { (url, coda) -> link(url) { uscita.append(url) }; uscita.append(coda) }
                grassetto.isNotEmpty() -> segna(Letto.Segno.GRASSETTO) { frase(grassetto) }
                enfasi.isNotEmpty() -> frase(enfasi)
                else -> uscita.append(trovato.value)
            }
        }
        uscita.append(testo, fin, testo.length)
    }

    private fun spiega(termine: String, spiegazione: String) {
        val da = uscita.length
        val prima = tocchi.size
        frase(termine)
        // Un tocco solo per parola: un link dentro il termine lascia il posto alla spiegazione.
        while (tocchi.size > prima) tocchi.removeAt(tocchi.lastIndex)
        tocchi += Tocco.Spiegazione(da, uscita.length, uscita.substring(da), senzaSegni(spiegazione))
    }

    /** Il testo del modello non è fidato: uno schema diverso da questi (`intent:`, `file:`) resta testo. */
    private fun link(indirizzo: String, scrivi: () -> Unit) {
        val da = uscita.length
        val prima = tocchi.size
        scrivi()
        while (tocchi.size > prima) tocchi.removeAt(tocchi.lastIndex)
        if (SCHEMA_SICURO.containsMatchIn(indirizzo) && uscita.length > da) tocchi += Tocco.Link(da, uscita.length, "Apri ${uscita.substring(da)}", indirizzo)
    }
}

private val TITOLO = Regex("""\s*#{1,6}\s+(.+)""")
private val VOCE = Regex("""(\s*)[-*]\s+(\S.*)""")
private val SCHEMA_SICURO = Regex("^(?:https?|mailto):", RegexOption.IGNORE_CASE)

/** In quest'ordine: codice, spiegazione, spiegazione che sta ancora arrivando, link col titolo, indirizzo nudo, grassetto, enfasi. */
private val SEGNI = Regex(
    listOf(
        """(?:```(?=[^`\n]+```)|`)([^`\n]+)(?:```|`)""",
        """\{\{([^{}|\n]+)\|((?:[^{}\n]++|\{\{[^{}\n]*\}\}|\{[^{}\n]*\})++)\}\}""",
        """\{\{([^{}|\n]+)\|[^\n]*$""",
        """\[([^\[\]\n]+)\]\(((?:[^()\s]++|\([^()\s]*\))++)\)""",
        """(\bhttps?://[^\s<>"«»“”]+)""",
        """\*\*([^*\n]+)\*\*""",
        """(?<![*\w])\*(?!\s)([^*\n]+)\*(?!\*)""",
    ).joinToString("|"),
    RegexOption.IGNORE_CASE,
)

private const val STACCATI_IN_CODA = ".,;:!?…’'*"

/** Il punto che chiude la frase non è dell'indirizzo, e una parentesi in coda lo è solo se l'indirizzo l'aveva aperta. */
private fun separaCoda(indirizzo: String): Pair<String, String> {
    var fine = indirizzo.length
    while (fine > 0) {
        val ultimo = indirizzo[fine - 1]
        val aperta = when (ultimo) { ')' -> '('; ']' -> '['; else -> null }
        val fuori = if (aperta == null) ultimo in STACCATI_IN_CODA
        else indirizzo.take(fine).let { testo -> testo.count { it == ultimo } > testo.count { it == aperta } }
        if (!fuori) break
        fine--
    }
    return indirizzo.take(fine) to indirizzo.drop(fine)
}

/** Un rettangolo per ogni riga su cui sta il pezzo: uno solo, su due righe, coprirebbe anche ciò che gli sta accanto. */
internal fun TextLayoutResult.righe(pezzo: IntRange): List<Rect> =
    (getLineForOffset(pezzo.first)..getLineForOffset(pezzo.last)).map { riga ->
        val primo = getBoundingBox(maxOf(pezzo.first, getLineStart(riga)))
        val ultimo = getBoundingBox(minOf(pezzo.last + 1, getLineEnd(riga)) - 1)
        Rect(minOf(primo.left, ultimo.left), getLineTop(riga), maxOf(primo.right, ultimo.right), getLineBottom(riga))
    }

/** Il pezzo più vicino al dito, se il dito ci sta sopra: una parola è bassa, il suo posto è alto un [polpastrello]. */
private fun TextLayoutResult.toccato(tocchi: List<Tocco>, dito: Offset, polpastrello: Float, lato: Float): Tocco? =
    tocchi.flatMap { tocco -> righe(tocco.da until tocco.a).map { tocco to it } }
        .filter { (_, qui) ->
            abs(dito.y - qui.center.y) <= maxOf(polpastrello, qui.height) / 2 && dito.x in qui.left - lato..qui.right + lato
        }
        .minByOrNull { (_, qui) -> abs(dito.y - qui.center.y) }?.first
