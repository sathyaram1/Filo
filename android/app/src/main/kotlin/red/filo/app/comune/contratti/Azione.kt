package red.filo.app.comune.contratti

import org.json.JSONObject

/** Una cosa che Filo sa fare. Il modello la sceglie da [nome], [descrizione] e [parametri]; il codice la esegue. */
interface Azione {
    /** Unico in tutta l'app, in minuscolo con i trattini bassi: resta scritto nel filo, e non si cambia più. */
    val nome: String
    val descrizione: String
    val parametri: List<Parametro> get() = emptyList()
    val costo: Costo
    val senzaRete: Boolean get() = false

    /** Ha senso solo mentre la si chiede: aprire un'app, la torcia. Chiesta senza rete e arrivata dopo, resta da toccare. */
    val soloSubito: Boolean get() = false

    /**
     * Appena parte, ciò che ha fra gli argomenti esce dal telefono e non si richiama: l'indirizzo di un sito, una meta cercata.
     * Finché nel filo c'è un testo di altri chiede sempre un sì: potrebbe averle scelte lui, con dentro cose dette dall'utente.
     */
    val portaFuori: Boolean get() = false

    /** Il suo esito riporta al modello parole scritte da altri: da lì in poi vale come un testo di altri. Se capita solo a volte lo dice [EsitoAzione.Fatta.diAltri]. */
    val portaDentro: Boolean get() = false

    /** L'istante per cui vale, se ce l'ha: a momento passato non si esegue. */
    fun momento(argomenti: JSONObject): Long? = null

    /** Cosa sta per succedere, per chi usa il telefono: la forma semplice di [anteprima], che la usa se non è riscritta. */
    fun cosaSuccede(argomenti: JSONObject): String = (listOf(descrizione) + parametri.mapNotNull { argomenti.opt(it.nome)?.takeIf { v -> v != JSONObject.NULL } }).joinToString("\n")

    /**
     * La chiama solo comune/Esecuzione.kt: `Servizi.esegui` scrive la riga nel filo e ferma ciò che viene da un testo di
     * altri. Fra gli argomenti ci sono sempre [SCRITTA] e [PULITA].
     */
    suspend fun esegui(argomenti: JSONObject): EsitoAzione

    /** Cosa farebbe, senza farlo: è la riga che aspetta il tocco, e la domanda sopra il sì e il no. Nullo se da [argomenti] non si capisce. */
    suspend fun anteprima(argomenti: JSONObject): Anteprima? = Anteprima(cosaSuccede(argomenti), "Fallo", argomenti)

    /** [ricevuta] è quella data da [esegui] quando l'azione è riuscita. Vero solo se adesso è davvero disfatta. */
    suspend fun annulla(ricevuta: String): Boolean = false

    /** Falso quando il momento è passato, come un timer già suonato: allora il filo lo dice e non offre «Annulla». */
    suspend fun siAnnullaAncora(ricevuta: String): Boolean = true
}

data class Parametro(
    val nome: String,
    val descrizione: String,
    val tipo: Tipo = Tipo.TESTO,
    val obbligatorio: Boolean = true,
    val scelte: List<String> = emptyList(),
) {
    enum class Tipo(val json: String) { TESTO("string"), NUMERO("number"), INTERO("integer"), SI_NO("boolean") }
}

/** Quanto pesa sbagliarla: la stessa scala di `src/shared/autonomia.js` sul PC. */
enum class Costo {
    /** 0: resta in chat. */
    IN_CHAT,

    /** 1: si disfa. */
    SI_DISFA,

    /** 2: dura o si vede fuori, ma si rimedia. */
    DURA,

    /** 3: irreversibile o costoso. */
    IRREVERSIBILE,

    /** 4: toglie un freno messo dall'utente o non torna più. */
    TOGLIE_UN_FRENO,
}

sealed interface EsitoAzione {
    /** Ciò che si legge nel filo, e che il modello riceve come esito. */
    val frase: String

    /** Con [ricevuta] l'azione si può annullare. [annulla] e [dopo]: vedi [Disfa]. [tocco], [seguiti] e [soloQui]: vedi [CosaNelFilo.Azione]. [diAltri]: questa volta [frase] riporta parole scritte da altri, come con [Azione.portaDentro]. */
    data class Fatta(
        override val frase: String,
        val ricevuta: String? = null,
        val annulla: String = Disfa.ANNULLA,
        val dopo: String? = null,
        val tocco: Seguito? = null,
        val seguiti: List<Seguito> = emptyList(),
        val soloQui: Boolean = false,
        val diAltri: Boolean = false,
    ) : EsitoAzione

    /**
     * [frase] dice cosa non è andato, o cosa manca, con parole di chi usa il telefono. [seguiti]: l'altra strada; con
     * [daScegliere] sono le risposte a una domanda. [aspetta]: non ci ha provato, e parte col tocco sul primo seguito.
     */
    data class NonRiuscita(
        override val frase: String, val seguiti: List<Seguito> = emptyList(), val daScegliere: Boolean = false, val aspetta: Boolean = false,
    ) : EsitoAzione
}

/**
 * [frase]: tutto ciò che farebbe, per intero e con parole di chi usa il telefono. Dopo un testo scritto da altri è l'unica
 * cosa che si legge prima di dire sì. [invito]: la parola che la fa partire, con [argomenti].
 */
data class Anteprima(val frase: String, val invito: String, val argomenti: JSONObject)

/** Fra gli argomenti: quando l'utente ha scritto la frase. «Fra dieci minuti» si conta da lì. */
const val SCRITTA = "_scritta"

/** Fra gli argomenti: vero se chi l'ha scelta non aveva davanti nessun testo di altri. Se manca, può averne avuti. */
const val PULITA = "_pulita"

/** L'azione come la vuole il modello: nome, descrizione e parametri in JSON Schema. */
fun Azione.perIlModello(): JSONObject {
    val proprieta = JSONObject()
    for (p in parametri) {
        val campo = JSONObject().put("type", p.tipo.json).put("description", p.descrizione)
        if (p.scelte.isNotEmpty()) campo.put("enum", org.json.JSONArray(p.scelte))
        proprieta.put(p.nome, campo)
    }
    val schema = JSONObject().put("type", "object").put("properties", proprieta)
        .put("required", org.json.JSONArray(parametri.filter { it.obbligatorio }.map { it.nome }))
    return JSONObject().put("name", nome).put("description", descrizione).put("input_schema", schema)
}
