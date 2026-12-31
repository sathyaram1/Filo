package red.filo.app.aree.browserazioni

import android.content.Context
import java.util.UUID
import org.json.JSONObject
import red.filo.app.comune.contratti.PaginaGuidata
import red.filo.app.comune.lavoro.NomiCheSpostano

/** Ciò che si può premere o cambiare, com'è scritto adesso nella pagina: è ciò che finisce nella conferma. */
internal data class Tasto(
    val rif: Int,
    val genere: String,
    val chiede: Boolean,
    val nome: String,
    /** Cosa partirebbe: etichetta e valore. */
    val valori: List<Pair<String, String>> = emptyList(),
    /** Il sito a cui va, se non è quello della pagina. */
    val verso: String = "",
    /** Le persone a cui va, quando dai valori non si capisce: una frase intera. */
    val aChi: String = "",
    val importo: String = "",
    val cosa: String = "",
    /** Cambia se cambia anche una sola parola di ciò che sta qui sopra. */
    val impronta: String = "",
    /** Password, codici, carte: lo scrive solo l'utente. */
    val riservato: Boolean = false,
    /** Solo del web: un «javascript:» aperto da Filo girerebbe nella pagina che c'è in quel momento, anche di un altro sito. */
    val link: String = "",
    /** Un campo in cui si sceglie invece di scrivere. */
    val scelta: Boolean = false,
    /** Ciò che la pagina dice attorno: cosa parte e a chi spesso sta lì, non in un campo. */
    val intorno: String = "",
)

internal data class Letta(val indirizzo: String, val titolo: String, val testo: String, val da: Int, val restano: Int)

/** Com'è andato un tocco o una scrittura. */
internal sealed interface Esito {
    /** [valore]: ciò che è rimasto nel campo, che un sito può aver cambiato. [altrove]: il link apre una finestra nuova, e ci va chi ha chiesto. */
    data class Fatto(val valore: String = "", val altrove: Boolean = false) : Esito

    /** Non è più ciò che si era letto: niente è partito. */
    data class Cambiata(val ora: Tasto) : Esito
    data object Riservato : Esito

    /** [frase]: per il modello, dentro la busta: può portare parole della pagina. */
    data class No(val frase: String) : Esito
}

/** Il motore del PC dentro la pagina del telefono, e le sue risposte. Ciò che torna l'ha scritto la pagina: è un dato. */
internal class NellaPagina(motore: () -> String) {
    private val motore by lazy(motore)

    /** → nullo se la pagina non risponde. */
    private suspend fun fai(pagina: PaginaGuidata, comando: JSONObject): JSONObject? {
        val chiama = "(function(N,C){var f=window[N];return typeof f==='function'?f(C):'$MANCA'})(\"$NOME\",$comando)"
        var risposta = pagina.corri(chiama)
        if (risposta == MANCA) { pagina.corri(motore); risposta = pagina.corri(chiama) }
        return risposta?.let { runCatching { JSONObject(it) }.getOrNull() }
    }

    private fun comando(op: String, rif: Int? = null) = JSONObject().put("op", op).apply { if (rif != null) put("rif", rif) }

    suspend fun leggi(pagina: PaginaGuidata, da: Int = 0): Letta? = fai(pagina, comando("leggi").put("da", da))?.takeIf { it.optBoolean("ok") }?.let {
        Letta(it.optString("url"), it.optString("titolo"), it.optString("testo"), it.optInt("da"), it.optInt("restano"))
    }

    suspend fun cerca(pagina: PaginaGuidata, testo: String): Boolean = fai(pagina, comando("cerca").put("testo", testo))?.optBoolean("trovato") == true

    suspend fun scorri(pagina: PaginaGuidata, verso: String): Boolean = fai(pagina, comando("scorri").put("verso", verso))?.optBoolean("ok") == true

    /** [testo]: ciò che ci si vuole scrivere, se si guarda per quello. → nullo se quel numero non indica più niente. */
    suspend fun guarda(pagina: PaginaGuidata, rif: Int, testo: String? = null): Tasto? = fai(pagina, comando("guarda", rif).put("testo", testo))?.takeIf { it.optBoolean("ok") }?.let { tasto(rif, it) }

    suspend fun premi(pagina: PaginaGuidata, tasto: Tasto): Esito = esito(tasto.rif, fai(pagina, comando("premi", tasto.rif).put("impronta", tasto.impronta)))

    suspend fun scrivi(pagina: PaginaGuidata, tasto: Tasto, testo: String): Esito =
        esito(tasto.rif, fai(pagina, comando("scrivi", tasto.rif).put("impronta", tasto.impronta).put("testo", testo)))

    private fun esito(rif: Int, r: JSONObject?): Esito = when {
        r == null -> Esito.No("la pagina non risponde")
        r.optBoolean("ok") -> Esito.Fatto(r.optString("valore"), r.optBoolean("altrove"))
        r.optBoolean("credenziale") -> Esito.Riservato
        // Il motore del PC, fermandosi da sé, non dice com'è adesso.
        r.optBoolean("cambiata") -> r.optJSONObject("ora")?.let { Esito.Cambiata(tasto(rif, it)) } ?: Esito.No("la pagina è cambiata")
        else -> Esito.No(
            when (r.optString("errore")) {
                "rif" -> "quel numero non indica più niente"
                "nascosto" -> "non si vede nella pagina, e un tasto che non si vede non si preme"
                "spento" -> "è spento: forse manca ancora qualcosa nella pagina"
                "non_campo" -> "non è un campo"
                "voce" -> "quella voce non c'è. Ci sono: ${r.optJSONArray("voci")?.let { v -> (0 until v.length()).joinToString(" | ") { v.optString(it) } }}"
                else -> "non riuscito"
            },
        )
    }

    private fun tasto(rif: Int, r: JSONObject) = Tasto(
        rif, r.optString("genere"), r.optBoolean("chiede", true), r.optString("nome"),
        r.optJSONArray("valori")?.let { v -> (0 until v.length()).map { v.getJSONObject(it) }.map { it.optString("etichetta") to it.optString("valore") } }.orEmpty(),
        r.optString("verso").takeUnless { sitoDi("https://$it/") == sitoDi("https://${r.optString("qui")}/") }.orEmpty(), r.optString("aChi"), r.optString("importo"), r.optString("cosa"), r.optString("impronta"), r.optBoolean("riservato"), r.optString("link").takeIf { sitoDi(it).isNotEmpty() }.orEmpty(), r.optBoolean("scelta"), r.optString("intorno"),
    )

    companion object {
        private const val MANCA = "manca"

        /** Diverso a ogni avvio, per non urtare i nomi della pagina. Non è una difesa: chi lo cerca lo trova, e può rispondere al suo posto. */
        private val NOME = "_" + UUID.randomUUID().toString().replace("-", "")

        fun da(contesto: Context): NellaPagina {
            fun file(nome: String) = contesto.assets.open(nome).bufferedReader().use { it.readText() }
            // Un `globalThis` suo: ciò che il motore si tiene non finisce fra le cose della pagina.
            return NellaPagina {
                "(function(){const globalThis={};\nconst NOMI_CHE_SPOSTANO=${file(NomiCheSpostano.FILE)};\n${file("browserazioni/motore.js")}\n${file("browserazioni/nella_pagina.js")}\nconst J=JSON.stringify;" +
                    "Object.defineProperty(window,'$NOME',{value:(c)=>{try{return J(esegui(c))}catch(e){return J({ok:false,errore:'pagina'})}}})})()"
            }
        }
    }
}
