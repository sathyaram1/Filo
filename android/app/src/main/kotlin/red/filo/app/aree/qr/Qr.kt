package red.filo.app.aree.qr

import android.app.Application
import android.content.pm.PackageManager
import android.util.Log
import java.util.WeakHashMap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Partenze
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.VoceDiPagina.Posto
import red.filo.app.comune.archivio.RigaCodice.Da
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.VoceDiRicerca

/** I codici QR inquadrati dalla casa aperta, e quelli nelle schermate e nelle foto condivise (6.23). */
object Qr : Area {
    override val nome = "qr"

    val INQUADRATI = Impostazione.siNo("qr.inquadrati", Partenze.QR)
    val SCHERMATE = Impostazione.siNo("qr.schermate", Partenze.QR)
    override val impostazioni = listOf(INQUADRATI, SCHERMATE)

    /** L'argomento è il giorno, `AAAA-MM-GG`; senza, gli ultimi. */
    const val ELENCO = "codici_qr"
    private const val MISURA = "misura_qr"

    internal class Pezzi(servizi: Servizi) {
        val sguardo = Sguardo()
        val mosse = Mosse(servizi.contesto, sguardo)
        val codici = Codici(servizi, mosse)
        val schermate = Schermate(servizi, sguardo, codici)
    }

    private val pezzi = WeakHashMap<Servizi, Pezzi>()
    internal fun di(servizi: Servizi): Pezzi = synchronized(pezzi) { pezzi.getOrPut(servizi) { Pezzi(servizi) } }

    private fun haLaFotocamera(servizi: Servizi) = servizi.contesto.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)

    override fun avvia(servizi: Servizi) {
        val p = di(servizi)
        (servizi.contesto.applicationContext as? Application)?.registerActivityLifecycleCallbacks(p.sguardo)
        if (haLaFotocamera(servizi)) {
            val occhio = Occhio(servizi, p.sguardo, p.codici, FotocameraVera(servizi.contesto), CorpoVero(servizi.contesto))
            servizi.sempre("La fotocamera", occhio::veglia)
        }
        servizi.sempre("Le schermate", p.schermate::veglia)
        servizi.sempre("I codici nel filo", p.codici::seguiIlFilo)
        servizi.sempre("La ricerca dei codici") { p.codici.cEQualcosa.drop(1).collect { Fonte(servizi).aggiorna(servizi.ricerca) } }
        // Un permesso si dà e si toglie anche dalle pagine di Android.
        servizi.sempre("I permessi dei QR") { p.sguardo.davanti.collect { if (it) p.codici.permessoCambiato() } }
    }

    /** Un inciampo non spegne la funzione fino al prossimo riavvio, e non chiude Filo. */
    private fun Servizi.sempre(cosa: String, fai: suspend () -> Unit) = ambito.launch {
        while (true) {
            try {
                return@launch fai()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w("Filo", "$cosa: ${e.javaClass.simpleName}")
            }
            delay(60_000)
        }
    }

    internal fun guardaLeSchermate(servizi: Servizi) = di(servizi).schermate.guardaOra()

    /** L'unico posto che accende e spegne, chiunque lo chieda. */
    internal fun scrivi(servizi: Servizi, quale: Impostazione<Boolean>, acceso: Boolean) {
        val p = di(servizi)
        if (quale == SCHERMATE && acceso) p.schermate.daAdesso()
        servizi.impostazioni.scrivi(quale, acceso)
        if (acceso) p.codici.riaccesa() else p.codici.spenta(if (quale == INQUADRATI) setOf(Da.FOTOCAMERA) else setOf(Da.SCHERMATA, Da.FOTO))
    }

    internal suspend fun chiediIlPermesso(servizi: Servizi, quale: Impostazione<Boolean>): Boolean {
        val dato = servizi.permessi.chiedi(permessoDi(quale)) == StatoPermesso.DATO
        di(servizi).codici.permessoCambiato()
        if (dato && quale == SCHERMATE) guardaLeSchermate(servizi)
        return dato
    }

    internal fun permessoDi(quale: Impostazione<Boolean>) = if (quale == INQUADRATI) Permesso.FOTOCAMERA else Permesso.FOTO

    /** Falso dove Filo non può avere le foto: lì si leggono solo quelle condivise, che non chiedono niente. */
    internal fun leggeLeSchermate(servizi: Servizi) = servizi.permessi.esiste(Permesso.FOTO)

    internal fun manca(servizi: Servizi, quale: Impostazione<Boolean>) =
        permessoDi(quale).let { servizi.permessi.esiste(it) && servizi.permessi.stato(it) != StatoPermesso.DATO }

    private fun nomeDelleSchermate(servizi: Servizi) = if (leggeLeSchermate(servizi)) "QR nelle schermate" else "QR nelle foto che condividi"

    override fun azioni(servizi: Servizi): List<Azione> = listOf(GuardaIQr(servizi))

    override fun proposte(servizi: Servizi): List<FonteDiProposte> = listOf(
        object : FonteDiProposte {
            override val proposte = di(servizi).codici.proposte
        },
    )

    override fun schermate(servizi: Servizi) = listOf(
        Schermata(ELENCO) { giorno -> ElencoDeiCodici(servizi, giorno) },
        Schermata(MISURA) { ElencoDellaMisura(servizi) },
    )

    override fun vociDiPagina(servizi: Servizi): List<VoceDiPagina> {
        val codici = di(servizi).codici
        val misura = VoceDiPagina(
            Posto.COSA_VEDE_FILO, "Fotocamera accesa oggi",
            "Quante volte l'ho accesa per cercare un QR, quante l'ho trovato e per quanto in tutto. La batteria è una stima: conto un watt per tutto il tempo in cui la fotocamera è accesa, " +
                "sulla carica che il telefono dice di avere. Se non la dice vedi un trattino. Col tocco vedi i giorni passati.",
            servizi.archivio.codici().giorni().map { giorni -> misuraDi(servizi.contesto, giorni.find { it.giorno == codici.oggi() }) },
        ) { servizi.navigazione.apri(MISURA) }
        val inquadrati = interruttore(
            servizi, INQUADRATI, "QR che inquadri",
            "Con la casa davanti, se muovi il telefono e lo fermi puntato su qualcosa accendo la fotocamera per due secondi al massimo e cerco un QR. " +
                "Mai in tasca, a faccia in giù, mentre scrivi o tocchi, con poca batteria o se un'altra app la sta usando. ${Codici.PALLINO}",
        )
        val nelleSchermate = interruttore(
            servizi, SCHERMATE, nomeDelleSchermate(servizi),
            if (leggeLeSchermate(servizi)) "Quando fai una schermata, o condividi una foto con Filo, cerco se dentro c'è un QR. ${Codici.FOTO} Le foto che condividi le leggo anche senza permesso."
            else "Quando condividi una foto o una schermata con Filo, cerco se dentro c'è un QR.",
        )
        return if (haLaFotocamera(servizi)) listOf(inquadrati, nelleSchermate, misura) else listOf(nelleSchermate)
    }

    private fun interruttore(servizi: Servizi, quale: Impostazione<Boolean>, nome: String, spiegazione: String): VoceDiPagina {
        fun acceso() = servizi.impostazioni.leggi(quale)
        fun manca() = servizi.permessi.stato(permessoDi(quale)) != StatoPermesso.DATO
        val valore: Flow<String?> = combine(servizi.impostazioni.flusso(quale), di(servizi).codici.giro) { acceso, _ ->
            when {
                !acceso -> "Spento"
                !manca() -> "Acceso"
                quale == SCHERMATE && Schermate.soloAlcune(servizi.contesto) -> "Vedo solo alcune foto · Attiva"
                else -> "Manca il permesso · Attiva"
            }
        }
        return VoceDiPagina(
            Posto.COSA_VEDE_FILO, nome, spiegazione, valore,
            menu = { if (acceso() && manca()) listOf(VoceDiMenu("Spegni") { scrivi(servizi, quale, false) }) else emptyList() },
        ) {
            if (acceso() && !manca()) {
                scrivi(servizi, quale, false)
            } else {
                if (!acceso()) scrivi(servizi, quale, true)
                if (manca()) chiediIlPermesso(servizi, quale)
            }
        }
    }

    /** «qr» o «codice» nella barra: i codici già letti, e dove si accende e si spegne. */
    override fun fonti(servizi: Servizi): List<FonteDiRicerca> = listOf(Fonte(servizi))

    private class Fonte(private val servizi: Servizi) : FonteDiRicerca {
        override val nome = Qr.nome

        override suspend fun aggiorna(tabella: TabellaDiRicerca) {
            fun voce(chiave: String, testo: String, sotto: String?, tipo: TipoDiVoce, apri: Apertura, vararg parole: String) =
                VoceDiRicerca(Qr.nome, chiave, tipo, testo, sotto, parole = (listOf(testo) + parole).map { Parola(it, Origine.NOME) }, apri = apri)
            val pagina = Apertura.Schermata(Navigazione.PAGINA_DI_FILO)
            tabella.scrivi(
                Qr.nome,
                listOfNotNull(
                    if (di(servizi).codici.cEQualcosa.first()) voce("letti", "Codici QR letti", null, TipoDiVoce.PAGINA, Apertura.Schermata(ELENCO), "qr", "codice qr", "codici") else null,
                    if (haLaFotocamera(servizi)) voce("inquadrati", "QR che inquadri", "Pagina di Filo", TipoDiVoce.IMPOSTAZIONE, pagina, "qr", "codice qr", "leggere qr", "fotocamera qr") else null,
                    voce("schermate", "QR nelle schermate", "Pagina di Filo", TipoDiVoce.IMPOSTAZIONE, pagina, "qr", "codice qr", "schermata"),
                ),
            )
        }
    }
}
