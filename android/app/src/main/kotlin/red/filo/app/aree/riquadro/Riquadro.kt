package red.filo.app.aree.riquadro

import java.util.WeakHashMap
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import org.json.JSONObject
import red.filo.app.comune.Area
import red.filo.app.comune.Intesa
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.VoceDiPagina.Posto
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.RiquadroInCasa
import red.filo.app.comune.contratti.RiquadroInCasa.Dove
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.normalizza

/** Un riquadro solo, descritto a parole, sopra la riga (6.20). */
object Riquadro : Area {
    override val nome = "riquadro"

    /** In JSON; vuota: in casa non c'è. */
    val DESCRIZIONE = Impostazione.testo("riquadro.descrizione")
    val DOVE = Impostazione.scelta("riquadro.dove", Dove.SOPRA)

    /** Quella dell'ultimo meteo: la volta dopo non si ridice. */
    val CITTA = Impostazione.testo("riquadro.citta")

    /** Quante volte è stata chiesta ogni parte che non esiste, in JSON. */
    val MANCANTI = Impostazione.testo("riquadro.mancanti")
    override val impostazioni = listOf(DESCRIZIONE, DOVE, CITTA, MANCANTI)

    private val tutti = WeakHashMap<Servizi, Riquadri>()
    internal fun di(servizi: Servizi): Riquadri = synchronized(tutti) {
        tutti.getOrPut(servizi) { Riquadri(servizi, System::currentTimeMillis) { Fonti(Riquadri.ricordo(servizi.contesto), System::currentTimeMillis) } }
    }

    /** Nelle prove, dove l'ora e le fonti le dice la prova. */
    internal fun di(servizi: Servizi, adesso: () -> Long, fonti: () -> Fonti): Riquadri = synchronized(tutti) { Riquadri(servizi, adesso, fonti).also { tutti[servizi] = it } }

    override fun riquadro(servizi: Servizi): RiquadroInCasa = di(servizi)
    override fun proposte(servizi: Servizi): List<FonteDiProposte> = listOf(di(servizi))
    override fun azioni(servizi: Servizi): List<Azione> = di(servizi).let { listOf(MettiRiquadro(it), TogliRiquadro(it)) }
    override fun schermate(servizi: Servizi) = listOf(Schermata(MettiRiquadro.SCHERMATA, sfondoDelTelefono = true) { AnteprimaDelRiquadro(di(servizi), it) })

    private val TOGLI = setOf("togli il riquadro", "togli riquadro", "togli il riquadro dalla casa", "leva il riquadro", "via il riquadro")

    override suspend fun capisci(servizi: Servizi, frase: String): Intesa? =
        if (normalizza(frase) in TOGLI) Intesa(servizi.aree.azioni.firstOrNull { it is TogliRiquadro } ?: return null, JSONObject(), sicura = true) else null

    /** Solo se ce n'è uno, o se ne è stato chiesto uno che non si poteva fare. */
    override fun vociDiPagina(servizi: Servizi): List<VoceDiPagina> {
        val r = di(servizi)
        return listOf(
            VoceDiPagina(
                Posto.CASA, "Riquadro in casa", "Ciò che hai chiesto di vedere sopra le quattro app. Si aggiorna quando guardi la casa. Tocca per cambiarlo.",
                valore = r.stato.map { it.descrizione?.nome ?: "Nessuno" },
                siVede = combine(r.stato, servizi.impostazioni.flusso(MANCANTI)) { s, m -> s.descrizione != null || m.isNotEmpty() },
                stato = { r.mancanti().takeIf { it.isNotEmpty() }?.joinToString(", ", "Chieste, e che non so ancora mostrare: ", ".") { (cosa, volte) -> if (volte == 1) cosa else "$cosa ($volte volte)" } },
                menu = { if (r.attuale == null) emptyList() else listOf(VoceDiMenu("Togli") { servizi.ambito.launch { r.togli() } }) },
            ) { servizi.navigazione.apri(MettiRiquadro.SCHERMATA, r.attuale?.inJson()?.toString()) },
        )
    }
}
