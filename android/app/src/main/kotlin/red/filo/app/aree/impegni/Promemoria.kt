package red.filo.app.aree.impegni

import kotlinx.coroutines.flow.first
import org.json.JSONObject
import red.filo.app.comune.archivio.RigaImpegno
import red.filo.app.comune.archivio.RigaScelta.Companion.RIFIUTI
import red.filo.app.comune.contratti.Anteprima
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.EsitoAzione.Fatta
import red.filo.app.comune.contratti.EsitoAzione.NonRiuscita
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.Parametro.Tipo
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.normalizza
import red.filo.app.comune.pulito

// I promemoria chiesti a parole, e i gesti sulle righe del filo.

/** Sta solo nella parola «Consenti» del filo: chi la tocca ha già letto a cosa serve. */
internal const val CONSENTI = "_consenti"
private const val COME = "AAAA-MM-GGTHH:MM, nell'ora del telefono"

private fun JSONObject.testo(nome: String) = if (isNull(nome)) null else optString(nome).pulito().ifEmpty { null }

private sealed interface Ora {
    data object NonDetta : Ora
    data class Di(val quando: Long) : Ora
    data class No(val esito: EsitoAzione) : Ora
}

private fun JSONObject.ora(nome: String, adesso: Long): Ora {
    val quando = leggiMomento(testo(nome) ?: return Ora.NonDetta) ?: return Ora.No(NonRiuscita("Non ho capito quando: scrivi il giorno e l'ora"))
    return if (quando > adesso) Ora.Di(quando) else Ora.No(NonRiuscita("Il momento è già passato: ${quandoDetto(quando, adesso)}"))
}

private val Ora.quando get() = (this as? Ora.Di)?.quando

internal class MettiPromemoria(private val mosse: Mosse) : Azione {
    private val agenda get() = mosse.agenda
    override val nome = "metti_promemoria"
    override val descrizione = "Mette un promemoria di Filo: una notifica col nome della cosa, anche fra giorni. Serve l'ora: se non si ricava, chiedila. Per svegliarsi c'è metti_sveglia, per contare pochi minuti metti_timer. " +
        "Più avvisi per la stessa cosa sono più promemoria."
    override val parametri = listOf(
        Parametro("cosa", "Cosa ricordare, in poche parole, senza l'ora: «Prendere Leo», «Dentista»"),
        Parametro("impegno", "Quando è la cosa, $COME. Se manca «avviso», Filo avvisa mezz'ora prima, o un'ora se c'è un luogo", obbligatorio = false),
        Parametro("avviso", "Quando avvisare, $COME, solo se l'utente lo dice: «ricordami alle 16 di…» è alle 16:00", obbligatorio = false),
        Parametro("luogo", "L'indirizzo o il posto, se l'utente lo dice", obbligatorio = false),
    )
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    private fun quando(a: JSONObject) = a.testo("impegno")?.let(::leggiMomento) to a.testo("avviso")?.let(::leggiMomento)

    override fun momento(argomenti: JSONObject): Long? = quando(argomenti).let { (impegno, avviso) -> avviso ?: impegno }

    override fun cosaSuccede(argomenti: JSONObject): String {
        val (impegno, avviso) = quando(argomenti)
        val r = riga(argomenti, impegno, avviso) ?: return super.cosaSuccede(argomenti)
        return "Ricordarti ${ricordo(r.copy(cosa = argomenti.testo("cosa")!!), agenda.adesso()).removePrefix("Ti ricordo ")}"
    }

    override suspend fun anteprima(argomenti: JSONObject) = quando(argomenti).let { (i, a) -> riga(argomenti, i, a) }?.let { Anteprima(cosaSuccede(argomenti), "Ricordamelo", argomenti) }

    private fun riga(a: JSONObject, impegno: Long?, avviso: Long?): RigaImpegno? {
        val quando = impegno ?: avviso ?: return null
        val luogo = a.testo("luogo")
        return RigaImpegno("", (a.testo("cosa") ?: return null).replaceFirstChar(Char::uppercase), quando, luogo, suona = avviso ?: quandoAvvisare(quando, luogo != null, agenda.adesso()))
    }

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val adesso = agenda.adesso()
        val ore = listOf(argomenti.ora("impegno", adesso), argomenti.ora("avviso", adesso))
        ore.firstNotNullOfOrNull { it as? Ora.No }?.let { return it.esito }
        val r = riga(argomenti, ore[0].quando, ore[1].quando) ?: return NonRiuscita("Cosa ti ricordo, e quando?")
        if (!mosse.possoAvvisare(argomenti)) return mancaIlPermesso(nome, argomenti)
        val (messo, proposta) = agenda.metti(r.cosa, r.quando, r.suona!!, r.luogo)
        return Fatta(ricordo(messo, adesso, agenda.suono.esatte()), ricevuta = proposta?.inTesto() ?: messo.chiave, seguiti = seguitiDelPromemoria(messo), soloQui = !agenda.esce(messo), diAltri = messo.diAltri)
    }

    // La ricevuta è la chiave del promemoria, o la proposta che c'era prima, per intero.
    private fun proposta(ricevuta: String) = if (ricevuta.startsWith("{")) leggiRiga(ricevuta) else null

    override suspend fun annulla(ricevuta: String): Boolean {
        proposta(ricevuta)?.let { agenda.ripristina(it) } ?: agenda.togli(ricevuta)
        return true
    }

    override suspend fun siAnnullaAncora(ricevuta: String) = agenda.leggi(proposta(ricevuta)?.chiave ?: ricevuta)?.siRicorda == true
}

private suspend fun Mosse.possoAvvisare(a: JSONObject) = if (a.optBoolean(CONSENTI)) avvisi() else puoAvvisare()

private fun mancaIlPermesso(azione: String, a: JSONObject) =
    NonRiuscita("Per avvisarti mi servono le notifiche", listOf(Seguito("Consenti", azione, JSONObject(a.toString()).put(CONSENTI, true).toString())), aspetta = true)

/** Un promemoria o una proposta che ci sono già, cambiati a parole o dalla loro riga nel filo. */
internal class CambiaPromemoria(private val mosse: Mosse) : Azione {
    private val agenda get() = mosse.agenda
    override val nome = NOME
    override val descrizione = "Sposta o toglie un promemoria di Filo che c'è già, o ne cambia l'avviso. Se non sai quali ci sono, prima chiama elenca_promemoria."
    override val parametri = listOf(
        Parametro("quale", "Com'è scritto in elenca_promemoria («Ritiro alle 16:30»), o le parole con cui l'utente lo nomina"),
        Parametro("impegno", "La nuova ora della cosa, $COME", obbligatorio = false),
        Parametro("avviso", "Quando avvisare, $COME, se deve cambiare", obbligatorio = false),
        Parametro("togli", "Vero per toglierlo", Tipo.SI_NO, obbligatorio = false),
    )
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    override fun momento(argomenti: JSONObject): Long? = if (argomenti.optBoolean("togli")) null else listOf("avviso", "impegno").firstNotNullOfOrNull { argomenti.testo(it) }?.let(::leggiMomento)

    override fun cosaSuccede(argomenti: JSONObject): String {
        val chi = "il promemoria «${argomenti.testo("quale")}»"
        fun ora(nome: String, come: String) = argomenti.testo(nome)?.let(::leggiMomento)?.let { "$come ${quandoDetto(it, agenda.adesso())}" }
        return if (argomenti.optBoolean("togli")) "Togliere $chi" else "Cambiare $chi: " + listOfNotNull(ora("impegno", "è"), ora("avviso", "ti avviso")).joinToString(", ")
    }

    /** Chi deve dire di sì legge quale ha trovato Filo, non come l'ha chiamato il modello. */
    override suspend fun anteprima(argomenti: JSONObject) = trova(argomenti).singleOrNull()?.let {
        val intera = JSONObject(argomenti.toString()).put("quale", it.scritto(agenda.adesso()))
        Anteprima(cosaSuccede(intera), if (argomenti.optBoolean("togli")) "Togli" else "Cambia", argomenti)
    }

    private suspend fun trova(argomenti: JSONObject): List<RigaImpegno> {
        val vivi = agenda.tutti.first().filter { it.siRicorda || it.proposto || it.inSospeso(agenda.adesso()) }
        argomenti.testo(CHIAVE)?.let { chiave -> return vivi.filter { it.chiave == chiave } }
        val quale = argomenti.testo("quale").orEmpty()
        vivi.filter { it.scritto(agenda.adesso()) == quale }.ifEmpty { null }?.let { return it }
        val parole = normalizza(quale).split(" ").filter { it.length > 2 }
        fun quante(r: RigaImpegno) = normalizza("${r.cosa} ${r.luogo.orEmpty()}").split(" ").let { sue -> parole.count { p -> sue.any { it.startsWith(p) } } }
        val piu = vivi.maxOfOrNull(::quante)?.takeIf { it > 0 } ?: return emptyList()
        // Fra una proposta e un promemoria con lo stesso nome si parla del promemoria.
        return vivi.filter { quante(it) == piu }.let { t -> t.filter { it.siRicorda }.ifEmpty { t } }
    }

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        argomenti.testo(FAI)?.let { return gesto(argomenti.getString(CHIAVE), Fai.valueOf(it), argomenti.testo(QUANTO), argomenti.optLong(VISTA)) }
        val adesso = agenda.adesso()
        val trovati = trova(argomenti)
        if (trovati.size > 1) {
            return NonRiuscita("Quale?", trovati.map { Seguito(it.scritto(adesso), nome, JSONObject(argomenti.toString()).put(CHIAVE, it.chiave).toString()) }, daScegliere = true)
        }
        val prima = trovati.singleOrNull() ?: return NonRiuscita("Non trovo questo promemoria")
        if (argomenti.optBoolean("togli")) {
            mosse.togli(prima.chiave, inChat = true) ?: return NonRiuscita("Non c'è più")
            return Fatta("Tolto il promemoria: ${prima.scritto(adesso)}", ricevuta = prima.inTesto(), soloQui = !agenda.esce(prima), diAltri = prima.diAltri)
        }
        val ore = listOf(argomenti.ora("impegno", adesso), argomenti.ora("avviso", adesso))
        ore.firstNotNullOfOrNull { it as? Ora.No }?.let { return it.esito }
        val (impegno, avviso) = ore.map { it.quando }
        if (impegno == null && avviso == null) return NonRiuscita("A che ora lo sposto?")
        if (!mosse.possoAvvisare(argomenti)) return mancaIlPermesso(nome, argomenti)
        val dopo = agenda.cambia(prima.chiave, inChat = true) { r ->
            val spostato = if (impegno == null) r else with(mosse) { r.alle(impegno) }.copy(dedotta = false, parole = null, altre = "", zona = null)
            spostato.copy(suona = avviso ?: spostato.suona ?: quandoAvvisare(spostato.quando, spostato.luogo != null, adesso), suonato = null, via = false)
        } ?: return NonRiuscita("Non c'è più")
        return Fatta(ricordo(dopo, adesso, agenda.suono.esatte()), ricevuta = prima.inTesto(), seguiti = seguitiDelPromemoria(dopo), soloQui = !agenda.esce(dopo), diAltri = dopo.diAltri)
    }

    /** La riga la riscrive l'agenda: qui si dice solo ciò che non si è potuto. */
    private suspend fun gesto(chiave: String, fai: Fai, quanto: String?, vista: Long): EsitoAzione {
        val r = agenda.leggi(chiave) ?: return NonRiuscita("Questo impegno non c'è più")
        when (fai) {
            Fai.RICORDA -> if (r.quando > agenda.adesso()) mosse.ricorda(chiave, vista) else return PASSATA
            Fai.SPOSTA -> mosse.sposta(chiave, vista)
            Fai.TOGLI -> mosse.togli(chiave)
            Fai.ALLE -> if (!mosse.altrimenti(chiave, quanto!!)) return PASSATA
            Fai.OROLOGIO -> mosse.orologio(chiave)
            Fai.ANTICIPI -> mosse.anticipi(chiave)
            Fai.MINUTI -> mosse.minutiPrima(chiave, quanto!!.toInt())
            Fai.SERA -> mosse.laSeraPrima(chiave)
            Fai.FRA_POCO -> mosse.fraPoco(chiave)
            Fai.VIA -> mosse.via(chiave, volte = RIFIUTI)
            Fai.APRI -> if (!mosse.apri(chiave)) return NonRiuscita("Quel messaggio non c'è più")
            Fai.PORTAMI -> r.luogo?.let { mosse.portami(it) }
        }
        return Fatta("")
    }

    override suspend fun annulla(ricevuta: String): Boolean {
        agenda.ripristina(leggiRiga(ricevuta))
        return true
    }

    /** Un avviso la cui ora è già passata non si rimette; una proposta sì, finché l'impegno non è passato. */
    override suspend fun siAnnullaAncora(ricevuta: String): Boolean {
        val prima = leggiRiga(ricevuta)
        val adesso = agenda.adesso()
        if (prima.suona != null) return prima.suona > adesso || prima.inSospeso(adesso)
        return prima.quando > adesso && agenda.leggi(prima.chiave)?.let { it.suonato == null } == true
    }

    companion object {
        const val NOME = "cambia_promemoria"
        private val PASSATA = NonRiuscita("Quell'ora è già passata")
    }
}

internal class ElencaPromemoria(private val agenda: Agenda) : Azione {
    override val nome = "elenca_promemoria"
    override val descrizione = "Dice i promemoria messi con Filo e gli impegni che Filo ha trovato nei messaggi. Solo quando l'utente li chiede o ne vuole cambiare uno. Il calendario è leggi_calendario, le sveglie apri_orologio."
    override val costo = Costo.IN_CHAT
    override val senzaRete = true
    override val portaDentro = true

    override fun cosaSuccede(argomenti: JSONObject) = "Dire i tuoi promemoria"

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val adesso = agenda.adesso()
        val vivi = agenda.tutti.first().filter { it.siRicorda || it.inSospeso(adesso) || it.proposto && it.quando > adesso }
        if (vivi.isEmpty()) return Fatta("Non ci sono promemoria")
        val (messi, proposti) = vivi.partition { it.suona != null }
        fun riga(r: RigaImpegno) = r.scritto(adesso) + r.luogo?.let { ", $it" }.orEmpty() + when {
            r.saltato -> ", un messaggio dice che non si fa più"
            r.nuovo != null -> ", un messaggio lo sposta ${quandoDetto(r.nuovo, adesso)}"
            else -> ""
        } + r.avviso?.let { ", avviso ${quandoDetto(it, adesso)}" + if (r.suonato != null) " già dato" else "" }.orEmpty()
        return Fatta(listOfNotNull(
            messi.takeIf { it.isNotEmpty() }?.joinToString("\n", "I tuoi promemoria:\n", transform = ::riga),
            proposti.takeIf { it.isNotEmpty() }?.joinToString("\n", "Trovati nei messaggi, senza promemoria:\n", transform = ::riga),
        ).joinToString("\n\n"), soloQui = vivi.any { !agenda.esce(it) })
    }
}

// --- L'impegno com'era, dentro «Annulla»: resta scritto nel filo, e i nomi non si cambiano più. ---

internal fun RigaImpegno.inTesto(): String = JSONObject().put("chiave", chiave).put("cosa", cosa).put("quando", quando).put("luogo", luogo).put("parole", parole).put("dedotta", dedotta)
    .put("altre", altre).put("zona", zona).put("fonti", fonti).put("chat", chat).put("prima", prima).put("suona", suona).put("suonato", suonato).put("nuovo", nuovo).put("saltato", saltato).put("via", via).toString()

internal fun leggiRiga(testo: String): RigaImpegno = JSONObject(testo).run {
    fun parola(nome: String) = if (isNull(nome)) null else getString(nome)
    fun ora(nome: String) = if (isNull(nome)) null else getLong(nome)
    RigaImpegno(
        getString("chiave"), getString("cosa"), getLong("quando"), parola("luogo"), parola("parole"), optBoolean("dedotta"), optString("altre"), parola("zona"),
        parola("fonti") ?: "[]", parola("chat"), ora("prima"), ora("suona"), ora("suonato"), ora("nuovo"), optBoolean("saltato"), optBoolean("via"),
    )
}
