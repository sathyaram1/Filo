package red.filo.app.aree.usaleapp

import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.contratti.AppInstallata
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.PULITA
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.lavoro.domandaDi
import red.filo.app.comune.nominaApp

/**
 * «Cerca il treno delle 8 su Trenitalia». Parte senza chiedere, perché chiede dopo: prima di un'app che l'utente non ha
 * nominato, e prima di tutto ciò che manda, compra, salva o porta un dato da un'app a un'altra.
 */
internal class UsaApp(private val compiti: () -> Compiti) : Azione {
    override val nome = NOME
    override val descrizione = "Usa un'altra app del telefono al posto dell'utente: legge, tocca, compila, manda. È l'ultima strada: prima guarda se basta un'azione pronta (timer, messaggi, mappe, eventi), " +
        "poi se la cosa si fa su un sito. Usala quando serve proprio quell'app, o quando le altre strade non ci arrivano. Va avanti da sola e chiede all'utente i sì che servono: qui di' solo che hai cominciato, in poche parole. " +
        "Per rispondere a una sua domanda, correggerla o farla riprendere usa «continua»; per «rifallo» usa «rifai»."
    override val parametri = listOf(
        Parametro(FARE, "Cosa", scelte = listOf(COMINCIA, CONTINUA, FERMA, RIFAI)),
        Parametro("app", "Il nome dell'app, come sta sul telefono. Con «rifai» solo se l'utente la dice", obbligatorio = false),
        Parametro(
            "compito", "Con «comincia», cosa farai, alla prima persona e coi dati che l'utente ha detto; se c'entrano soldi o messaggi, anche cosa non farai: «cerco i treni per Bologna di domani verso le 8, e non compro niente». " +
                "Con «continua», la sua risposta detta per intero. Con «rifai», solo cosa cambia questa volta", obbligatorio = false,
        ),
    )
    override val costo = Costo.IN_CHAT

    override fun cosaSuccede(argomenti: JSONObject): String =
        if (argomenti.optString(FARE) == FERMA) "Smettere di usare l'app" else "Usare ${argomenti.optString("app").ifEmpty { "l'app" }}: ${argomenti.optString("compito")}"

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val c = compiti()
        if (argomenti.has(APRI)) return apri(c, argomenti.getString(APRI))
        if (argomenti.has(MANDATO)) return EsitoAzione.Fatta("Aperto").also { c.servizi.navigazione.apri(SCHERMATA_MANDATO, "${argomenti.getLong(MANDATO)}") }
        if (argomenti.has(ACCENDI)) return accendi(c, daJson(argomenti) ?: return NON_SO)
        if (argomenti.has(CAMBIA)) return cambia(c, argomenti)
        if (argomenti.has(RIPRENDI)) return parte(c, daJson(argomenti) ?: return NON_SO)
        val domanda = c.servizi.filo.domandaDi(argomenti)
        val parole = domanda?.testo.orEmpty()
        val compito = argomenti.optString("compito").trim().takeUnless { it == "null" }.orEmpty()
        val puliti = domanda != null && argomenti.optBoolean(PULITA)
        val app = argomenti.optString("app").trim().takeUnless { it == "null" }.orEmpty()
        when (argomenti.optString(FARE)) {
            FERMA -> return if (c.ferma()) EsitoAzione.Fatta("Fermato") else EsitoAzione.NonRiuscita(c.niente)
            CONTINUA -> return c.rispondi(parole, compito, puliti)?.let { EsitoAzione.NonRiuscita(it) } ?: EsitoAzione.Fatta("Vado avanti")
            RIFAI -> {
                val tutti = c.ricordati.tutti()
                val r = tutti.lastOrNull { app.isEmpty() || nominaApp(app, it.nome) } ?: return EsitoAzione.NonRiuscita(if (tutti.isEmpty()) "Non ho ancora fatto niente da rifare" else "In $app non ho fatto niente da rifare")
                return parte(c, c.daRifare(r, parole, compito, puliti))
            }
        }
        if (app.isEmpty() || compito.isEmpty()) return EsitoAzione.NonRiuscita("Manca quale app, o cosa farci")
        // Questa frase la legge solo il modello della chat, che dall'elenco può scegliere o proporre.
        val trovata = c.trova(app)
        // L'ha detta lui, o la chat l'ha capita senza avere davanti testi di altri. Se no lo si chiede sulla striscia.
        fun richiesto(quale: AppInstallata) = CompitoApp.Richiesto(parole, compito, puliti, quale.pacchetto, puliti || nominaApp(parole, quale.nome))
        val scelte = trovata.uguali.map { seguito(Compiti.distinta(it), inJson(richiesto(it))) }
        val quale = trovata.app ?: return if (scelte.isEmpty()) EsitoAzione.NonRiuscita(trovata.no) else fraUguali(trovata.uguali[0].nome, scelte)
        val esito = parte(c, richiesto(quale))
        if (esito !is EsitoAzione.Fatta || scelte.isEmpty()) return esito
        return esito.copy(seguiti = listOf(Seguito("Cambia", NOME, JSONObject().put(CAMBIA, quale.nome).put(SCELTE, JSONArray(scelte.map { JSONArray(listOf(it.testo, it.argomenti)) })).toString())))
    }

    private fun fraUguali(nome: String, scelte: List<Seguito>) = EsitoAzione.NonRiuscita("Quale $nome?", scelte.map { it.copy(resta = false) }, daScegliere = true)

    /** Era l'altra con lo stesso nome: quella cominciata si ferma prima di chiedere. */
    private fun cambia(c: Compiti, argomenti: JSONObject): EsitoAzione {
        c.ferma()
        val scelte = argomenti.getJSONArray(SCELTE)
        return fraUguali(argomenti.getString(CAMBIA), List(scelte.length()) { i -> scelte.getJSONArray(i).let { Seguito(it.getString(0), NOME, it.getString(1)) } })
    }

    private suspend fun parte(c: Compiti, r: CompitoApp.Richiesto): EsitoAzione {
        val nome = c.guide.nome(r.app)
        c.guide.perNo(r.app)?.let { return EsitoAzione.NonRiuscita(it, listOf(apri(r.app))) }
        if (!c.guide.accese.value) return EsitoAzione.NonRiuscita("Per farlo dovrei usare $nome al posto tuo, ed è spento", listOf(accendi(r, "Accendi"), apri(r.app, "Apri $nome")), daScegliere = true)
        c.comincia(r).second?.let { return EsitoAzione.NonRiuscita(it) }
        return EsitoAzione.Fatta(c.cosaFara(r))
    }

    private suspend fun accendi(c: Compiti, r: CompitoApp.Richiesto): EsitoAzione {
        if (c.guide.accese.value) return parte(c, r)
        c.aspettaCheAccenda(r)
        withContext(c.attrezzi.dove) { c.guide.apriLaPagina() }
        return EsitoAzione.Fatta("Aperta la pagina")
    }

    private suspend fun apri(c: Compiti, pacchetto: String): EsitoAzione = withContext(c.attrezzi.dove) {
        val app = c.servizi.app.tutte.value?.find { it.pacchetto == pacchetto && it.profilo == null } ?: return@withContext EsitoAzione.NonRiuscita("${c.guide.nome(pacchetto)} non c'è più")
        c.servizi.app.apri(app)
        EsitoAzione.Fatta("Aperta ${app.nome}")
    }

    companion object {
        const val NOME = "usa_le_app"
        private const val FARE = "fare"
        private const val COMINCIA = "comincia"
        private const val CONTINUA = "continua"
        private const val FERMA = "ferma"
        private const val RIFAI = "rifai"
        private val NON_SO = EsitoAzione.NonRiuscita("Non ci sono riuscito: chiedilo di nuovo")

        // Non dichiarati fra i parametri: il modello non li può dare, li usano solo le righe scritte da qui.
        private const val APRI = "_apri"
        private const val ACCENDI = "_accendi"
        private const val MANDATO = "_mandato"
        private const val RIPRENDI = "_riprendi"
        private const val CAMBIA = "_cambia"
        private const val SCELTE = "_scelte"

        private fun seguito(testo: String, argomenti: JSONObject) = Seguito(testo, NOME, argomenti.toString(), resta = true)
        fun apri(pacchetto: String, testo: String = "Apri") = seguito(testo, JSONObject().put(APRI, pacchetto))
        fun rifai(r: CompitoApp.Richiesto) = seguito("Rifai", inJson(r))
        fun continua(r: CompitoApp.Richiesto) = seguito("Continua", inJson(r))
        fun mandato(evento: Long) = seguito("Cosa ho mandato", JSONObject().put(MANDATO, evento))
        fun accendi(r: CompitoApp.Richiesto, testo: String) = seguito(testo, inJson(r).put(ACCENDI, true))

        fun annulla(app: String, fatto: List<String>) = seguito("Annulla", inJson(CompitoApp.Richiesto("Annulla", "Disfo ciò che ho appena fatto", puliti = false, app, nominata = true, strada = fatto, annulla = true)))

        fun inJson(r: CompitoApp.Richiesto): JSONObject = JSONObject().put(RIPRENDI, true).put("app", r.app).put("parole", r.chiesto).put("compito", r.daFare)
            .put("puliti", r.puliti).put("nominata", r.nominata).put("annulla", r.annulla).put("strada", JSONArray(r.strada)).also { cambi(r.cambi, it) }

        fun cambi(c: CompitoApp.Cambi, o: JSONObject): JSONObject = o.put("cambi", c.parole).put("novita", c.novita).put("prima", c.prima)
        fun cambi(o: JSONObject) = CompitoApp.Cambi(o.optString("cambi"), o.optString("novita"), o.optString("prima"))

        fun daJson(o: JSONObject): CompitoApp.Richiesto? {
            val app = o.optString("app").ifEmpty { return null }
            val strada = o.optJSONArray("strada")?.let { s -> (0 until s.length()).map(s::getString) }.orEmpty()
            return CompitoApp.Richiesto(o.optString("parole"), o.optString("compito"), o.optBoolean("puliti"), app, o.optBoolean("nominata"), strada, o.optBoolean("annulla"), cambi(o))
        }
    }
}
