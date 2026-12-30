package red.filo.app.aree.chiedi

import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.archivio.RigaFrase
import red.filo.app.comune.contratti.ErroreModello

/** Perché una domanda è ferma. Il nome si salva: non si cambia più. */
internal enum class Fermo(val errore: ErroreModello) {
    /** Riparte da sola, come [COLLEGAMENTO]: sono le due che si dicono [ErroreModello.RETE]. */
    RETE(ErroreModello.RETE),
    CHIAVE(ErroreModello.CHIAVE),
    CREDITI(ErroreModello.CREDITI),
    TETTO(ErroreModello.TETTO),
    OCCUPATO(ErroreModello.ALTRO),
    MODELLO(ErroreModello.ALTRO),
    RIFIUTO(ErroreModello.ALTRO),
    LUNGA(ErroreModello.ALTRO),

    /** La risposta è finita lo spazio: c'è «Continua». */
    TRONCA(ErroreModello.ALTRO),

    /** Aspetta un sì o un no. */
    CONFERMA(ErroreModello.ALTRO),
    ALTRO(ErroreModello.ALTRO),

    /** Il posto non è ancora arrivato, o chi li dà non risponde. */
    COLLEGAMENTO(ErroreModello.RETE),

    // Da queste tre si riparte solo con un tocco: quando torna il posto la domanda può non servire più, e consumerebbe la settimana.
    LISTA(ErroreModello.POSTO),
    LIMITE(ErroreModello.LIMITE),
    SOSPESO(ErroreModello.POSTO),
}

/** Ferme finché non c'è un posto, o finché non riparte la settimana. */
internal val SENZA_POSTO = setOf(Fermo.LISTA, Fermo.LIMITE, Fermo.SOSPESO)

/** Un'azione già cominciata. Senza [esito] l'app si è chiusa a metà: non si sa com'è finita, e non si rifà. [aspetta]: resta da toccare nel filo. [soloQui]: l'[esito] non esce dal telefono. */
internal data class Fatto(val nome: String, val argomenti: String, val esito: String?, val riuscita: Boolean = false, val aspetta: Boolean = false, val soloQui: Boolean = false) {
    /** La frase di una che aspetta dice solo cosa farebbe: letta da sola sembra già fatta. */
    val perIlModello get() = when {
        soloQui -> "Fatta. L'esito l'utente lo legge già nel filo. Resta sul telefono e tu non lo vedi: non inventarlo, di' solo che è scritto lì."
        aspetta -> "Non ancora fatta: nel filo c'è la sua riga, e parte quando l'utente la tocca. Diglielo, e non rifarla.\n$esito"
        else -> esito
    }
}

/** Un'azione che aspetta il sì. [scritta]: ciò che l'utente legge. [resta]: cosa ha detto il modello che verrebbe dopo. */
internal data class Conferma(val nome: String, val argomenti: String, val scritta: String, val perche: String, val resta: String)

/** Dove è arrivata una domanda: sta in `RigaFrase.dati`, e da qui si riprende dopo una chiusura. */
internal data class Dati(
    val modello: String? = null,
    /** L'evento della risposta, finché ce n'è uno. */
    val risposta: Long? = null,
    val fermo: Fermo = Fermo.RETE,
    /** La frase, quando non è quella di sempre. */
    val nota: String? = null,
    /** Un testo di altri è entrato con questa domanda, oltre ai suoi allegati: una pagina trovata cercando. */
    val haLetto: Boolean = false,
    /** Nel filo che è partito con questa domanda c'era già un testo di altri. Resta, anche se intanto è uscito dal filo. */
    val diAltri: Boolean = false,
    /** Il servizio ha cominciato a rispondere almeno una volta: i suoi allegati li legge. */
    val accettata: Boolean = false,
    val fatti: List<Fatto> = emptyList(),
    val conferme: List<Conferma> = emptyList(),
    /** Gli argomenti delle ricerche che hanno avuto il sì e non sono ancora finite: riprendendo si fanno per prime. */
    val accordate: List<String> = emptyList(),
    /** Da quando è ferma: con [Fermo.CONFERMA], da quando si vede la prima delle [conferme]. */
    val fermaDal: Long = 0,
    /** Dopo le conferme il modello deve ancora dire qualcosa. */
    val daDire: Boolean = false,
    /** Le parole che arrivano dopo cominciano un paragrafo nuovo. */
    val aCapo: Boolean = false,
    val fonti: List<String> = emptyList(),
    val mese: String? = null,
    val tetto: Int = 0,
    /** Chiesta dalla barra sopra un'altra app. */
    val sopraUnApp: Boolean = false,
    /** La frase è stata detta al microfono: rimessa nella barra, lo resta. */
    val aVoce: Boolean = false,
) {
    fun inTesto(): String = JSONObject().apply {
        put("modello", modello)
        put("risposta", risposta)
        put("fermo", fermo.name)
        put("nota", nota)
        put("haLetto", haLetto)
        put("diAltri", diAltri)
        put("accettata", accettata)
        put("fatti", JSONArray(fatti.map { JSONObject().put("nome", it.nome).put("argomenti", it.argomenti).put("esito", it.esito).put("riuscita", it.riuscita).put("aspetta", it.aspetta).put("soloQui", it.soloQui) }))
        put("conferme", JSONArray(conferme.map { JSONObject().put("nome", it.nome).put("argomenti", it.argomenti).put("scritta", it.scritta).put("perche", it.perche).put("resta", it.resta) }))
        put("accordate", JSONArray(accordate))
        put("fermaDal", fermaDal)
        put("daDire", daDire)
        put("aCapo", aCapo)
        put("fonti", JSONArray(fonti))
        put("mese", mese)
        put("tetto", tetto)
        put("sopraUnApp", sopraUnApp)
        put("aVoce", aVoce)
    }.toString()

    companion object {
        /**
         * Dove è arrivata quella di [riga]. Rientrata con dei dati salvati è ferma per un altro motivo da quello scritto qui: parte solo
         * con un tocco, e la riga deve prometterlo.
         */
        fun di(riga: RigaFrase): Dati = daTesto(riga.dati).let {
            when {
                it.fermo.errore == riga.perche -> it
                it.risposta != null -> it.copy(fermo = Fermo.TRONCA, nota = null)
                else -> it.copy(fermo = Fermo.ALTRO, nota = NON_PARTITA)
            }
        }

        const val NON_PARTITA = "non è partita"

        private fun daTesto(testo: String): Dati {
            val o = JSONObject(testo)
            fun t(nome: String, da: JSONObject = o) = if (da.isNull(nome)) null else da.getString(nome)
            fun testi(nome: String) = o.optJSONArray(nome)?.let { a -> List(a.length()) { a.getString(it) } }.orEmpty()
            fun <T> elenco(nome: String, leggi: (JSONObject) -> T) = o.optJSONArray(nome)?.let { a -> List(a.length()) { leggi(a.getJSONObject(it)) } }.orEmpty()
            return Dati(
                modello = t("modello"),
                risposta = if (o.isNull("risposta")) null else o.getLong("risposta"),
                fermo = Fermo.entries.find { it.name == t("fermo") } ?: Fermo.RETE,
                nota = t("nota"),
                haLetto = o.optBoolean("haLetto"),
                diAltri = o.optBoolean("diAltri"),
                accettata = o.optBoolean("accettata"),
                aVoce = o.optBoolean("aVoce"),
                fatti = elenco("fatti") { Fatto(it.getString("nome"), it.getString("argomenti"), t("esito", it), it.optBoolean("riuscita"), it.optBoolean("aspetta"), it.optBoolean("soloQui")) },
                conferme = elenco("conferme") { Conferma(it.getString("nome"), it.getString("argomenti"), it.getString("scritta"), it.getString("perche"), it.getString("resta")) },
                accordate = testi("accordate"),
                fermaDal = o.optLong("fermaDal"),
                daDire = o.optBoolean("daDire"),
                aCapo = o.optBoolean("aCapo"),
                fonti = testi("fonti"),
                mese = t("mese"),
                tetto = o.optInt("tetto"),
                sopraUnApp = o.optBoolean("sopraUnApp"),
            )
        }
    }
}
