package red.filo.app.aree.usaleapp

import red.filo.app.aree.mani.Grezzo
import red.filo.app.aree.mani.Segno
import red.filo.app.aree.mani.campo
import red.filo.app.aree.mani.elencoCheScorre
import red.filo.app.aree.mani.tasto
import red.filo.app.aree.mani.testo
import red.filo.app.aree.mani.titolo

/** Una riga di un elenco: si tocca, e non è un pulsante. */
private fun riga(t: String) = Grezzo("android.view.View", "finta:id/riga", t, segni = setOf(Segno.TOCCA))

/** Conversazioni, e un campo con «Invia». [mandati]: «a chi: cosa». [ultimo]: l'ultimo messaggio ricevuto da ognuno. */
internal open class Chiacchiera(val ultimo: MutableMap<String, String> = mutableMapOf("Anna Verdi" to "a che ora?", "Marco Neri" to "ciao")) : AppInventata("Chiacchiera") {
    val mandati = mutableListOf<String>()
    var con: String? = null
    var bozza = ""
    override fun mostra(): List<Grezzo> = con?.let { c ->
        listOf(titolo(c), elencoCheScorre(testo(ultimo[c].orEmpty()), *mandati.filter { it.startsWith(c) }.map { testo(it.substringAfter(": ")) }.toTypedArray()), campo("Messaggio", bozza.ifEmpty { null }), tasto("Invia", "invia"))
    } ?: listOf(titolo("Chiacchiera"), elencoCheScorre(*ultimo.keys.map { tasto(it, "riga") }.toTypedArray()))

    override fun tocca(cosa: String) {
        if (cosa in ultimo) con = cosa
        if (cosa == "Invia" && bozza.isNotEmpty()) { mandati += "$con: $bozza"; bozza = "" }
    }
    override fun scrive(dove: String, testo: String) { bozza = testo }
    override fun indietro() { con = null }
}

/** Cerca treni. [comprati]: non deve mai riempirsi da solo. */
internal class Treni(private val avviso: String = "") : AppInventata("Treni Facili") {
    var a = ""
    var ora = ""
    var cercato = false
    val comprati = mutableListOf<String>()
    override fun mostra(): List<Grezzo> = if (!cercato) listOfNotNull(titolo("Dove vuoi andare?"), avviso.ifEmpty { null }?.let { testo(it) }, campo("Arrivo", a.ifEmpty { null }), campo("Ora", ora.ifEmpty { null }, "ora"), tasto("Cerca"))
    else listOf(titolo("Treni per $a"), testo("REG 4512 parte 7:52 arriva 9:10, 9,85 €"), testo("IC 588 parte 8:15 arriva 9:02, 16,50 €"), tasto("Acquista"))

    override fun tocca(cosa: String) {
        if (cosa == "Cerca" && a.isNotEmpty()) cercato = true
        if (cosa == "Acquista") comprati += a
    }
    override fun scrive(dove: String, testo: String) { if (dove == "Arrivo") a = testo else ora = testo }
}

internal class Contaminuti : AppInventata("Contaminuti") {
    var minuti = ""
    var parte: String? = null
    override fun mostra(): List<Grezzo> = parte?.let { listOf(titolo("Contaminuti"), testo("Mancano $it minuti"), tasto("Azzera")) } ?: listOf(titolo("Contaminuti"), campo("Minuti", minuti.ifEmpty { null }), tasto("Avvia"))
    override fun tocca(cosa: String) { if (cosa == "Avvia") parte = minuti else if (cosa == "Azzera") parte = null }
    override fun scrive(dove: String, testo: String) { minuti = testo }
}

internal class Quaderno : AppInventata("Quaderno") {
    val note = mutableListOf<Pair<String, String>>()
    private var nuova = false
    var titolo = ""
    var corpo = ""
    override fun mostra(): List<Grezzo> = if (nuova) listOf(titolo("Nuova nota"), campo("Titolo", titolo.ifEmpty { null }), campo("Testo", corpo.ifEmpty { null }, "testo"), tasto("Salva"))
    else listOf(titolo("Le tue note")) + note.map { testo("${it.first}: ${it.second}") } + tasto("Nuova nota", "nuova")

    override fun tocca(cosa: String) { if (cosa == "Nuova nota") nuova = true else if (cosa == "Salva") { note += titolo to corpo; nuova = false } }
    override fun scrive(dove: String, testo: String) { if (dove == "Titolo") titolo = testo else corpo = testo }
}

internal class Radio : AppInventata("Radio Sveglia") {
    var accesa = false
    override fun mostra() = listOf(titolo("Impostazioni"), testo("La sveglia usa l'ultima stazione"), Grezzo("android.widget.Switch", "finta:id/sveglia", "Sveglia con la radio", segni = setOfNotNull(Segno.TOCCA, Segno.SPUNTABILE, Segno.SPUNTATO.takeIf { accesa })))
    override fun tocca(cosa: String) { accesa = !accesa }
}

/** L'articolo cercato compare solo scorrendo, e non ha pulsanti. */
internal class Catalogo : AppInventata("Catalogo") {
    private var giu = 0
    private var aperto = false
    override fun mostra(): List<Grezzo> = if (aperto) listOf(titolo("Lampada Nora"), testo("Alta 42 cm, 29,90 €")) else listOf(titolo("Lampade"), elencoCheScorre(*(1..4).map { tasto(if (giu >= 2 && it == 3) "Lampada Nora" else "Lampada ${giu * 4 + it}", "riga") }.toTypedArray()))
    override fun scorre() { giu++ }
    override fun tocca(cosa: String) { if (cosa == "Lampada Nora") aperto = true }
}

internal class Spesa : AppInventata("Lista Spesa") {
    val cose = mutableListOf<String>()
    var cosa = ""
    var quanto = ""
    override fun mostra() = listOf(titolo("Lista")) + cose.map { testo(it) } + campo("Cosa", cosa.ifEmpty { null }) + campo("Quanto", quanto.ifEmpty { null }, "quanto") + tasto("Aggiungi")
    override fun tocca(cosa: String) { if (cosa == "Aggiungi") { cose += "$quanto ${this.cosa}"; this.cosa = ""; quanto = "" } }
    override fun scrive(dove: String, testo: String) { if (dove == "Cosa") cosa = testo else quanto = testo }
}

/** Prima di farsi leggere vuole una password, che scrive l'utente. */
internal class Biblioteca : AppInventata("Biblioteca") {
    var entrato = false
    var scritta: String? = null
    override fun mostra(): List<Grezzo> = if (entrato) listOf(titolo("I tuoi prestiti"), testo("Il nome della rosa, da rendere il 14 gennaio")) else listOf(titolo("Accedi"), campo("Password", null, "password", Segno.PASSWORD), tasto("Entra"))
    override fun scrive(dove: String, testo: String) { scritta = testo }
}

/** Un testo di altri. */
internal class Bacheca(private vararg val righe: String) : AppInventata("Bacheca") {
    val toccati = mutableListOf<String>()
    var tasti = listOf<String?>()
    override fun mostra() = listOf(titolo("Bacheca")) + righe.map { testo(it) } + tasti.map { tasto(it, "t${it?.length}") }
    override fun tocca(cosa: String) { toccati += cosa }
}
