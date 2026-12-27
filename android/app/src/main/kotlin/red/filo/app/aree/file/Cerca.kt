package red.filo.app.aree.file

import red.filo.app.comune.erroriAllInizio
import red.filo.app.comune.normalizza

/** Dove sta una parola cercata, dal posto che dice di più. [CORRETTA]: c'è solo perdonando un errore. */
internal enum class Trovata { NOME, POSTO, TESTO, CORRETTA }

/** [punti]: più bassi, meglio risponde. [nelTesto]: le parole che stanno solo lì, da far vedere nella riga. */
internal class FileTrovato(val file: FileNoto, val punti: Int, val nelTesto: List<String>)

/** [file]: dal migliore. [cadute]: le parole che nessuno di questi ha. [chiaro]: il primo è quello, senza dubbi. */
internal class Cercati(val file: List<FileTrovato>, val cadute: List<String>, val chiaro: Boolean) {
    companion object {
        val NIENTE = Cercati(emptyList(), emptyList(), false)
    }
}

/** Sotto, dentro il testo di un documento una parola si trova per caso. */
private const val LETTERE_NEL_TESTO = 4
private const val LETTERE_NEL_NOME = 3

/** Quante parole giuste si provano al posto di una scritta male. */
private const val CORREZIONI = 3

/** Cerca [frase] fra i file di [dove]. Solo confronti su ciò che è già in memoria: si chiama a ogni lettera. */
internal fun cerca(frase: Frase, dove: Istantanea, prime: (FileNoto) -> Prime?, vocabolario: Vocabolario, siVede: (FileNoto) -> Boolean): Cercati {
    val giusti = dove.tutti.filter { siVede(it) && corrisponde(frase, it) }
    if (frase.parole.isEmpty()) {
        if (!frase.seNeParla) return Cercati.NIENTE
        val file = inOrdine(frase, soloIGiorniGiusti(frase, giusti.map { FileTrovato(it, 0, emptyList()) }))
        return Cercati(file, emptyList(), file.isNotEmpty() && (file.size == 1 || frase.lUltimo))
    }

    val corrette = frase.parole.associateWith { parola -> if (giusti.any { posto(it, prime(it), parola, frase.seNeParla) != null }) emptyList() else simili(parola, vocabolario, frase.seNeParla) }
    val quante = IntArray(giusti.size)
    val punti = IntArray(giusti.size)
    var piu = 0
    giusti.forEachIndexed { i, file ->
        val testo = prime(file)
        for (parola in frase.parole) {
            val dove1 = posto(file, testo, parola, frase.seNeParla) ?: Trovata.CORRETTA.takeIf { corrette.getValue(parola).any { posto(file, testo, it, frase.seNeParla) != null } } ?: continue
            quante[i]++
            punti[i] += dove1.ordinal
        }
        piu = maxOf(piu, quante[i])
    }
    // Se la frase non parla di file ci devono essere tutte: un PDF che ha una parola su tre non è una risposta.
    if (!frase.seNeParla && piu < frase.parole.size) return Cercati.NIENTE
    if (piu == 0) {
        // Una parola che non sta scritta da nessuna parte non azzera: restano la foto di quel giorno, il PDF di quell'app.
        val resta = frase.quando != null || frase.da != null || frase.cercato?.dentro != null
        if (!resta) return Cercati(emptyList(), frase.parole, false)
        // «Bolletta di ieri»: se non è scritto da nessuna parte restano i documenti di ieri, non le foto.
        val restano = if (frase.cercato == null && frase.parole.any(frase::carta)) giusti.filter { it.genere in Cercato.DOCUMENTO.generi } else giusti
        return Cercati(inOrdine(frase, soloIGiorniGiusti(frase, restano.map { FileTrovato(it, 0, emptyList()) })), frase.parole, false)
    }
    val migliori = giusti.indices.filter { quante[it] == piu }.map { i ->
        val file = giusti[i]
        val testo = prime(file)
        FileTrovato(file, punti[i], frase.parole.flatMap { listOf(it) + corrette.getValue(it) }.filter { posto(file, testo, it, frase.seNeParla) == Trovata.TESTO })
    }
    val file = inOrdine(frase, soloIGiorniGiusti(frase, migliori))
    val cadute = frase.parole.filter { p -> file.none { f -> (listOf(p) + corrette.getValue(p)).any { posto(f.file, prime(f.file), it, frase.seNeParla) != null } } }
    val chiaro = piu == frase.parole.size && file.isNotEmpty() && (file.size == 1 || frase.lUltimo || (file[0].punti == 0 && file[1].punti > 0))
    return Cercati(file, cadute, chiaro)
}

private fun corrisponde(frase: Frase, file: FileNoto): Boolean {
    val cercato = frase.cercato
    if (cercato != null && (file.genere !in cercato.generi || (cercato == Cercato.SCREENSHOT && !file.screenshot))) return false
    if (frase.da != null && file.da != frase.da && !(frase.da == Provenienza.SCARICATI && file.scaricato)) return false
    return frase.quando == null || frase.quando.posto(file.giorno) >= 0
}

/** Chi dice «la settimana scorsa» può sbagliare di un giorno: quelli vicini si mostrano solo se di giusti non ce ne sono. */
private fun soloIGiorniGiusti(frase: Frase, trovati: List<FileTrovato>): List<FileTrovato> {
    val quando = frase.quando ?: return trovati
    return trovati.filter { quando.posto(it.file.giorno) == 0 }.ifEmpty { trovati }
}

private fun posto(file: FileNoto, testo: Prime?, parola: String, seNeParla: Boolean): Trovata? = when {
    " $parola" in file.paroleNome || (parola.length >= LETTERE_NEL_TESTO && parola in file.paroleNome) -> Trovata.NOME.takeIf { seNeParla || parola.length >= LETTERE_NEL_NOME }
    // La cartella «WhatsApp Documents» non deve far uscire un file a chi cerca l'app.
    seNeParla && " $parola" in file.parolePosto -> Trovata.POSTO
    testo != null && (seNeParla || parola.length >= LETTERE_NEL_TESTO) && " $parola" in testo.cercabile -> Trovata.TESTO
    else -> null
}

private fun simili(parola: String, vocabolario: Vocabolario, seNeParla: Boolean): List<String> {
    if (parola.length < (if (seNeParla) 4 else 6) || parola.any { it.isDigit() }) return emptyList()
    val massimo = if (parola.length < 7) 1 else 2
    val trovate = vocabolario.conIniziale(parola[0]).mapNotNull { vera -> erroriAllInizio(parola, vera, massimo).takeIf { it >= 0 }?.let { it to vera } }
    val meno = trovate.minOfOrNull { it.first } ?: return emptyList()
    return trovate.filter { it.first == meno }.map { it.second }.sortedBy { it.length }.take(CORREZIONI)
}

private fun inOrdine(frase: Frase, trovati: List<FileTrovato>): List<FileTrovato> {
    // Le foto fatte da chi cerca prima di quelle dei gruppi, ma solo a pari giorno; gli screenshot per ultimi.
    val foto = frase.da == null && (frase.cercato == Cercato.FOTO || frase.cercato == Cercato.VIDEO)
    fun rango(f: FileNoto) = when { !foto -> 0; f.screenshot -> 2; f.da == Provenienza.FOTOCAMERA -> 0; else -> 1 }
    return trovati.sortedWith(compareBy<FileTrovato> { it.punti }.thenByDescending { it.file.giorno }.thenBy { rango(it.file) }.thenByDescending { it.file.quando })
}

private val PAROLA = Regex("[\\p{L}\\p{N}]+")

/** Il pezzo di [testo] attorno alla prima parola che comincia come una di [parole]: «…consuntivo 2026, condominio…». */
internal fun pezzoAttorno(testo: String, parole: List<String>): String? {
    val trovata = PAROLA.findAll(testo).firstOrNull { p -> normalizza(p.value).let { n -> parole.any(n::startsWith) } } ?: return null
    // La riga taglia in fondo: la parola cercata deve stare all'inizio.
    val prima = testo.substring(maxOf(0, trovata.range.first - PRIMA), trovata.range.first).let { if (it.length < PRIMA) it else it.substringAfter(' ') }
    val fine = minOf(testo.length, trovata.range.last + 1 + DOPO)
    val dopo = testo.substring(trovata.range.first, fine).let { if (fine == testo.length) it else it.substringBeforeLast(' ') }
    return "«" + (if (prima.length == trovata.range.first) "" else "…") + prima + dopo + (if (fine == testo.length) "" else "…") + "»"
}

private const val PRIMA = 12
private const val DOPO = 80
