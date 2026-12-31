package red.filo.app.aree.browserazioni

import java.util.WeakHashMap
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.launch
import red.filo.app.comune.Area
import red.filo.app.comune.Mese
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.VoceDiPagina.Posto
import red.filo.app.comune.archivio.RigaSpesa
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.dollari
import red.filo.app.comune.lavoro.Misura
import red.filo.app.comune.lavoro.TEMPI_DI_UN_COMPITO

/** Ciò che Filo fa da sé dentro una pagina del browser (6.19). */
object BrowserAzioni : Area {
    override val nome = "browserazioni"

    internal val ACCESO = Impostazione.siNo("browserazioni.acceso", true)

    /** Costa la metà del più preciso, e i sì li chiede comunque il codice. */
    internal val MODELLO = Impostazione.testo("browserazioni.modello", "SONNET")
    internal val MISURA = Misura.SCELTA
    internal val FUORI = Impostazione.scelta("browserazioni.fuori", Fuori.TANTO)

    /** Il compito a metà, per dirlo dopo che Android ha chiuso Filo. Ha dentro parole dell'utente: non esce coi dati. */
    internal val IN_CORSO = Impostazione.testo("browserazioni.in_corso", segreta = true)
    override val impostazioni = listOf(ACCESO, MODELLO, MISURA, FUORI, IN_CORSO)

    internal const val TITOLO = "Filo lavora nei siti"

    private val lavori = WeakHashMap<Servizi, Lavori>()
    internal fun di(servizi: Servizi): Lavori = synchronized(lavori) { lavori.getOrPut(servizi) { Lavori(servizi, attrezziVeri(servizi), NellaPagina.da(servizi.contesto)) } }

    /** Per le prove: gli stessi lavori, con un telefono e una pagina finti. */
    internal fun usa(servizi: Servizi, quali: Lavori) = synchronized(lavori) { lavori[servizi] = quali }

    override fun azioni(servizi: Servizi): List<Azione> = listOf(LavoraNelSito { di(servizi) })
    override fun sotto(servizi: Servizi) = di(servizi).sotto

    override fun avvia(servizi: Servizi) {
        val lavori = di(servizi)
        servizi.ambito.launch { lavori.raccontaLUltimo() }
    }

    override fun vociDiPagina(servizi: Servizi): List<VoceDiPagina> {
        val impostazioni = servizi.impostazioni
        var speso = 0L
        // Dove le altre app non si usano, non si nominano.
        val tetto = if (servizi.aree.appGuidate == null) "Quanto può fare in un sito" else "Quanto può fare in un sito o in un'app"
        fun spunta(scelta: Boolean) = if (scelta) "✓ " else ""
        return listOf(
            VoceDiPagina(
                Posto.COSA_VEDE_FILO, TITOLO,
                "Chiedilo dalla barra, come «prenotami il tavolo per due alle 21»: Filo apre la pagina, la compila e preme i tasti. Il testo della pagina va ad Anthropic. Password, codici e carte no, e li scrivi solo tu. " +
                    "Prima di pagare, mandare, cancellare o accettare condizioni chiede sempre.",
                impostazioni.flusso(ACCESO).onEach { speso = servizi.archivio.spesa().di(RigaSpesa.DEI_SITI, Mese(System.currentTimeMillis()).inizio) }.map { if (it) "Acceso" else "Spento" },
                stato = { "Questo mese ha speso ${if (speso == 0L) "0 $" else dollari(speso)}." },
                menu = { servizi.modello.offerti.map { m -> VoceDiMenu("${spunta(m.id == impostazioni.leggi(MODELLO))}${m.nome}: ${costoDetto(m)}" + TEMPI_DI_UN_COMPITO[m.id]?.let { ", circa $it" }.orEmpty()) { impostazioni.scrivi(MODELLO, m.id) } } },
            ) { impostazioni.scrivi(ACCESO, !impostazioni.leggi(ACCESO)) },
            VoceDiPagina(
                Posto.COSA_VEDE_FILO, tetto,
                "Arrivato qui Filo si ferma e chiede se andare avanti. Un compito di solito prende dieci passi. In un sito, se esci da Filo continua per il tempo scelto, con una notifica, e poi ti aspetta.",
                combine(impostazioni.flusso(MISURA), impostazioni.flusso(FUORI)) { m, _ -> m.detta },
                stato = { "Se esci da Filo: ${impostazioni.leggi(FUORI).nome.lowercase()}." },
                menu = {
                    Misura.entries.map { m -> VoceDiMenu(spunta(m == impostazioni.leggi(MISURA)) + m.detta) { impostazioni.scrivi(MISURA, m) } } +
                        Fuori.entries.map { f -> VoceDiMenu("${spunta(f == impostazioni.leggi(FUORI))}Se esco: ${f.nome.lowercase()}") { impostazioni.scrivi(FUORI, f) } }
                },
            ) { impostazioni.scrivi(MISURA, Misura.entries[(impostazioni.leggi(MISURA).ordinal + 1) % Misura.entries.size]) },
        )
    }
}
