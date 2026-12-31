package red.filo.app.comune.lavoro

import android.content.Context
import org.json.JSONObject
import red.filo.app.comune.Copertura

/** I nomi di ciò che guarda o si sposta soltanto. L'elenco è quello dei siti: due elenchi chiederebbero due cose diverse per lo stesso tasto. */
internal class NomiCheSpostano(json: JSONObject) {
    private val parti = json.getJSONObject("parti").let { p -> p.keys().asSequence().associateWith(p::getString) }
    private val voci = listOf("guarda", "intere", "filtri", "avanti", "insieme", "misure").associateWith { gruppo ->
        val a = json.getJSONArray(gruppo)
        PARTE.replace(List(a.length(), a::getString).joinToString("|")) { parti.getValue(it.groupValues[1]) }
    }
    private val guarda = Regex("^(${voci["guarda"]})\\b")
    private val insieme = Regex(voci.getValue("insieme"))
    private fun intero(gruppo: String) = Regex("^(${voci[gruppo]})$")
    private val intere = intero("intere")
    private val filtri = intero("filtri")
    private val avanti = intero("avanti")
    private val misure = intero("misure")

    fun guarda(nome: String) = norma(nome).let { guarda.containsMatchIn(it) && !insieme.containsMatchIn(it) }
    fun intera(nome: String) = intere.matches(norma(nome))
    fun toglieFiltri(nome: String) = norma(nome).let { filtri.matches(it) && !insieme.containsMatchIn(it) }

    /** Da sola non dice cosa fa: può essere il passo dopo, o l'ultimo. */
    fun avanti(nome: String) = norma(nome).let { avanti.matches(it) && !insieme.containsMatchIn(it) }

    /** Una data, un'ora, una quantità. */
    fun misura(nome: String) = misure.matches(norma(nome))

    companion object {
        /** Dove sta l'elenco: lo legge anche ciò che Filo mette nelle pagine. */
        const val FILE = "lavoro/nomi_che_spostano.json"
        private val PARTE = Regex("<([A-Z_]+)>")
        private val SPAZI = Regex("\\s+")

        fun da(contesto: Context) = NomiCheSpostano(JSONObject(contesto.assets.open(FILE).bufferedReader().use { it.readText() }))

        private fun norma(testo: String) = Copertura.piatto(testo).replace(SPAZI, " ").trim()
    }
}
