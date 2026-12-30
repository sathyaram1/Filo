package red.filo.app.aree.qr

import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Anteprima
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.RIMETTI
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.StatoPermesso

/** I due interruttori, chiesti a parole o da «Non guardare più i QR». */
internal class GuardaIQr(private val servizi: Servizi) : Azione {
    override val nome = NOME
    private val dove = if (Qr.leggeLeSchermate(servizi)) "nelle schermate" else "nelle foto che condividi"
    private val doveInTutto = if (Qr.leggeLeSchermate(servizi)) "nelle schermate e nelle foto condivise con Filo" else "nelle foto condivise con Filo"
    override val descrizione = "Accende o spegne la lettura dei codici QR: quelli che l'utente inquadra con la casa davanti, quelli $doveInTutto, o tutti"
    override val parametri = listOf(
        Parametro("cosa", "inquadrati: con la fotocamera. schermate: $doveInTutto",scelte = listOf(INQUADRATI, SCHERMATE, TUTTI)),
        Parametro("acceso", "vero per accendere, falso per spegnere", Parametro.Tipo.SI_NO),
    )
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    private fun quali(cosa: String): List<Impostazione<Boolean>>? = when (cosa) {
        INQUADRATI -> listOf(Qr.INQUADRATI)
        SCHERMATE -> listOf(Qr.SCHERMATE)
        TUTTI -> listOf(Qr.INQUADRATI, Qr.SCHERMATE)
        else -> null
    }

    private fun frase(cosa: String, acceso: Boolean) = when (cosa) {
        INQUADRATI -> if (acceso) "Leggo i QR che inquadri" else "Non guardo più i QR che inquadri"
        SCHERMATE -> if (acceso) "Leggo i QR nelle schermate" else "Non guardo più i QR nelle schermate"
        else -> if (acceso) "Leggo i QR che inquadri e quelli nelle schermate" else "Non guardo più i QR"
    }

    override suspend fun anteprima(argomenti: JSONObject): Anteprima? {
        val cosa = argomenti.optString("cosa")
        if (quali(cosa) == null || !argomenti.has("acceso")) return null
        val acceso = argomenti.optBoolean("acceso")
        return Anteprima(if (acceso) "Accendo la lettura dei QR" else "Spengo la lettura dei QR", if (acceso) "Accendi" else "Spegni", argomenti)
    }

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val cosa = argomenti.optString("cosa")
        val quali = quali(cosa)
        if (quali == null || !argomenti.has("acceso")) return EsitoAzione.NonRiuscita("Non ho capito quali QR")
        val acceso = argomenti.optBoolean("acceso")
        if (argomenti.optBoolean(CHIEDI)) mancanti(quali).forEach { Qr.chiediIlPermesso(servizi, it) }
        val cambiate = quali.filter { servizi.impostazioni.leggi(it) != acceso }
        cambiate.forEach { Qr.scrivi(servizi, it, acceso) }
        val ricevuta = cambiate.joinToString(",") { it.chiave }.ifEmpty { null }?.let { "$it=${!acceso}" }
        if (acceso && mancanti(quali).isNotEmpty()) {
            return EsitoAzione.NonRiuscita("${frase(cosa, true)} appena mi dai il permesso", listOf(Seguito("Attiva", NOME, JSONObject().put("cosa", cosa).put("acceso", true).put(CHIEDI, true).toString())))
        }
        return EsitoAzione.Fatta(frase(cosa, acceso), ricevuta, RIMETTI)
    }

    private fun mancanti(quali: List<Impostazione<Boolean>>) = quali.filter { servizi.permessi.stato(Qr.permessoDi(it)) != StatoPermesso.DATO }

    override suspend fun annulla(ricevuta: String): Boolean {
        val (quali, com) = ricevuta.split('=').takeIf { it.size == 2 } ?: return false
        quali.split(',').forEach { chiave -> listOf(Qr.INQUADRATI, Qr.SCHERMATE).find { it.chiave == chiave }?.let { Qr.scrivi(servizi, it, com == "true") } }
        return true
    }

    companion object {
        const val NOME = "qr_guarda"
        const val INQUADRATI = "inquadrati"
        const val SCHERMATE = "schermate"
        const val TUTTI = "tutti"
        private const val CHIEDI = "_chiedi"
    }
}
