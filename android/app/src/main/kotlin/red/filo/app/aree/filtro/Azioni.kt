package red.filo.app.aree.filtro

import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.flow.first
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaFonte.Genere
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.parola
import red.filo.app.comune.erroriAllInizio
import red.filo.app.comune.erroriAmmessi
import red.filo.app.comune.normalizza
import red.filo.app.comune.pulito

private fun JSONObject.testo(nome: String): String? = if (isNull(nome)) null else optString(nome).pulito().ifEmpty { null }

class FiltroNotifiche(private val servizi: Servizi) : Azione {
    override val nome = NOME
    override val descrizione = "Accende o spegne il filtro delle notifiche: toglie il rumore, e il telefono suona solo per ciò che conta. Accenderlo apre la pagina che dice cosa viene mandato fuori e quanto costa: il sì lo dà l'utente lì."
    override val parametri = listOf(Parametro("acceso", "true per accenderlo, false per spegnerlo", Parametro.Tipo.SI_NO))
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    override fun cosaSuccede(argomenti: JSONObject) = if (argomenti.optBoolean("acceso")) "Apro la pagina per togliere il rumore dalle notifiche" else "Spengo il filtro: il telefono torna a suonare per tutto"

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione = when {
        !argomenti.optBoolean("acceso") -> {
            if (!servizi.impostazioni.leggi(Filtro.ACCESO)) EsitoAzione.Fatta("Il filtro delle notifiche è già spento: il telefono suona come sempre")
            else { Filtro.spegni(servizi); EsitoAzione.Fatta("Filtro delle notifiche spento: il telefono suona come sempre", ricevuta = "spento") }
        }
        servizi.impostazioni.leggi(Filtro.ACCESO) -> EsitoAzione.Fatta("Il filtro delle notifiche è già acceso")
        // Lo dà solo il tocco su «Accendi», in una riga nata dopo la frase di consenso: il modello questo codice non lo vede mai.
        argomenti.testo(SUBITO) == Filtro.codiceDelSi(servizi.contesto) ->if (Filtro.accendi(servizi)) EsitoAzione.Fatta(ACCESO_DETTO, ricevuta = "acceso") else mostra()
        else -> mostra()
    }

    private fun mostra(): EsitoAzione {
        servizi.navigazione.apri(Filtro.CONSENSO)
        val riapri = Seguito("Guarda", NOME, JSONObject().put("acceso", true).toString(), resta = true)
        return EsitoAzione.Fatta("Prima di accendere il filtro, guarda cosa mando fuori", tocco = riapri, seguiti = listOf(riapri))
    }

    override suspend fun annulla(ricevuta: String): Boolean = if (ricevuta == "acceso") { Filtro.spegni(servizi); true } else Filtro.accendi(servizi)

    companion object {
        const val NOME = "filtro_notifiche"
        const val SUBITO = "subito"
        const val ACCESO_DETTO = "Filtro delle notifiche acceso: ogni fonte suona ancora la prima volta, poi tolgo il rumore"
    }
}

/** Una fonte trovata per nome. [altre]: ce n'erano altre che andavano bene uguale, e questa è l'ultima che ha scritto. */
class Trovata(val fonte: Fonte, val altre: Boolean)

/** Prima il nome esatto, poi quello che lo contiene, poi uno scritto male; a parità chi ha scritto per ultimo, e la più stretta. */
fun trova(righe: List<RigaNotifica>, chi: String, app: String?, genere: Genere?): Trovata? {
    val parole = normalizza(chi).split(" ").filter { it.isNotEmpty() }.ifEmpty { return null }
    fun distanza(nome: String): Int? {
        val sue = normalizza(nome).split(" ")
        if (sue == parole) return 0
        if (sue.containsAll(parole)) return 1
        val errori = parole.map { p -> sue.minOf { s -> erroriAllInizio(p, s, erroriAmmessi(p.length)).let { if (it < 0) 99 else it } } }
        return if (errori.any { it == 99 }) null else 2 + errori.sum()
    }
    class Candidata(val fonte: Fonte, val lontana: Int, val quando: Long)
    val tutte = righe.filter { it.riservata == null && !it.coperta && (app == null || normalizza(app) in normalizza(it.app ?: it.pacchetto)) }
        .flatMap { r -> fontiDi(r).filter { genere == null || it.genere == genere }.mapNotNull { f -> distanza(f.nome)?.let { Candidata(f, it, r.quando) } } }
    val scelta = tutte.minWithOrNull(compareBy<Candidata> { it.lontana }.thenByDescending { it.quando }.thenBy { it.fonte.genere }) ?: return null
    return Trovata(scelta.fonte, tutte.any { it.lontana == scelta.lontana && (it.fonte.pacchetto != scelta.fonte.pacchetto || normalizza(it.fonte.nome) != normalizza(scelta.fonte.nome)) })
}

/** «Calcetto fallo suonare solo se parlano di me». Vale dalla notifica dopo, e il giudizio non la batte. */
class FiltroFonte(private val servizi: Servizi, private val fonti: Fonti) : Azione {
    override val nome = NOME
    override val descrizione = "Decide come suonano le notifiche di una persona, un gruppo, un tipo di notifica o un'app. Vale solo per quella fonte. " +
        "Per zittire tutto tranne qualcuno non usarla: c'è «Non disturbare» del telefono."
    override val parametri = listOf(
        Parametro("fonte", "Il nome di chi scrive, della chat, del tipo di notifica o dell'app, come lo dice l'utente"),
        Parametro("come", "suona_sempre; zitta: non suona mai; solo_se: suona solo se vale la condizione; normale: torna a suonare e a decidere Filo; non_mandare_fuori: il testo resta sul telefono, e quindi suona sempre", scelte = Come.entries.map { it.parola }),
        Parametro("condizione", "Con solo_se: ciò che segue «suona solo se», dando del tu all'utente. «parlano di te», «non è una promozione»", obbligatorio = false),
        Parametro("app", "L'app da cui arriva, se l'ha detta", obbligatorio = false),
        Parametro("tipo", "Se è chiaro", obbligatorio = false, scelte = Genere.entries.map { it.name.lowercase() }),
        Parametro("fino_a", "Se ha una scadenza: AAAA-MM-GG, compreso quel giorno, o AAAA-MM-GGTHH:MM", obbligatorio = false),
    )
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    /** Una condizione detta non si perde, comunque sia stato scelto il resto. */
    private fun come(argomenti: JSONObject) = if (argomenti.testo("condizione") != null) Come.SOLO_SE else Come.entries.find { it.parola == argomenti.testo("come") }

    override fun cosaSuccede(argomenti: JSONObject): String {
        val come = come(argomenti)
        val cosa = when (come) {
            Come.SUONA_SEMPRE -> "suona sempre"
            Come.ZITTA -> "non suona più"
            Come.SOLO_SE -> "suona solo se ${argomenti.testo("condizione") ?: "…"}"
            Come.NORMALE -> "torna a suonare"
            Come.NON_FUORI -> "suona sempre, e il suo testo non esce dal telefono"
            null -> "cambia suono"
        }
        return listOfNotNull(argomenti.testo("fonte"), argomenti.testo("app")?.let { "su $it" }, cosa, argomenti.testo("fino_a")?.let { "fino a $it" }).joinToString(" ")
    }

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val come = come(argomenti) ?: return EsitoAzione.NonRiuscita("Non ho capito se deve suonare: scrivilo in un altro modo")
        val condizione = argomenti.testo("condizione")
        if (come == Come.SOLO_SE && condizione == null) return EsitoAzione.NonRiuscita("Quando deve suonare? Scrivi la condizione, come «solo se parlano di me»")
        val scade = argomenti.testo("fino_a")?.let { finoA(it) ?: return EsitoAzione.NonRiuscita("Non ho capito fino a quando: scrivi il giorno") }
        if (scade != null && scade <= System.currentTimeMillis()) return EsitoAzione.NonRiuscita("Quel momento è già passato: scrivi un altro giorno")
        // Dal filo la fonte arriva per numero, dalla barra per nome.
        val scelta = argomenti.optLong("id").takeIf { it > 0 }?.let { fonti.leggi(it) ?: return EsitoAzione.NonRiuscita("Quella fonte non c'è più") }
            ?.let { Trovata(Fonte(it.genere, it.pacchetto, it.app, it.nome), altre = false) }
        val chi = argomenti.testo("fonte")
        if (scelta == null && chi == null) return EsitoAzione.NonRiuscita("Di chi? Scrivi il nome della persona, del gruppo o dell'app")
        val trovata = scelta ?: trova(
            servizi.archivio.notifiche().ultime(ULTIME).first(), chi!!, argomenti.testo("app"), argomenti.testo("tipo")?.let { t -> Genere.entries.find { it.name.lowercase() == t } },
        )
        // Chi deve suonare sempre si può dire anche prima che scriva; zittire un nome sbagliato no.
        if (trovata == null && come != Come.SUONA_SEMPRE && come != Come.NON_FUORI) return EsitoAzione.NonRiuscita(nonTrovo(chi!!))
        val fonte = trovata?.fonte ?: Fonte(Genere.PERSONA, "", null, chi!!)
        if (scelta == null) freno(fonte, come, scade)?.let { frenata ->
            val si = Seguito("Fallo", NOME, JSONObject().put("id", frenata.id).put("come", come.parola).put("condizione", condizione).put("fino_a", argomenti.testo("fino_a")).toString())
            return EsitoAzione.NonRiuscita("${cosaSuccede(argomenti)}. Avevi detto di non mandare fuori il suo testo: così può uscire di nuovo", listOf(si), aspetta = true)
        }
        if (trovata == null) return fonti.cambia(fonte, come, scade = scade, coda = ". Non mi ha ancora scritto nessuno con quel nome: vale appena arriva")
        val quale = if (!trovata.altre) "" else ". Di quel nome ce n'è più d'uno: ho preso ${trovata.fonte.nome} su ${trovata.fonte.app ?: trovata.fonte.pacchetto}, che ha scritto per ultimo"
        val parlaDiLui = come == Come.SOLO_SE && servizi.impostazioni.leggi(Filtro.NOME).isBlank() && Regex("\\b(te|ti|tuo|tua|tuoi|tue)\\b").containsMatchIn(condizione!!.lowercase())
        return fonti.cambia(trovata.fonte, come, condizione, scade, quale + if (parlaDiLui) ". Scrivimi come ti chiami, così ti riconosco nei messaggi" else "")
    }

    /**
     * «Non mandarla fuori» è un freno messo dall'utente: da una frase, che un testo di altri può aver suggerito, lo toglie o lo
     * accorcia solo il suo tocco. → la fonte frenata, se succede.
     */
    private suspend fun freno(fonte: Fonte, come: Come, scade: Long?) = fonti.tutte().find { f ->
        val fine = f.scade
        f.chiave == fonte.chiave && f.regola == Come.NON_FUORI.regola && (fine == null || fine > System.currentTimeMillis()) &&
            (come != Come.NON_FUORI || scade != null && (fine == null || scade < fine))
    }

    private fun finoA(testo: String): Long? {
        val giorno = runCatching { LocalDate.parse(testo) }.getOrNull()?.plusDays(1)?.atStartOfDay()
        return (giorno ?: runCatching { LocalDateTime.parse(testo.replace(' ', 'T')) }.getOrNull())?.atZone(ZoneId.systemDefault())?.toInstant()?.toEpochMilli()
    }

    override suspend fun annulla(ricevuta: String) = fonti.annulla(ricevuta)

    companion object {
        const val NOME = "filtro_fonte"
        const val ULTIME = 3_000
    }
}

private fun nonTrovo(chi: String) = "Fra le notifiche arrivate non trovo «$chi»: scrivi il nome come lo mostra la sua app"

/**
 * «Perché non ha suonato Karim?», «cosa hai zittito?». Il testo dei messaggi non lo riporta. Chi risponde all'utente lo legge solo se
 * quelle notifiche potevano già uscire: altrimenti la risposta sta nel filo, e resta sul telefono.
 */
class FiltroPerche(private val servizi: Servizi, private val fonti: Fonti) : Azione {
    override val nome = NOME
    override val descrizione = "Dice perché le ultime notifiche di qualcuno hanno suonato o no. Senza fonte dice a chi Filo ha tolto il suono."
    override val parametri = listOf(Parametro("fonte", "Il nome di chi scrive, della chat o dell'app. Vuoto per sapere tutto ciò che è zittito", obbligatorio = false))
    override val costo = Costo.IN_CHAT
    override val senzaRete = true

    /** Un perché riassume un messaggio scritto da altri. */
    override val portaDentro = true

    override fun cosaSuccede(argomenti: JSONObject) = argomenti.testo("fonte")?.let { "Dico perché $it ha suonato o no" } ?: "Dico a chi ho tolto il suono"

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        argomenti.testo("apri")?.let { dove ->
            servizi.navigazione.apri(dove, argomenti.testo("argomento"))
            return EsitoAzione.Fatta("Aperto", soloQui = true)
        }
        val righe = servizi.archivio.notifiche().ultime(FiltroFonte.ULTIME).first()
        val chi = argomenti.testo("fonte")
        if (chi != null) {
            // A filtro spento nemmeno se quel nome ha scritto o no.
            val trovata = trova(righe, chi, null, null) ?: return if (possonoUscire(emptyList())) EsitoAzione.NonRiuscita(nonTrovo(chi)) else EsitoAzione.Fatta(nonTrovo(chi), soloQui = true)
            val sue = righe.filter { !it.coperta && trovata.fonte.chiave in fontiDi(it).map(Fonte::chiave) }.take(MOSTRATE)
            return EsitoAzione.Fatta(sue.joinToString("\n") { r ->
                val come = r.esito?.parola ?: when (r.suonata) { true -> "suonata"; false -> "senza suono, come vuole il telefono"; null -> "non so se ha suonato" }
                "${trovata.fonte.nome}, ${QUANDO.format(java.time.Instant.ofEpochMilli(r.quando).atZone(ZoneId.systemDefault()))}: $come" + r.perche?.let { ", perché $it" }.orEmpty()
            }, soloQui = !possonoUscire(sue))
        }
        val adesso = System.currentTimeMillis()
        val zittite = fonti.tutte().filter { it.muta(adesso) }
        // Di ognuna decide l'ultima arrivata; di una che non ha più notifiche non si sa, e resta qui.
        val ultime = zittite.mapNotNull { z -> righe.find { r -> fontiDi(r).any { it.chiave == z.chiave } } }
        val soloQui = ultime.size < zittite.size || !possonoUscire(ultime)
        if (zittite.isEmpty()) return EsitoAzione.Fatta("Non ho tolto il suono a nessuno", soloQui = soloQui)
        val vedi = Seguito("Vedi", NOME, JSONObject().put("apri", Fonti.ZITTITE).toString(), resta = true)
        val oggi = righe.filter { it.giorno == LocalDate.now().toString() }
        val conto = listOf(RigaNotifica.Esito.DA_PARTE, RigaNotifica.Esito.SENZA_SUONO).joinToString(" e ") { e -> "${oggi.count { it.esito == e }} ${e.parola}" }
        return EsitoAzione.Fatta("Ho tolto il suono a ${zittite.joinToString { it.detta }}. Oggi $conto", tocco = vedi, seguiti = listOf(vedi), soloQui = soloQui)
    }

    /** Se di queste si può parlare fuori dal telefono: il filtro è acceso, e l'utente non le ha escluse. */
    private suspend fun possonoUscire(righe: List<RigaNotifica>): Boolean {
        if (!servizi.impostazioni.leggi(Filtro.ACCESO)) return false
        val regole = Regole(fonti.tutte())
        val adesso = System.currentTimeMillis()
        return righe.none { regole.restaQui(it, adesso) } && servizi.aree.registroNotifiche?.comeSono(righe.map { it.id })?.size == righe.size
    }

    companion object {
        const val NOME = "filtro_perche"
        private const val MOSTRATE = 5
        private val QUANDO = DateTimeFormatter.ofPattern("d/M H:mm")
    }
}

/** Senza il nome, «solo se parlano di me» il modello lo può solo indovinare. */
class FiltroNome(private val servizi: Servizi) : Azione {
    override val nome = "filtro_nome"
    override val descrizione = "L'utente dice come si chiama, o come lo chiamano nei gruppi: serve a capire quando un messaggio parla di lui. Vuoto per dimenticarlo."
    override val parametri = listOf(Parametro("nome", "Il nome, e i soprannomi separati da virgole"))
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    override fun cosaSuccede(argomenti: JSONObject) = argomenti.testo("nome")?.let { "Ti riconosco come $it nei messaggi" } ?: "Dimentico il tuo nome"

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val prima = servizi.impostazioni.leggi(Filtro.NOME)
        val detto = argomenti.testo("nome").orEmpty()
        if (detto.length > LUNGO) return EsitoAzione.NonRiuscita("Sono ${detto.length} caratteri e ne tengo al massimo $LUNGO: scrivi solo il nome e come ti chiamano")
        servizi.impostazioni.scrivi(Filtro.NOME, detto)
        return EsitoAzione.Fatta(if (detto.isEmpty()) "Ho dimenticato il tuo nome" else "Ti riconosco come $detto nei messaggi. Il nome lo mando insieme alle notifiche da giudicare", ricevuta = prima)
    }

    override suspend fun annulla(ricevuta: String): Boolean = true.also { servizi.impostazioni.scrivi(Filtro.NOME, ricevuta) }

    private companion object {
        /** Parte con ogni notifica da giudicare, e si paga ogni volta. */
        const val LUNGO = 100
    }
}
