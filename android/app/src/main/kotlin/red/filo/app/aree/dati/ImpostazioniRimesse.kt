package red.filo.app.aree.dati

import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Rientro

/** [prima]: nullo se non era mai stata toccata. */
internal class Cambio(val chiave: String, val prima: String?, val dopo: String)

internal class ImpostazioniRimesse(
    val cambi: List<Cambio>,
    /** Quante restano spente finché non le riaccende qualcuno. */
    val daRiaccendere: Int,
    /** Se un tetto è rimasto o diventato il più basso dei due. */
    val tettoPiuBasso: Boolean,
    /** Di una parte di Filo che qui non c'è: non si mettono, e la schermata lo dice. */
    val sconosciute: Int,
)

/** Cosa farebbero qui le impostazioni di una copia. Le regole stanno in [Rientro]. */
internal fun Servizi.daRimettere(dalFile: Map<String, String>): ImpostazioniRimesse {
    val cambi = mutableListOf<Cambio>()
    var daRiaccendere = 0
    var tettoPiuBasso = false
    var sconosciute = 0
    for ((chiave, testo) in dalFile) {
        val impostazione = aree.impostazioni.find { it.chiave == chiave && !it.segreta }
        if (impostazione == null) { sconosciute++; continue }
        if (!valeAncora(impostazione, testo)) continue
        val toccata = impostazioni.scritta(impostazione)
        val adesso = inTesto(impostazione)
        val cambia = when (impostazione.rientro) {
            Rientro.COSI_COM_E -> !toccata
            Rientro.IL_PIU_BASSO -> {
                val piuBasso = testo.toLong() < adesso.toLong()
                if (toccata && testo != adesso) tettoPiuBasso = true
                !toccata || piuBasso
            }
            Rientro.DA_RIACCENDERE -> {
                val accende = testo == "true"
                if (accende && adesso != "true") daRiaccendere++
                !toccata && !accende
            }
        }
        if (cambia) cambi += Cambio(chiave, adesso.takeIf { toccata }, testo)
    }
    return ImpostazioniRimesse(cambi, daRiaccendere, tettoPiuBasso, sconosciute)
}

internal fun Servizi.rimetti(cambi: List<Cambio>) = cambi.forEach { scrivi(it.chiave, it.dopo) }

/** Una cambiata dopo dall'utente resta sua. */
internal fun Servizi.disfa(cambi: List<Cambio>) = cambi.forEach { cambio ->
    val impostazione = aree.impostazioni.find { it.chiave == cambio.chiave } ?: return@forEach
    if (inTesto(impostazione) != cambio.dopo) return@forEach
    if (cambio.prima == null) impostazioni.azzera(impostazione) else scrivi(cambio.chiave, cambio.prima)
}

private fun Servizi.scrivi(chiave: String, testo: String) {
    fun <T : Any> T.dentro(impostazione: Impostazione<T>) = impostazioni.scrivi(impostazione, this)
    fun <T : Any> metti(impostazione: Impostazione<T>) = impostazione.daTesto(testo).dentro(impostazione)
    aree.impostazioni.find { it.chiave == chiave }?.let { metti(it) }
}

/** Un valore che questa versione non ha più si leggerebbe come quello di partenza: non è ciò che c'era scritto. */
private fun <T : Any> valeAncora(impostazione: Impostazione<T>, testo: String) = impostazione.inTesto(impostazione.daTesto(testo)) == testo
