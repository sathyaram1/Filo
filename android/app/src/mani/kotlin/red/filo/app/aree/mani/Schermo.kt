package red.filo.app.aree.mani

import red.filo.app.comune.Copertura.Scritta

/** Cosa Android dice di un elemento. */
enum class Segno { TOCCA, LUNGO, SCORRE, SCRIVE, SPUNTABILE, SPUNTATO, SPENTO, PASSWORD, RISERVATO, TITOLO, RIGA_SOLA, IN_FILA }

/**
 * Un elemento come lo dà Android, prima di qualunque regola. [nodo]: con cosa il telefono lo ritrova. Il testo di un campo
 * [Segno.PASSWORD] o [Segno.RISERVATO] non c'è: non è stato chiesto.
 */
class Grezzo(
    val classe: String? = null,
    val id: String? = null,
    val testo: String? = null,
    val descrizione: String? = null,
    val suggerimento: String? = null,
    val etichetta: String? = null,
    val segni: Set<Segno> = emptySet(),
    val lungo: Int = 0,
    val cima: Int = 0,
    val fondo: Int = 0,
    val figli: List<Grezzo> = emptyList(),
    val nodo: Any? = null,
    val sinistra: Int = 0,
    val destra: Int = 0,
) {
    val zona get() = Zona(sinistra, cima, destra, fondo)

    /** Lo stesso albero, con quei testi nei campi. */
    fun coi(testi: Map<Grezzo, String>): Grezzo =
        Grezzo(classe, id, testi[this] ?: testo, descrizione, suggerimento, etichetta, segni, lungo, cima, fondo, figli.map { it.coi(testi) }, nodo, sinistra, destra)
}

/** Un pezzo di schermo, in pixel. */
data class Zona(val sinistra: Int, val cima: Int, val destra: Int, val fondo: Int) {
    val area get() = maxOf(0, destra - sinistra).toLong() * maxOf(0, fondo - cima)
}

/** Con cosa si riconosce un elemento da una lettura all'altra. [posto]: quale, fra [quanti] uguali in tutto. */
internal data class Impronta(val ruolo: Ruolo, val classe: String?, val id: String?, val nome: String?, val acceso: Boolean?, val intorno: String?, val posto: Int = 0, val quanti: Int = 1) {
    /** Lo stesso pulsante, anche se intanto ha cambiato nome o stato. */
    fun stessoPosto(altra: Impronta) = id != null && id == altra.id && classe == altra.classe

    /** Quella di prima, se intorno a lui è andato avanti solo un orologio. */
    fun senzaOre() = copy(intorno = senzaOre(intorno), posto = 0, quanti = 1)

    companion object {
        private val ORE = Regex("(?<![\\d:])\\d{1,2}(?::\\d{2}){1,2}(?![\\d:])|\\d{1,3}\\s?%")
        fun senzaOre(testo: String?) = testo?.replace(ORE, "·")
    }
}

/** Un elemento con ciò che c'è scritto davvero: serve alle regole, e non esce da [Lettura]. [riga]: di un elenco, dove toccare apre. */
internal class Letto(val grezzo: Grezzo, val ruolo: Ruolo, val nome: String?, val valore: String?, val segreto: Segreto?, val elenco: Letto?, val intorno: String?, val inBarra: Boolean, val riga: Boolean) {
    val acceso = if (Segno.SPUNTABILE in grezzo.segni) Segno.SPUNTATO in grezzo.segni else null
    lateinit var impronta: Impronta
    lateinit var elemento: Elemento
    val siPreme get() = Segno.TOCCA in grezzo.segni || Segno.LUNGO in grezzo.segni || Segno.SPUNTABILE in grezzo.segni
}

/**
 * Una schermata letta e ripulita. Tutto ciò che esce ([schermo]) è già coperto; le parole vere restano qui dentro, per il
 * peso dei gesti, e finiscono col compito.
 */
internal class Lettura(val app: String, private val radice: Grezzo, private val regole: Regole, private val velo: Velo, private val tagliato: Boolean = false) {
    val letti = mutableListOf<Letto>()

    /** Come si leggerebbe con quei testi già nei campi. */
    fun coi(testi: Map<Grezzo, String>) = Lettura(app, radice.coi(testi), regole, velo, tagliato)

    val altezza = radice.fondo
    private val tutte = scritte(radice)

    init {
        raccogli(radice, null, false, null, false, false)
        val uguali = letti.groupBy { it.improntaNuda() }
        for ((nuda, stessi) in uguali) stessi.forEachIndexed { i, l -> l.impronta = nuda.copy(posto = i, quanti = stessi.size) }
    }

    /** Il testo in alto: in una chat è con chi si parla, e spesso si tocca per aprire la sua scheda. */
    val titolo: String? = letti.takeWhile { it.ruolo != Ruolo.CAMPO && it.ruolo != Ruolo.ELENCO }.firstNotNullOfOrNull { l ->
        when {
            l.siPreme && l.grezzo.classe.orEmpty().endsWith("Button") -> null
            l.siPreme -> titoloIn(l.grezzo, ::siChiamaTitolo) ?: if (l.inBarra) titoloIn(l.grezzo) { diceQualcosa(it.testo) } else null
            l.ruolo == Ruolo.TITOLO || siChiamaTitolo(l.grezzo) || l.inBarra && diceQualcosa(l.nome) -> l.nome
            else -> null
        }
    }

    private val premibili = letti.filter { it.siPreme }

    /** Con tutte e dieci le cifre un «5» è un tasto che scrive 5; da solo può essere il conto su un'icona. */
    val tastierino = premibili.mapNotNull { it.nome?.singleOrNull()?.takeIf(Char::isDigit) }.toSet().size == 10

    /** Sette numeri di fila oltre il dieci sono giorni: un «14» lì è un nome. Da uno a dieci può essere un voto. */
    val calendario = premibili.mapNotNull { it.nome?.takeIf { n -> n.length <= 2 && n.all(Char::isDigit) }?.toInt() }.toSet().let { n -> (5..25).any { da -> n.containsAll((da..da + 6).toList()) } }

    /** Si scrive a qualcuno: ciò che si tocca può mandare, anche se sta in un elenco. */
    val siScrive = letti.any { eMessaggio(it) && !regole.eRicerca(it.nome) && !regole.eRicerca(idDi(it.grezzo)) }

    /** C'è un tasto che dopo applica ciò che si sceglie: finché non si preme, una scelta non cambia niente. */
    val siApplicaDopo = premibili.any { it.ruolo == Ruolo.PULSANTE && !it.inBarra && it.nome.orEmpty().any(Char::isLetter) && !regole.rinuncia(it.nome) && !regole.eUnPosto(it.nome) }
    private val frasi = letti.filter { (it.ruolo == Ruolo.TESTO || it.ruolo == Ruolo.TITOLO) && it.nome != null }

    /** Pochi tasti e nessun messaggio da scrivere: ciò che c'è scritto parla di loro. In una chat l'ha scritto un altro. */
    private val piccola = premibili.size <= 4 && letti.none(::eMessaggio)

    /** Tasti con le cifre sotto una scritta che parla di PIN o di password: ogni cifra è un pezzo del codice. */
    val battuto: Segreto? = (frasi.map { it.nome } + titolo).firstNotNullOfOrNull(regole::segreto)?.takeIf { premibili.mapNotNull(::cifra).toSet().size == 10 }

    /** «7», o «7 PQRS». */
    fun cifra(l: Letto) = l.nome?.takeIf { n -> n.first().isDigit() && n.drop(1).none(Char::isDigit) }?.first()

    private fun tutti(g: Grezzo): List<Grezzo> = listOf(g) + g.figli.flatMap(::tutti)

    /** La figura più grande che Android dichiara, con ciò che non se ne legge. Un riquadro vuoto no: può averci dentro una parte riservata. */
    val figura: Grezzo? get() = tutti(radice).filter { g -> g.figli.isEmpty() && FIGURE.any { it in g.classe.orEmpty() } && g.zona.area > 0 }.maxByOrNull { it.zona.area }

    /** Le zone che in un'immagine non si devono vedere: ciò che il velo copre, e ciò che l'app dichiara riservato. */
    val coperte: List<Zona> get() = letti.filter { it.elemento.coperto }.map { it.grezzo.zona } + tutti(radice).filter { Segno.RISERVATO in it.segni }.map { it.zona }

    /** Una finestra che chiede: il suo testo dice cosa fa l'«OK». */
    val dialogo: List<Letto>? = frasi.takeIf { piccola && premibili.any { regole.rinuncia(it.nome) || regole.rimanda(it.nome) } }?.ifEmpty { null }
    private val detto = dialogo?.joinToString(" ") { it.nome!! }
    val dialogoVietato = regole.vietato(detto)

    /** «Continuando accetti…»: lì anche «Avanti» fa partire qualcosa. */
    val staPer = regole.staPer(frasi.joinToString(" ") { it.nome!! })
    val verboDelDialogo: Verbo? = Verbo.CANCELLA.takeIf { dialogo.orEmpty().any { regole.disdice(it.nome) } } ?: regole.verbo(detto, etichetta = false)

    /** Dove si paga anche «Continua» paga. */
    private val siPaga: Boolean = letti.any { it.segreto == Segreto.CARTA } || regole.verbo(titolo, etichetta = false) == Verbo.PAGA ||
        conImporto(frasi) && frasi.any { regole.eTotale(it.nome) }

    /** Un importo può stare in una riga che si tocca, e un tasto accanto a lui di solito lo paga. */
    fun paga(l: Letto): Boolean {
        if (siPaga) return true
        val scritte = letti.filter { it in frasi || it.ruolo == Ruolo.VOCE }
        return l.ruolo == Ruolo.PULSANTE && conImporto(scritte) && (piccola || regole.assenso(l.nome) || scritte.any { regole.eTotale(it.nome) })
    }

    /** Insieme: la cifra e la valuta stanno a volte in due scritte. */
    private fun conImporto(quali: List<Letto>) = IMPORTO.containsMatchIn(quali.joinToString(" ") { it.nome.orEmpty() })

    val schermo: Schermo = esce(tagliato)

    fun eMessaggio(l: Letto) = l.ruolo == Ruolo.CAMPO && (regole.eMessaggio(l.nome) || regole.eMessaggio(idDi(l.grezzo)))
    private fun idDi(g: Grezzo) = g.id?.substringAfter(":id/")
    private fun siChiamaTitolo(g: Grezzo) = Segno.TITOLO in g.segni || regole.eTitolo(idDi(g))

    /** Un nome o un numero di telefono, non il conto dei messaggi da leggere. */
    private fun diceQualcosa(t: String?) = t != null && (t.any(Char::isLetter) || t.count(Char::isDigit) > 4)

    /** Il primo testo dentro qualcosa che si tocca. Un pulsante a icona non ne ha, e il suo nome non è un titolo. */
    private fun titoloIn(g: Grezzo, quale: (Grezzo) -> Boolean): String? = g.testo.pieno()?.takeIf { quale(g) }
        ?: g.figli.firstNotNullOfOrNull { f -> if (f.segni.any { it in FA_QUALCOSA }) null else titoloIn(f, quale) }

    private fun raccogli(g: Grezzo, elenco: Letto?, inBarra: Boolean, riga: Grezzo?, inCodici: Boolean, inFila: Boolean) {
        val barra = inBarra || g.classe.orEmpty().let { "Toolbar" in it || "ActionBar" in it }
        val premibile = Segno.TOCCA in g.segni || Segno.LUNGO in g.segni || Segno.SPUNTABILE in g.segni
        val campo = Segno.SCRIVE in g.segni || Segno.PASSWORD in g.segni
        val dentro = if (premibile && !campo) g.figli.mapNotNull(::testoFermo).joinToString(" ").ifBlank { null } else null
        val proprio = g.testo.pieno() ?: g.descrizione.pieno()
        val ruolo = when {
            campo -> Ruolo.CAMPO
            Segno.SPUNTABILE in g.segni -> Ruolo.SPUNTA
            premibile -> if (g.classe.orEmpty().endsWith("Button") || proprio != null || dentro == null) Ruolo.PULSANTE else Ruolo.VOCE
            Segno.SCORRE in g.segni -> Ruolo.ELENCO
            proprio == null -> null
            Segno.TITOLO in g.segni -> Ruolo.TITOLO
            else -> Ruolo.TESTO
        }
        var mio: Letto? = null
        if (ruolo != null) {
            val prima = letti.lastOrNull()?.takeIf { it.ruolo == Ruolo.TESTO }?.takeUnless { campo && messaggioArrivato(it, g, elenco) }?.nome
            val nome = if (campo) g.suggerimento.pieno() ?: g.etichetta.pieno() ?: g.descrizione.pieno() ?: prima else listOfNotNull(proprio, g.descrizione.pieno(), dentro).distinct().joinToString(" ").ifBlank { null }
            val segreto = if (campo) segreto(g, nome, prima, inCodici) else null
            // Fuori da un campo un elemento riservato si vede che c'è, e basta.
            mio = Letto(g, ruolo, nome, if (campo && segreto == null) g.testo.pieno() else null, segreto, elenco, riga?.takeIf { ruolo == Ruolo.PULSANTE || ruolo == Ruolo.SPUNTA }?.let(::testoTutto), barra,
                Segno.IN_FILA in g.segni || inFila && !g.classe.orEmpty().endsWith("Button") || ruolo == Ruolo.VOCE && elenco != null && scritte(g) >= 2)
            letti += mio
        }
        val suo = if (Segno.SCORRE in g.segni) mio ?: elenco else elenco
        val sua = rigaDi(g, riga)
        // I codici si scrivono spesso una cifra per casella.
        val codici = inCodici || caselle(g) >= 3 && pezzi(g) <= 2 * RIGA
        for (f in g.figli) {
            // Le parole dentro una riga toccabile sono già il suo nome; i pulsanti lì dentro restano pulsanti.
            if (dentro != null && testoFermo(f) != null && f.figli.isEmpty()) continue
            raccogli(f, suo, barra, sua, codici, Segno.SCORRE in g.segni)
        }
    }

    /** Sopra il campo di una chat c'è l'elenco, e la sua ultima scritta è un messaggio: non è il nome del campo. */
    private fun messaggioArrivato(sopra: Letto, g: Grezzo, elenco: Letto?) =
        sopra.elenco != elenco && listOf(g.suggerimento, g.etichetta, g.descrizione, idDi(g)).any(regole::eMessaggio)

    /** Quante scritte ha dentro. Ciò che scorre è una schermata, non una riga: cambia da sé, e non parla dei pulsanti accanto. */
    private fun scritte(g: Grezzo): Int =
        if (Segno.SCORRE in g.segni) RIGA + 1 else (if (Segno.SCRIVE !in g.segni && (g.testo.pieno() ?: g.descrizione.pieno()) != null) 1 else 0) + g.figli.sumOf(::scritte)

    /** In una schermata con poche scritte ciò che le contiene quasi tutte non è una riga: è la schermata. */
    private fun rigaDi(g: Grezzo, sopra: Grezzo?): Grezzo? {
        val sue = scritte(g)
        return if (sue < 2) sopra else g.takeIf { sue < tutte && (sue <= CORTA || sue <= RIGA && sue * 2 <= tutte) }
    }

    private fun pezzi(g: Grezzo): Int = 1 + g.figli.sumOf(::pezzi)

    private fun segreto(g: Grezzo, nome: String?, prima: String?, inCodici: Boolean): Segreto? = when {
        Segno.PASSWORD in g.segni || Segno.RISERVATO in g.segni -> Segreto.PASSWORD
        else -> listOf(g.suggerimento, g.etichetta, g.descrizione, nome, prima, idDi(g)).firstNotNullOfOrNull(regole::segreto)
            ?: Segreto.CODICE.takeIf { inCodici && g.lungo in 1..2 }
    }

    private fun caselle(g: Grezzo): Int = (if (Segno.SCRIVE in g.segni && g.lungo in 1..2) 1 else 0) + g.figli.sumOf(::caselle)

    private fun Letto.improntaNuda() = Impronta(ruolo, grezzo.classe, grezzo.id, nome, acceso, intorno)

    /** Il testo di [g] e di ciò che ha dentro, finché non c'è un altro elemento che fa qualcosa. */
    private fun testoFermo(g: Grezzo): String? =
        if (g.segni.any { it in FA_QUALCOSA }) null else (listOfNotNull(g.testo.pieno() ?: g.descrizione.pieno()) + g.figli.mapNotNull(::testoFermo)).joinToString(" ").ifBlank { null }

    private fun testoTutto(g: Grezzo): String? =
        ((if (Segno.SCRIVE in g.segni) emptyList() else listOfNotNull(g.testo.pieno() ?: g.descrizione.pieno())) + g.figli.mapNotNull(::testoTutto)).joinToString(" ").ifBlank { null }

    private fun esce(tagliato: Boolean): Schermo {
        // «CONTINUA» su un pulsante ha la forma di un codice, e non lo è.
        fun tasto(l: Letto) = (l.ruolo == Ruolo.PULSANTE || l.ruolo == Ruolo.SPUNTA) && l.nome.orEmpty().trim().split(' ').size <= NOME
        val coperti = velo.su(letti.flatMap { l -> listOf(l.nome?.let { Scritta(it, tasto(l)) }, l.valore?.let(::Scritta)) })
        val numeri = letti.withIndex().associate { (i, l) -> l to i + 1 }
        letti.forEachIndexed { i, l ->
            val (nome, valore) = coperti[i * 2] to coperti[i * 2 + 1]
            l.elemento = Elemento(
                i + 1, l.ruolo, nome.testo, valore.testo, nome.coperto || valore.coperto || l.segreto != null,
                l.acceso, Segno.SPENTO !in l.grezzo.segni, l.segreto, l.elenco?.let(numeri::get),
            )
        }
        return Schermo(app, titolo?.let(velo::su), letti.map { it.elemento }, tagliato)
    }

    companion object {
        val IMPORTO = Regex("(?:€|\\$|£|\\b(?:eur|euro|usd|gbp|chf)\\b)\\s?\\d[\\d.,' ]*|\\d[\\d.,']*\\s?(?:€|\\$|£|\\b(?:eur|euro|usd|gbp|chf)\\b)", RegexOption.IGNORE_CASE)
        private val FIGURE = listOf("Image", "SurfaceView", "TextureView")
        private val FA_QUALCOSA =setOf(Segno.TOCCA, Segno.LUNGO, Segno.SCRIVE, Segno.SPUNTABILE, Segno.SCORRE, Segno.PASSWORD)

        /** Quante scritte può avere una riga perché ciò che ha intorno un pulsante parli di lui. */
        private const val RIGA = 12
        private const val CORTA = 4

        /** Più parole di così su un pulsante sono un contenuto che si tocca, non il nome del pulsante. */
        private const val NOME = 4

        private fun String?.pieno() = this?.trim()?.ifEmpty { null }
    }
}
