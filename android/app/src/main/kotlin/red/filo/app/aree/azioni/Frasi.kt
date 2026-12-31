package red.filo.app.aree.azioni

import java.time.DayOfWeek
import java.time.LocalTime
import org.json.JSONObject
import red.filo.app.comune.giornoDellaSettimana
import red.filo.app.comune.storpiata

// Le frasi comuni, capite senza rete e senza modello. È l'eccezione di filo_design.txt § CHI DECIDE: qui conta che funzionino
// senza campo e subito. Perciò la frase deve corrispondere tutta: se avanza anche una parola decide il modello.

/** [sicura] falsa: si capisce cosa vuole, ma è scritta in un modo che il modello legge meglio. */
internal data class Letta(val azione: String, val argomenti: Map<String, Any>, val sicura: Boolean) {
    fun json() = JSONObject(argomenti)
}

internal class Frasi(private val installate: AppInstallate) {
    suspend fun leggi(frase: String): Letta? {
        if (frase.length > 200) return null
        val pulita = SEGNI_INUTILI.replace(senzaAccenti(frase), " ").trim().replace(SPAZI, " ")
        val scritta = CORTESIE.replace(pulita, "").trim()
        val detta = scritta.replace(CIFRE_ATTACCATE, " ").split(" ").joinToString(" ", transform = ::corretta)
        val domanda = '?' in frase
        (diretta(detta) ?: app(scritta))?.let { return it.copy(sicura = it.sicura && !domanda) }
        val girata = RICHIESTA.replace(detta, "").split(" ").joinToString(" ") { INFINITI[it] ?: it }
        return (diretta(girata) ?: promemoria(girata) ?: LUCE.matchEntire(girata)?.let { torcia(it.groupValues[1] != "spegni") } ?: quasiApp(girata))?.copy(sicura = false)
    }

    private fun diretta(detta: String) = timer(detta) ?: sveglia(detta) ?: torcia(detta) ?: volume(detta)

    // --- timer

    private fun timer(detta: String): Letta? {
        TIMER_IN_FONDO.matchEntire(detta)?.let { return timer(durata(it.groupValues[1]) ?: return null, nome(it.groupValues[2]) ?: return null) }
        val (sigla, resto) = TIMER.matchEntire(detta)?.destructured ?: return null
        val sicura = sigla == "timer"
        resto.toIntOrNull()?.let { return timer(it * 60, SENZA_NOME, sicura) }
        val parole = resto.split(" ")
        for (n in parole.size downTo 1) {
            durata(parole.take(n).joinToString(" "))?.let { return timer(it, nome(parole.drop(n).joinToString(" ")) ?: return null, sicura) }
            durata(parole.takeLast(n).joinToString(" "))?.let { return timer(it, nome(parole.dropLast(n).joinToString(" ")) ?: return null, sicura) }
        }
        return null
    }

    private fun timer(secondi: Int, nome: Nome, sicura: Boolean = true): Letta? = if (secondi <= 0) null else Letta(
        "metti_timer",
        mapOf("ore" to secondi / 3600, "minuti" to secondi / 60 % 60, "secondi" to secondi % 60).filterValues { it > 0 } + conNome(nome.testo),
        sicura && nome.chiaro,
    )

    /** Ciò che segue «alle 7 e» o «un'ora e», in sessantesimi. */
    private fun pezzo(testo: String) = when (testo) { "" -> 0; "mezza", "mezzo" -> 30; "un quarto" -> 15; "3 quarti" -> 45; else -> testo.toInt() }

    /** In secondi. Nullo se non è tutta una durata. */
    private fun durata(detta: String): Int? {
        val d = detta.removePrefix("di ").removePrefix("da ").removePrefix("per ")
        when (d) {
            "mezz ora", "mezzora", "mezza ora" -> return 30 * 60
            "un quarto d ora" -> return 15 * 60
            "3 quarti d ora" -> return 45 * 60
        }
        val (ore, minutiDopo, minuti, secondiDopo, secondi) = DURATA.matchEntire(d)?.destructured ?: return null
        fun quanti(testo: String) = if (testo == "un") 1 else testo.toInt()
        return when {
            ore.isNotEmpty() -> quanti(ore) * 3600 + pezzo(minutiDopo) * 60
            minuti.isNotEmpty() -> quanti(minuti) * 60 + pezzo(secondiDopo)
            else -> quanti(secondi)
        }
    }

    /** [chiaro]: è di certo un nome. Se no la parola in più può cambiare la frase («aggiungi», «annullalo»), e decide il modello. */
    private class Nome(val testo: String, val chiaro: Boolean)

    /** Il nome scritto dopo: vuoto se non c'è, nullo se quelle parole dicono altro, e allora la frase non è capita. */
    private fun nome(detto: String): Nome? {
        val parole = detto.split(" ").filter { it.isNotEmpty() }
        val nome = parole.dropWhile { it in LEGAMI }
        if (parole.isNotEmpty() && nome.isEmpty() || nome.size > 3 || nome.any { it in NON_NOMI || it.any(Char::isDigit) }) return null
        val introdotto = parole.size == 3 && parole[0] == "per" && parole[1] in ARTICOLI
        return Nome(nome.joinToString(" "), chiaro = nome.isEmpty() || nome.size == 1 && (introdotto || nome[0] in NOMI_NOTI))
    }

    private fun conNome(nome: String) = if (nome.isEmpty()) emptyMap() else mapOf("nome" to nome)

    // --- sveglia

    private fun sveglia(detta: String): Letta? {
        // «Domani svegliami alle 7»: il giorno può stare davanti.
        val (prima, dopo) = SVEGLIA.matchEntire(detta)?.destructured ?: return null
        return momento("$prima $dopo".trim())
    }

    private fun momento(detto: String, sicura: Boolean = true): Letta? {
        var resto = detto
        var ora: LocalTime? = null
        var parte = ""
        var giorno: String? = null
        var ripeti: String? = null
        var nome = SENZA_NOME
        fun mangia(cosa: Regex): MatchResult? = cosa.matchAt(resto, 0)?.also { resto = resto.substring(it.range.last + 1).trim() }
        while (resto.isNotEmpty()) {
            val g = if (giorno == null && ripeti == null) mangia(GIORNO) else null
            if (g != null) {
                val (detta, fascia, unaParola) = g.destructured
                giorno = when (unaParola) { "" -> detta; "domattina" -> "domani"; else -> "oggi" }
                parte = when (unaParola) { "" -> fascia; "stasera" -> "sera"; else -> "mattina" }.ifEmpty { parte }
                continue
            }
            val r = if (giorno == null && ripeti == null) mangia(RIPETI) else null
            if (r != null) {
                ripeti = ripetizione(r.value) ?: return null
                if ("mattin" in r.value) parte = "mattina" else if ("ser" in r.value.substringAfterLast(' ')) parte = "sera"
                continue
            }
            val o = if (ora == null) mangia(ORA) else null
            if (o != null) {
                ora = ora(o) ?: return null
                parte = o.groupValues[5].ifEmpty { parte }
                continue
            }
            nome = nome(PER.matchEntire(resto)?.value ?: return null) ?: return null
            resto = ""
        }
        val alle = (ora ?: return null).nella(parte) ?: return null
        val argomenti = mapOf("ora" to "%02d:%02d".format(alle.hour, alle.minute)) + listOfNotNull(giorno?.let { "giorno" to it }, ripeti?.let { "ripeti" to it }) + conNome(nome.testo)
        return Letta("metti_sveglia", argomenti, sicura && nome.chiaro)
    }

    private fun ora(trovata: MatchResult): LocalTime? {
        val (intera, ore, dopo, meno) = trovata.destructured
        val base = when (intera) { "mezzogiorno" -> 12; "mezzanotte" -> 0; "una" -> 1; else -> ore.toInt() }
        if (base > 23) return null
        if (pezzo(dopo) > 59 || pezzo(meno) > 59) return null
        return LocalTime.of(base, pezzo(dopo)).minusMinutes(pezzo(meno).toLong())
    }

    /** «Alle 8 di sera» sono le 20. Nullo se le due cose non stanno insieme. */
    private fun LocalTime.nella(parte: String): LocalTime? = when (parte) {
        "", "mattina", "mattino" -> takeIf { parte.isEmpty() || hour < 13 }
        "pomeriggio" -> if (hour in 1..7) plusHours(12) else takeIf { hour in 12..19 }
        "sera" -> if (hour in 5..11) plusHours(12) else takeIf { hour >= 17 }
        else -> takeIf { hour < 6 } // Notte.
    }

    private fun ripetizione(detta: String): String? {
        Regex("""dal (\w+) al (\w+)""").matchEntire(detta)?.let {
            val (da, a) = it.groupValues.drop(1).map { g -> giornoDellaSettimana(g) ?: return null }
            return generateSequence(da) { g -> if (g == a) null else g.plus(1) }.joinToString(",") { g -> g.nome }
        }
        val giorni = DayOfWeek.entries.filter { chiave(it.nome) in detta.split(" ") }
        return when {
            giorni.isNotEmpty() -> giorni.joinToString(",") { it.nome }
            "ferial" in detta || "lavorativ" in detta -> "feriali"
            "weekend" in detta || "fine settimana" in detta -> "weekend"
            else -> "tutti i giorni"
        }
    }

    // --- torcia e volume

    private fun torcia(accesa: Boolean) = Letta("torcia", mapOf("accesa" to accesa), true)
    private fun torcia(detta: String) = if (TORCIA_SI.matches(detta)) torcia(true) else if (TORCIA_NO.matches(detta)) torcia(false) else null

    private fun volume(detta: String): Letta? {
        val (verbo, delCosa, solo, su, detto, percento) = VOLUME.matchEntire(detta)?.destructured ?: return null
        val cosa = when (solo.ifEmpty { delCosa }) { "suoneria" -> "suoneria"; "sveglia" -> "sveglia"; "notifiche" -> "notifiche"; else -> "contenuti" }
        if (solo.isNotEmpty() && verbo.isEmpty()) return null
        val livello = when (detto) {
            "" -> null
            "massimo" -> 100
            "minimo" -> 1
            "meta" -> 50
            "zero" -> 0
            // «Volume a 5» può essere il 5% o la quinta tacca.
            else -> detto.toInt().takeIf { it <= 100 && (it >= 10 || it == 0 || percento.isNotEmpty()) } ?: return null
        }
        val verso = if (su == "su" || verbo in ALZA) "alza" else if (su == "giu" || verbo in ABBASSA) "abbassa" else null
        if (livello == null && verso == null) return null
        return Letta("volume", mapOf("cosa" to cosa) + if (livello != null) mapOf("livello" to livello) else mapOf("verso" to verso!!), true)
    }

    // --- app

    private suspend fun app(scritta: String): Letta? {
        val detto = APRI.matchEntire(scritta)?.groupValues?.get(1) ?: return null
        // Prima il nome com'è scritto: un'app può chiamarsi «Il Meteo».
        val nome = listOf(detto, ARTICOLO.replace(detto, "")).distinct().find { installate.chiamate(it).isNotEmpty() || installate.storpiate(it).isNotEmpty() }
        return nome?.let { Letta("apri_app", mapOf("nome" to it), true) }
    }

    private suspend fun quasiApp(girata: String): Letta? {
        val nome = ARTICOLO.replace(APRI.matchEntire(girata)?.groupValues?.get(1) ?: return null, "")
        return if (installate.cerca(nome).isEmpty()) null else Letta("apri_app", mapOf("nome" to nome), false)
    }

    // --- quasi chiare: si propongono, e solo senza rete

    /** «Avvisami fra venti minuti», «ricordami alle 8 di chiamare Anna». */
    private fun promemoria(detta: String): Letta? {
        val resto = AVVISAMI.matchEntire(detta)?.groupValues?.get(1) ?: return null
        val quando = resto.split(DI_COSA, limit = 2).first()
        val nome = resto.removePrefix(quando).removePrefix(" di ")
        val fra = FRA.matchEntire(quando)?.groupValues?.get(1)
        return if (fra != null) timer(durata(fra) ?: return null, Nome(nome, false)) else momento(quando)?.let { it.copy(argomenti = it.argomenti + conNome(nome)) }
    }

    /** Il numero in cifre, o il comando con l'errore di battitura tolto. */
    private fun corretta(parola: String): String = NUMERI[parola] ?: when {
        parola in COMANDI || parola in ALTRE_PAROLE -> parola
        else -> COMANDI.singleOrNull { storpiata(parola, it) && !parola.startsWith(it) && !it.startsWith(parola) } ?: parola
    }

    private companion object {
        // Un «+» o un «-» restano, e fermano la frase: «pasta +2» non è un timer da due minuti.
        val SEGNI_INUTILI = Regex("""[^\p{L}\p{N}:.,%+-]+|[.,:](?!\d)|(?<!\d)[.,:]""")

        /** «10min», «1h30». */
        val CIFRE_ATTACCATE = Regex("""(?<=\d)(?=\p{L})|(?<=\dh)(?=\d)""")
        val SPAZI = Regex("""\s+""")
        val CORTESIE = Regex("""^(?:(?:ehi|ok|ciao|senti) )?filo |^per (?:favore|piacere) | (?:per (?:favore|piacere)|grazie|subito|adesso)$""")

        val COMANDI = setOf("timer", "sveglia", "svegliami", "torcia", "volume", "minuti", "minuto", "secondi", "accendi", "spegni", "abbassa", "imposta", "domani", "massimo", "minimo", "suoneria")

        /** Parole vere a una lettera da un comando. */
        val ALTRE_PAROLE = setOf("svegliati", "svegliai", "accenti", "abbasso", "torna")

        val NUMERI: Map<String, String> = buildMap {
            val primi = "zero uno due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici sedici diciassette diciotto diciannove".split(" ")
            primi.forEachIndexed { n, nome -> if (n > 1) put(nome, "$n") }
            "venti trenta quaranta cinquanta sessanta settanta ottanta novanta".split(" ").forEachIndexed { i, decina ->
                put(decina, "${(i + 2) * 10}")
                for (n in 1..9) put((if (n == 1 || n == 8) decina.dropLast(1) else decina) + primi[n], "${(i + 2) * 10 + n}")
            }
            put("cento", "100")
        }

        val TIMER = Regex("""(?:(?:imposta|metti|mettimi|fai|fammi|avvia|crea|attiva|fai partire|fammi partire|lancia) (?:il |un )?)?(timer|tmr) (?:di |da |per )?(.+)""")
        val TIMER_IN_FONDO = Regex("""(?:(?:imposta|metti|mettimi) )?(.+?) di timer(?: (.+))?""")
        val DURATA = Regex(
            """(\d{1,2}|un) (?:or[ae]|h)(?:(?: e)? (mezza|mezzo|un quarto|3 quarti|\d{1,2})(?: (?:minut[oi]|min))?)?""" +
                """|(\d{1,4}|un) (?:minut[oi]|min|m)(?:(?: e)? (mezzo|mezza|\d{1,2})(?: (?:second[oi]|sec|s))?)?""" +
                """|(\d{1,5}|un) (?:second[oi]|sec)""",
        )
        val ARTICOLI = setOf("la", "il", "lo", "le", "i", "gli", "l")
        val LEGAMI = ARTICOLI + setOf("per", "di", "del", "della", "dei", "delle", "dell", "chiamato", "chiamata", "da")
        val SENZA_NOME = Nome("", true)

        /** Ciò per cui si mette un timer o una sveglia: da sole bastano. Una che manca non perde niente, la legge il modello. */
        val NOMI_NOTI = (
            "pasta spaghetti riso uova uovo forno pizza pane torta biscotti arrosto pollo patate verdure sugo te tisana caffe cena pranzo lavatrice asciugatrice " +
                "lavastoviglie bucato doccia yoga meditazione studio compiti pisolino treno aereo lavoro scuola palestra medico farmaco medicina pastiglia"
            ).split(" ").toSet()

        /** Con una di queste la frase dice altro: una condizione, un racconto, una seconda richiesta. */
        val NON_NOMI = (
            "no sempre giorni settimana settimane mese mesi anno momento " +
                "non se quando mentre finche e poi ma o oppure anche che chi come dove ho hai ha abbiamo sono era fa rotto finito scaduto scade manca passato dopo prima fra tra " +
                "alle dalle ogni oggi domani ieri presto tardi circa quasi piu meno mezzo mezza chiama chiamami avvisa avvisami ricorda ricordami manda scrivi metti apri accendi " +
                "spegni alza abbassa togli ferma cancella annulla timer sveglia minuti minuto ore ora secondi"
            ).split(" ").toSet()

        const val G = "lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica"
        val GIORNO = Regex("""(?:per |di (?=domani))?(?:(oggi|domani|dopodomani|$G)(?: (mattina|mattino|pomeriggio|sera))?|(domattina|stamattina|stasera))\b""")
        val RIPETI = Regex(
            """(?:(?:tutti i|ogni) (?:giorni feriali|giorni lavorativi|giorni|giorno|(?:$G)(?:(?:,| e)? (?:$G))*)|(?:tutte le|ogni) (?:mattina|mattine|sera|sere)""" +
                """|(?:nei )?giorni (?:feriali|lavorativi)|dal (?:$G) al (?:$G)|(?:nel|ogni) (?:weekend|fine settimana))\b""",
        )
        val ORA = Regex(
            """(?:per |alle ore |ore |alle |all |le |l |a )*(?:(mezzogiorno|mezzanotte|una)|(\d{1,2}))(?:(?:[:.]| e )(\d{1,2}|mezza|mezzo|un quarto|3 quarti))?(?: meno (\d{1,2}|un quarto))?""" +
                """(?: (?:di|del|della) (mattina|mattino|pomeriggio|sera|notte))?(?![\w:.,%+-])""",
        )
        val PER = Regex("""(?:per|chiamata) (.+)""")
        val SVEGLIA = Regex("""(?:((?:oggi|domani|dopodomani|$G)(?: mattina| mattino| pomeriggio| sera)?|domattina|stasera) )?(?:svegliami|(?:(?:imposta|metti|mettimi|fammi|punta|crea|attiva) (?:una |la )?)?sveglia) (.+)""")

        val TORCIA_SI = Regex("""(?:(?:accendi|accendimi|attiva|metti) (?:la )?)?torcia(?: accesa| on)?|fai luce|fammi luce""")
        val TORCIA_NO = Regex("""(?:spegni|disattiva|togli|chiudi) (?:la )?torcia|torcia (?:spenta|off)""")
        val LUCE = Regex("""(?:(accendi|spegni) )?(?:la luce|luce|il flash|flash)(?: del telefono)?""")

        val ALZA = setOf("alza", "aumenta")
        val ABBASSA = setOf("abbassa", "diminuisci", "riduci")
        val VOLUME = Regex(
            """(?:(alza|aumenta|abbassa|diminuisci|riduci|metti|imposta|porta) (?:il |la |le )?)?""" +
                """(?:volume(?: (?:della |del |dei |delle |di )?(suoneria|sveglia|notifiche|musica|video|contenuti|media))?|(suoneria|musica|notifiche))""" +
                """(?: (su|giu))?(?: (?:al |a |allo )?(?:livello )?(massimo|minimo|meta|zero|\d{1,3})( per 100|%| %)?)?""",
        )

        val APRI = Regex("""(?:apri|aprimi|avvia|lancia) (.+)""")
        val ARTICOLO = Regex("""^(?:l )?(?:app |applicazione )?(?:di |del |della )?(?:il |la |lo |i |gli |le |l )?""")

        val AVVISAMI = Regex("""(?:avvisami|avvertimi|ricordami|chiamami|svegliami|suona|suonami) (.+)""")
        val FRA = Regex("""(?:fra|tra) (.+)""")

        /** «Alle 8 di sera di chiamare»: il primo «di» è l'ora. */
        val DI_COSA = Regex(""" di (?!mattin|pomeriggio|sera|notte)""")
        val RICHIESTA = Regex("""^(?:mi )?(?:puoi|potresti|riesci a|vorrei|voglio|devi|dovresti|serve|servirebbe|ho bisogno di) """)
        val INFINITI = mapOf(
            "mettere" to "metti", "mettermi" to "metti", "impostare" to "imposta", "impostarmi" to "imposta", "svegliarmi" to "svegliami", "svegliare" to "svegliami",
            "accendere" to "accendi", "accendermi" to "accendi", "spegnere" to "spegni", "alzare" to "alza", "abbassare" to "abbassa", "aprire" to "apri", "aprirmi" to "apri",
            "avvisarmi" to "avvisami", "ricordarmi" to "ricordami",
        )
    }
}
