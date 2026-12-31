package red.filo.app.aree.mani

import android.database.ContentObserver
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import java.util.WeakHashMap
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Area
import red.filo.app.comune.Copertura
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.AppGuidate
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca

internal const val SCHERMATA_MANI = "mani"
internal const val SCHERMATA_PASSI = "mani_passi"
internal const val SCHERMATA_VISTO = "mani_visto"

internal const val INTERRUTTORE = "Usa le altre app al posto mio"

/** Una schermata letta con «Cosa vede qui Filo», o perché non si è letta. Sta solo in memoria. */
internal data class Visto(val app: String, val schermo: Schermo?, val perche: String?)

/**
 * Leggere e toccare le altre app, con le difese (6.22). Tutta l'area, permesso compreso, sta in `src/mani` e la versione per
 * il Play Store si costruisce senza. Chi decide cosa fare non è qui: guida un [Compito] del [Motore].
 */
object Mani : Area {
    override val nome = "mani"
    override val impostazioni = listOf(Accesso.CONSENSO, Portineria.SCELTE)

    /** Quello del servizio di adesso; nullo finché Android non dà il permesso. */
    val collegato = MutableStateFlow<Motore?>(null)

    private val _registri = MutableStateFlow<List<Registro>>(emptyList())

    /** I compiti fatti da quando Filo è aperto. */
    val registri: StateFlow<List<Registro>> = _registri

    /** Quale riga del filo racconta quel compito. */
    private val nelFilo = ConcurrentHashMap<String, Long>()

    internal val visto = MutableStateFlow<Visto?>(null)

    /** L'app di cui la striscia ha detto «Cambia»: nell'elenco sta in cima. */
    internal val daCambiare = MutableStateFlow<String?>(null)

    private class Pezzi(val regole: Regole, val velo: Velo, val portineria: Portineria)

    private val pezzi = WeakHashMap<Servizi, Pezzi>()
    private fun pezzi(servizi: Servizi) = synchronized(pezzi) {
        pezzi.getOrPut(servizi) {
            val copertura = Copertura.da(servizi.contesto)
            val regole = Regole.da(servizi.contesto, copertura)
            Pezzi(regole, Velo(copertura), Portineria(servizi, regole))
        }
    }

    internal fun portineria(servizi: Servizi) = pezzi(servizi).portineria

    internal fun motore(servizi: Servizi, telefono: Telefono, insegna: Insegna, ambito: CoroutineScope): Motore {
        val p = pezzi(servizi)
        return Motore(telefono, insegna, p.portineria, p.regole, p.velo, ambito) { registro ->
            _registri.update { it + registro }
            // Su disco solo quale app e quanti passi: i dettagli li dà la schermata, finché Filo è aperto.
            val quanti = registro.passi.size
            servizi.ambito.launch {
                nelFilo[registro.id] = servizi.filo.aggiungi(CosaNelFilo.Gruppo("${registro.app.joinToString(", ")}, ${if (quanti == 1) "1 passo" else "$quanti passi"}", quanti, emptyList(), riferimento = registro.id, schermata = SCHERMATA_PASSI, soloQui = true)).id
            }
        }
    }

    internal suspend fun togli(servizi: Servizi, registro: Registro) {
        nelFilo.remove(registro.id)?.let { servizi.filo.togli(it) }
        _registri.update { it - registro }
    }

    /** L'unico compito che si può far partire adesso: apre [pacchetto], lo legge una volta, e torna a dire cosa ha visto. */
    internal fun guarda(servizi: Servizi, pacchetto: String) {
        val motore = collegato.value ?: return
        val app = portineria(servizi).nome(pacchetto)
        servizi.ambito.launch {
            motore.libera()
            motore.compito("Cosa vede in $app") {
                val aperta = apri(pacchetto)
                val letta = if (aperta.esito == Esito.FATTO) leggi() else aperta
                visto.value = Visto(app, letta.schermo, letta.perche)
                true
            } ?: return@launch
            servizi.contesto.startActivity(AttivitaPrincipale.su(servizi.contesto, SCHERMATA_VISTO).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }

    override fun vociDiPagina(servizi: Servizi): List<VoceDiPagina> {
        if (!Accesso.possibile) return emptyList()
        return listOf(
            VoceDiPagina(
                VoceDiPagina.Posto.COSA_VEDE_FILO, INTERRUTTORE,
                "Con questo permesso Filo può leggere e toccare le altre app al posto tuo, solo mentre fa una cosa che gli hai chiesto. Qui scegli in quali app.",
                Accesso.come.map { if (it == Accesso.Come.ACCESO) "Acceso" else "Spento" },
            ) { servizi.navigazione.apri(SCHERMATA_MANI) },
        )
    }

    private val guidate = WeakHashMap<Servizi, Guidate>()
    override fun appGuidate(servizi: Servizi): AppGuidate? =
        if (!Accesso.possibile) null else synchronized(guidate) { guidate.getOrPut(servizi) { Guidate(servizi, collegato, portineria(servizi)) } }

    override fun fonti(servizi: Servizi): List<FonteDiRicerca> = if (!Accesso.possibile) emptyList() else listOf(object : FonteDiRicerca {
        override val nome = "mani"
        override suspend fun aggiorna(tabella: TabellaDiRicerca) = tabella.scrivi(
            nome,
            listOf(
                VoceDiRicerca(
                    nome, SCHERMATA_MANI, TipoDiVoce.IMPOSTAZIONE, INTERRUTTORE,
                    parole = listOf(INTERRUTTORE, "usare le altre app", "accessibilità", "controllare le app").map { Parola(it, Origine.NOME) },
                    apri = Apertura.Schermata(SCHERMATA_MANI),
                ),
            ),
        )
    })

    override fun schermate(servizi: Servizi) = listOf(
        Schermata(SCHERMATA_MANI) { SchermataMani(servizi) },
        Schermata(SCHERMATA_PASSI) { SchermataPassi(servizi, it) },
        Schermata(SCHERMATA_VISTO) { SchermataVisto(servizi) },
    )

    override fun avvia(servizi: Servizi) {
        if (!Accesso.possibile) return
        Accesso.guarda(servizi)
        // Il permesso si può togliere dalla pagina di Android anche con Filo chiuso, o mentre è aperto altrove.
        val spia = object : ContentObserver(Handler(Looper.getMainLooper())) {
            override fun onChange(daSe: Boolean) = Accesso.guarda(servizi)
        }
        servizi.contesto.contentResolver.registerContentObserver(Settings.Secure.getUriFor(Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES), false, spia)
    }
}
