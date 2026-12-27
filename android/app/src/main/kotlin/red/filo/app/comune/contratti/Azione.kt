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

    /**
     * La chiama solo `Servizi.esegui` (comune/Esecuzione.kt): scrive la riga nel filo e ferma ciò che viene da un testo di
     * altri. Fra gli argomenti c'è sempre [SCRITTA].
     */
    suspend fun esegui(argomenti: JSONObject): EsitoAzione

    /** Cosa farebbe, senza farlo: è la riga che aspetta il tocco. Nullo se da [argomenti] non si capisce. */
    suspend fun anteprima(argomenti: JSONObject): Anteprima? = Anteprima(descrizione, "Fallo", argomenti)

    /** [ricevuta] è quella data da [esegui] quando l'azione è riuscita. Vero solo se adesso è davvero disfatta. */
    suspend fun annulla(ricevuta: String): Boolean = false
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
    /** [frase] è ciò che si legge nel filo; con [ricevuta] l'azione si può annullare. */
    data class Fatta(val frase: String, val ricevuta: String? = null) : EsitoAzione

    /** [frase] dice cosa non è andato, con parole di chi usa il telefono. */
    data class NonRiuscita(val frase: String) : EsitoAzione
}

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
