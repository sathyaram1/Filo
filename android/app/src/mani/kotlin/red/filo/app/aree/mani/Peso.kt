package red.filo.app.aree.mani

import red.filo.app.comune.contratti.PresoDa
import red.filo.app.comune.contratti.SulGesto

sealed interface Gesto {
    data object Tocca : Gesto
    data object ToccaALungo : Gesto
    data class Scrivi(val testo: String) : Gesto
    data class Scorri(val avanti: Boolean) : Gesto
    data object Indietro : Gesto
}

internal enum class Peso { PARTE, CHIEDE, CONFERMA, MAI }

/**
 * Ciò che si chiede alla persona, coi testi com'è lecito mostrarli. [frase]: cosa sta per succedere; [testo]: quello esatto
 * che parte o si scrive; [aChi]: destinatario, importo, o la riga di cui si parla; [nota]: ciò che Filo non sa. Il sì vale
 * solo se rileggendo ne esce una uguale.
 */
data class Richiesta(val forte: Boolean, val frase: String, val tasto: String, val testo: String? = null, val aChi: String? = null, val sparisce: String? = null, val nota: String? = null, val perche: String) {
    /** Ciò che deve restare uguale perché il sì valga. In una domanda leggera un orologio che va avanti non la cambia. */
    internal fun daApprovare() = if (forte) this else copy(aChi = Impronta.senzaOre(aChi))
}

/** Il peso di un gesto e la domanda che ne nasce. [perche]: quando è [Peso.MAI]. */
internal class Pesato(val peso: Peso, val richiesta: Richiesta? = null, val perche: String? = null, val verbo: Verbo? = null)

/** Il peso lo decide il codice guardando l'elemento: chi chiede il gesto non lo sceglie e non può dire «già confermato». */
internal class Bilancia(private val regole: Regole, private val velo: Velo) {
    private fun pulisci(testo: String) = velo.su(testo)

    fun pesa(gesto: Gesto, l: Letto?, dove: Lettura): Pesato = when (gesto) {
        is Gesto.Scorri -> Pesato(Peso.PARTE)
        Gesto.Indietro -> indietro(dove)
        is Gesto.Scrivi -> scrivi(gesto.testo, l!!)
        Gesto.Tocca, Gesto.ToccaALungo -> tocca(l!!, dove, gesto == Gesto.ToccaALungo)
    }

    /**
     * In un compito chiesto a parole i passi innocui non chiedono: il sì serve dove qualcosa parte, cambia o si perde. [p]: il
     * peso di sempre. [scritti]: i testi che ha messo Filo.
     */
    fun guidato(p: Pesato, gesto: Gesto, l: Letto?, dove: Lettura, sul: SulGesto, scritti: Set<String>): Pesato {
        if (p.peso == Peso.MAI || p.peso == Peso.PARTE) return p
        val chiesta = p.richiesta!!
        val chiede = when (gesto) {
            Gesto.Indietro -> chiesta.takeUnless { dove.letti.none { it.segreto != null } && dove.letti.all { it.ruolo != Ruolo.CAMPO || it.valore == null || it.valore in scritti } }
            is Gesto.Scrivi -> chiesta.takeIf { p.peso == Peso.CONFERMA || sul.presi.isNotEmpty() || it.sparisce != null && l!!.valore !in scritti }
            else -> if (p.peso == Peso.CONFERMA) chiesta else if (gesto == Gesto.Tocca && !sul.pesa && !regole.impegna(l!!.nome) && siSposta(l, dove)) null else impegno(l!!, dove, chiesta)
        } ?: return Pesato(Peso.PARTE)
        val torna = when {
            gesto !is Gesto.Tocca && gesto !is Gesto.ToccaALungo -> null
            sul.siAnnulla == false -> "Dopo non si può annullare"
            sul.siAnnulla == true && (p.verbo == null || p.verbo == Verbo.PUBBLICA) -> "Dopo si può annullare"
            else -> "Non so se dopo si può annullare"
        }
        val note = listOfNotNull(chiesta.nota) + sul.presi.map(::daDove) + listOfNotNull(torna)
        return Pesato(Peso.CONFERMA, chiede.copy(forte = true, nota = note.joinToString("\n").ifEmpty { null }), verbo = p.verbo)
    }

    private fun daDove(p: PresoDa) = "«${pulisci(p.valore)}» viene da ${p.da}" + p.frase?.let { ": «${pulisci(it)}»" }.orEmpty()

    /** Parte senza un sì solo ciò che di sicuro guarda, sceglie o si sposta: un tasto che non si riconosce chiede. */
    private fun siSposta(l: Letto, dove: Lettura) = when {
        l.ruolo == Ruolo.CAMPO -> true
        // In una chat una voce può essere una risposta pronta o un voto, che toccati partono.
        dove.siScrive && (l.riga || l.ruolo == Ruolo.SPUNTA || regole.risponde(l.nome)) -> false
        regole.rinuncia(l.nome) -> true
        // Una spunta cambia un'impostazione subito, una scelta fra tante solo se nessun tasto la applica dopo.
        l.ruolo == Ruolo.SPUNTA -> l.grezzo.classe.orEmpty().endsWith("RadioButton") && (dove.siApplicaDopo || regole.eUnPosto(l.nome))
        else -> l.riga || dove.tastierino && l.nome.orEmpty().all(Char::isDigit) || regole.siSposta(l.nome) || regole.avanti(l.nome) && !dove.staPer
    }

    private fun impegno(l: Letto, dove: Lettura, chiesta: Richiesta): Richiesta {
        val campi = dove.letti.filter { it.ruolo == Ruolo.CAMPO && it.valore != null }.joinToString("\n") { "${it.elemento.nome ?: "Un campo"}: ${it.elemento.valore}" }
        return chiesta.copy(
            tasto = l.elemento.nome?.takeIf { it.length <= CORTO } ?: "Va bene", testo = campi.ifEmpty { null }, aChi = chiesta.aChi ?: dove.schermo.titolo,
            perche = "Un tasto che cambia qualcosa, o che non so cosa fa, vuole il tuo sì anche dentro un compito che hai chiesto.",
        )
    }

    /** Una domanda sola per tutto ciò che si scrive. */
    fun scritte(campi: List<Pair<Letto, String>>, pesi: List<Pesato>): Richiesta {
        val note = pesi.flatMap { it.richiesta?.nota.orEmpty().lines() }.filter { it.isNotEmpty() }.distinct()
        return Richiesta(true, if (campi.size == 1) "Scrivo in un campo" else "Scrivo in ${campi.size} campi", "Scrivi", testo = campi.joinToString("\n") { (l, t) -> "${l.elemento.nome ?: "Un campo"}: $t" }, nota = note.joinToString("\n").ifEmpty { null }, perche = "Chiedo quando scrivo una cosa letta altrove, o al posto di ciò che c'era.")
    }

    /** Tornare indietro da un campo pieno butta via ciò che c'è scritto. */
    private fun indietro(dove: Lettura): Pesato {
        val perso = dove.letti.filter { it.ruolo == Ruolo.CAMPO && it.valore != null }.mapNotNull { it.elemento.valore }
        if (perso.isEmpty() && dove.letti.none { it.segreto != null }) return Pesato(Peso.PARTE)
        val richiesta = Richiesta(true, "Torno indietro", "Torna indietro", testo = perso.joinToString("\n").ifEmpty { null }, nota = "Quello che c'è scritto qui può andare perso", perche = "Uscire da qui può cancellare ciò che c'è scritto nei campi.")
        return Pesato(Peso.CONFERMA, richiesta, verbo = Verbo.CANCELLA)
    }

    private fun scrivi(testo: String, l: Letto): Pesato {
        val segreto = l.segreto
        if (segreto != null) return Pesato(Peso.MAI, perche = segreto.scriviTu)
        if (velo.copre(testo)) return Pesato(Peso.MAI, perche = "Nel testo c'è una carta, un IBAN o un codice: lo scrivi tu")
        val campo = l.elemento.nome?.let { "nel campo «$it»" } ?: "in un campo senza nome"
        val sparisce = l.elemento.valore?.takeIf { it != testo }
        // In un campo di una riga l'a capo vale come il tasto Invio, che in una chat manda.
        val invia = '\n' in testo && Segno.RIGA_SOLA in l.grezzo.segni
        val richiesta = Richiesta(invia, "Scrivo $campo", "Va bene", testo = testo, sparisce = sparisce, nota = if (invia) "Andare a capo qui può inviare subito" else null, perche = "Scrivere cambia ciò che c'è nell'app.")
        return Pesato(if (invia) Peso.CONFERMA else Peso.CHIEDE, richiesta, verbo = if (invia) Verbo.MANDA else null)
    }

    private fun tocca(l: Letto, dove: Lettura, aLungo: Boolean): Pesato {
        val segreto = l.segreto
        if (segreto != null) return Pesato(Peso.MAI, perche = segreto.scriviTu)
        dove.battuto?.takeIf { dove.cifra(l) != null }?.let { return Pesato(Peso.MAI, perche = it.scriviTu) }
        val rinuncia = regole.rinuncia(l.nome)
        val suo = regole.verbo(l.nome, etichetta = true)
        val assenso = regole.assenso(l.nome)
        // Il testo di una finestra vieta solo il tasto che la conferma: se no chi l'ha scritto deciderebbe cosa si può toccare.
        if (regole.vietato(l.nome) || dove.dialogoVietato && (regole.rimanda(l.nome) || suo == Verbo.CANCELLA)) return Pesato(Peso.MAI, perche = "«${l.elemento.nome ?: "Questo pulsante"}» lo tocchi tu: Filo non chiude account, non toglie accessi e non svuota cestini")
        val nome = l.elemento.nome
        val numero = nome != null && (regole.eUnOra(nome) || (dove.tastierino || dove.calendario) && nome.all(Char::isDigit))
        val muto = nome == null || nome.none(Char::isLetter) && !numero || l.elemento.coperto
        val verbo = when {
            regole.telefona(dove.app) -> Verbo.CHIAMA
            rinuncia -> null
            l.ruolo == Ruolo.CAMPO -> null
            else -> suo ?: regole.verboDellId(l.grezzo.id?.substringAfter(":id/").takeIf { l.ruolo == Ruolo.PULSANTE }) ?: dove.verboDelDialogo ?: Verbo.PAGA.takeIf { dove.paga(l) }
        }
        val gesto = if (aLungo) "Tengo premuto" else "Tocco"
        if (verbo == null && !muto && !assenso) return Pesato(Peso.CHIEDE, Richiesta(false, "$gesto «$nome»", "Va bene", aChi = intorno(l), perche = "Un tocco può cambiare qualcosa nell'app."))
        return Pesato(Peso.CONFERMA, forte(l, dove, verbo, gesto, muto, assenso), verbo = verbo)
    }

    private fun forte(l: Letto, dove: Lettura, verbo: Verbo?, gesto: String, muto: Boolean, assenso: Boolean): Richiesta {
        val testo = dove.letti.filter { it.ruolo == Ruolo.CAMPO && it.valore != null && !regole.eDestinatario(it.nome) }.mapNotNull { it.elemento.valore }.joinToString("\n").ifEmpty { null }
        val chi = destinatario(dove)
        val importo = importo(dove)
        val nome = l.elemento.nome
        val senza = nome == null || l.elemento.coperto
        val frase = if (senza) "$gesto un pulsante che non ha un nome" else "$gesto «$nome»"
        val dialogo = dove.dialogo?.mapNotNull { it.elemento.nome }?.joinToString(" ")
        val perche = "Inviare, pagare, comprare, cancellare, pubblicare e chiamare vogliono sempre il tuo sì. Vale lo stesso per un pulsante che non si capisce."
        fun note(vararg n: String?) = n.filterNotNull().joinToString(". ").ifEmpty { null }
        val senzaNome = if (!muto) null else if (senza) "Non so cosa fa: guardalo tu nella schermata" else "«$nome» da solo non dice cosa fa: guardalo tu nella schermata"
        return when (verbo) {
            Verbo.MANDA, Verbo.PUBBLICA -> Richiesta(
                true, frase, verbo.tasto + if (chi != null && verbo == Verbo.MANDA) " a $chi" else "", testo ?: dialogo, chi?.takeIf { verbo == Verbo.MANDA }?.let { "a $it" }, null,
                note(senzaNome, "Non riesco a leggere a chi va".takeIf { chi == null && verbo == Verbo.MANDA }, "Non vedo un testo: può partire altro".takeIf { testo == null && dialogo == null }), perche,
            )
            Verbo.PAGA -> Richiesta(true, frase, verbo.tasto + (importo?.let { " $it" } ?: ""), dialogo ?: dove.schermo.titolo, importo, null, note(senzaNome, "Non riesco a leggere quanto si paga".takeIf { importo == null }), perche)
            Verbo.CHIAMA -> Richiesta(true, frase, verbo.tasto, null, intorno(l) ?: dove.schermo.titolo, null, note(senzaNome, "Non riesco a leggere chi si chiama".takeIf { intorno(l) == null && dove.schermo.titolo == null }), perche)
            Verbo.CANCELLA -> Richiesta(true, frase, verbo.tasto, dialogo, intorno(l) ?: dove.schermo.titolo, null, note(senzaNome, "Non riesco a leggere cosa sparisce".takeIf { dialogo == null && intorno(l) == null && dove.schermo.titolo == null }), perche)
            null -> Richiesta(true, frase, "Tocca lo stesso", testo ?: dialogo, (intorno(l) ?: dove.schermo.titolo).takeIf { it != dialogo }, null, senzaNome ?: "«$nome» da solo non dice cosa fa".takeIf { assenso }, perche)
        }
    }

    /** Ciò che sta nella stessa riga: «Elimina» da solo non dice cosa. */
    private fun intorno(l: Letto): String? = l.intorno?.takeIf { it != l.nome }?.let(::pulisci)

    /** Letto dalla schermata, mai dalla frase di chi ha chiesto il gesto. Il titolo vale solo in una chat, dove è chi legge. */
    private fun destinatario(dove: Lettura): String? {
        val campi = dove.letti.filter { it.ruolo == Ruolo.CAMPO }
        val aChi = campi.filter { regole.eDestinatario(it.nome) }
        if (aChi.isNotEmpty()) return aChi.mapNotNull { it.elemento.valore }.joinToString(", ").ifEmpty { null }
        return dove.schermo.titolo?.takeIf { campi.size == 1 && dove.eMessaggio(campi[0]) }
    }

    /** Quello accanto a «Totale», o l'unico della schermata. Fra due non si indovina. */
    private fun importo(dove: Lettura): String? {
        val frasi = dove.letti.mapNotNull { it.elemento.nome }
        fun importi(quali: List<String>) = quali.flatMap { Lettura.IMPORTO.findAll(it).map { m -> m.value.trim() } }.distinct()
        val i = frasi.indexOfFirst(regole::eTotale)
        val accanto = if (i < 0) emptyList() else importi(frasi.subList(i, minOf(frasi.size, i + 2)))
        return accanto.singleOrNull() ?: importi(frasi).singleOrNull()
    }

    private companion object {
        /** Più lungo, sul tasto della conferma non ci sta. */
        const val CORTO = 24
    }
}
