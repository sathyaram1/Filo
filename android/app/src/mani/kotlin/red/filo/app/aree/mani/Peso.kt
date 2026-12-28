package red.filo.app.aree.mani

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
        val rinuncia = regole.rinuncia(l.nome)
        val suo = regole.verbo(l.nome, etichetta = true)
        val assenso = regole.assenso(l.nome)
        // Il testo di una finestra vieta solo il tasto che la conferma: se no chi l'ha scritto deciderebbe cosa si può toccare.
        if (regole.vietato(l.nome) || dove.dialogoVietato && (regole.rimanda(l.nome) || suo == Verbo.CANCELLA)) return Pesato(Peso.MAI, perche = "«${l.elemento.nome ?: "Questo pulsante"}» lo tocchi tu: Filo non chiude account, non toglie accessi e non svuota cestini")
        val nome = l.elemento.nome
        val muto = nome == null || nome.none(Char::isLetter) || l.elemento.coperto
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
        val frase = if (muto) "$gesto un pulsante che non ha un nome" else "$gesto «$nome»"
        val dialogo = dove.dialogo?.mapNotNull { it.elemento.nome }?.joinToString(" ")
        val perche = "Inviare, pagare, comprare, cancellare, pubblicare e chiamare vogliono sempre il tuo sì. Vale lo stesso per un pulsante che non si capisce."
        fun note(vararg n: String?) = n.filterNotNull().joinToString(". ").ifEmpty { null }
        val senzaNome = "Non so cosa fa: guardalo tu nella schermata".takeIf { muto }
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
}
