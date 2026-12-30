package red.filo.app.aree.browser

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.painter.Painter
import androidx.core.content.edit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import red.filo.app.comune.Bozza
import red.filo.app.comune.Navigazione
import red.filo.app.comune.archivio.PaginaBreve
import red.filo.app.comune.componenti.ATratto
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Mossa
import red.filo.app.comune.contratti.Mossa.Accesa
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.RigaInPiu
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.comune.normalizza

/** Ciò che le pagine web mettono sopra la barra: dove andare, cosa cercare, e quelle già viste. */
internal class Mosse(private val pagine: Pagine) : FonteDiRicerca {
    override val nome = "pagine"
    private val servizi = pagine.servizi
    private val cercate by lazy { Cercate(servizi.archivio.pagine()) }
    private val memoria = servizi.contesto.getSharedPreferences("browser", Context.MODE_PRIVATE)

    @Volatile
    private var aMeta = emptyList<PaginaBreve>()

    @Volatile
    private var ultime = emptyList<PaginaBreve>()

    /** Fra le ultime trovate, quelle di cui si tiene solo il nome: una voce di ricerca non lo può dire. */
    @Volatile
    private var taciteTrovate = emptySet<Long>()

    /** Tenute pronte: le righe si fanno a ogni lettera, e non aspettano l'archivio. */
    suspend fun segui() = coroutineScope {
        launch { pagine.ricordo.aMeta.collect { aMeta = it } }
        launch { pagine.ricordo.ultime(ULTIME * 2).collect { ultime = it } }
        launch { cercate.impara() }
    }

    override suspend fun aggiorna(tabella: TabellaDiRicerca) {
        fun voce(chiave: String, testo: String, vararg parole: String) = VoceDiRicerca(
            nome, chiave, TipoDiVoce.IMPOSTAZIONE, testo, "Pagina di Filo",
            parole = (listOf(testo) + parole).map { Parola(it, Origine.NOME) }, apri = Apertura.Schermata(Navigazione.PAGINA_DI_FILO),
        )
        tabella.scrivi(
            nome,
            listOf(
                voce("link", "Filo apre i link", "browser", "browser predefinito", "link"),
                voce("blocco", "Blocca pubblicità e tracciamento", "pubblicità", "adblock", "tracciamento", "banner"),
                voce("livello", "Quanto Filo manda ai modelli", "privacy", "livello di privacy"),
                voce("richiudi", "Richiudi le pagine dopo", "schede", "chiudere le schede"),
            ),
        )
    }

    override suspend fun cerca(frase: String): List<VoceDiRicerca> {
        if (frase.length > FRASE_CHE_SI_CERCA) return emptyList()
        val meta = aMeta.mapTo(HashSet()) { it.id }
        val trovate = cercate.cerca(frase, meta)
        taciteTrovate = trovate.filter { it.delicata }.mapTo(HashSet()) { it.id }
        return trovate.map { p ->
            VoceDiRicerca(
                nome, "${p.id}", TipoDiVoce.PAGINA, p.titolo, if (p.id in meta) "${p.sito} · a metà" else p.sito,
                // L'indirizzo è ciò che si apre e si condivide dal menu.
                parole = listOf(Parola(p.titolo, Origine.NOME), Parola(p.indirizzo, Origine.NOME)), apri = Apertura.Schermata(Browser.PAGINA, "${p.id}"),
            )
        }
    }

    override fun menu(voce: VoceDiRicerca): Menu? {
        val id = voce.chiave.toLongOrNull() ?: return null
        return menuDi(id, voce.nome, voce.parole.last().testo, voce.sottotitolo, delicata = id in taciteTrovate)
    }

    /** Il menu di una pagina vista, dovunque la si trovi. [delicata]: di lei Filo tiene solo il nome, e lo dice. */
    fun menuDi(
        id: Long, titolo: String, indirizzo: String, sotto: String? = null, inPiu: List<VoceDiMenu> = emptyList(),
        delicata: Boolean = delicata(indirizzo) != null, togli: () -> Unit = { togli(id) },
    ) = Menu(
        titolo, (sotto ?: indirizzo) + if (delicata || chiedeSempre()) "\nSe chiedi di lei, partono solo il titolo e l'indirizzo" else "",
        listOf(VoceDiMenu("Apri") { servizi.navigazione.apri(Browser.PAGINA, "$id") }, VoceDiMenu("Condividi") { pagine.condividi(indirizzo) }) + inPiu,
        CosaTrascinabile(titolo, Allegato.File("$PAGINA_VISTA$id", pagine.copertura.nomeIntero(titolo, sitoDi(indirizzo)), "text/plain")),
        listOf(VoceDiMenu("Togli dal filo", togli)),
    )

    private fun chiedeSempre() = servizi.impostazioni.leggi(Browser.LIVELLO) == Livello.SEMPRE

    /** Ciò che di una pagina già vista parte con una domanda. Il sì che manca si dà dalla pagina aperta, e non da qui. */
    suspend fun testoDi(id: String): String? {
        val (riga) = pagine.ricordo.leggi(id.toLongOrNull() ?: return null) ?: return null
        val testo = when {
            riga.delicata || riga.testo.isBlank() -> "[Di questa pagina Filo non tiene il testo: qui ci sono solo il titolo e l'indirizzo. Se serve altro, l'utente può aprirla e chiedere da lì.]"
            chiedeSempre() -> "[L'utente vuole un sì prima di mandare il testo di una pagina: qui ci sono solo il titolo e l'indirizzo. Se serve altro, può aprirla e chiedere da lì.]"
            else -> riga.testo
        }
        return withContext(Dispatchers.Default) { pagine.copertura.comeParte(riga.titolo, riga.indirizzo, testo) }
    }

    private fun togli(id: Long) {
        pagine.ambito.launch { pagine.ricordo.togli(id)?.let(pagine::tolta) }
    }

    private fun davanti() = pagine.aperte.value.values.find { it.davanti && !it.incognito }

    override fun mosse(contenuto: Bozza.Contenuto): List<Mossa> {
        val testo = contenuto.testo.trim()
        val link = (contenuto.allegati.singleOrNull() as? Allegato.Link)?.takeIf { testo.isEmpty() && eWeb(it.indirizzo) }
        return when {
            link != null -> listOf(mossa("Apri", sitoDi(link.indirizzo), Segno.GLOBO) { pagine.apri(link.indirizzo) })
            contenuto.allegati.isNotEmpty() -> emptyList()
            testo.isEmpty() -> daVuota(davanti())
            else -> scrivendo(testo, davanti()) { pagine.apri(it) }
        }
    }

    /** Prima l'indirizzo da correggere, poi ciò che si era lasciato a metà, poi le ultime. Una pagina delicata non si nomina mai. */
    private fun daVuota(qui: Pagina?): List<Mossa> {
        val taciute = memoria.getStringSet(TACIUTE, null).orEmpty()
        val moduli = aMeta.filter { !it.delicata && it.id != qui?.id && "${it.id}" !in taciute }.take(MODULI)
        return listOfNotNull(
            qui?.takeIf { eWeb(it.indirizzo) }?.let { p ->
                mossa(p.indirizzo, "L'indirizzo di questa pagina", Segno.GLOBO, menu = Menu(p.nome, p.indirizzo, listOf(VoceDiMenu("Copia") { pagine.copia(p.indirizzo) }))) { servizi.bozza.scrivi(p.indirizzo) }
            },
        ) + moduli.map { p ->
            pagina(p, "${p.titolo} · a metà", listOf(VoceDiMenu("Non mostrarlo più") { memoria.edit { putStringSet(TACIUTE, memoria.getStringSet(TACIUTE, null).orEmpty() + "${p.id}") }; servizi.aree.risultati?.fuoco(true) }))
        } + listOfNotNull(
            pagine.aperte.value.values.lastOrNull { it.incognito }?.let { p -> mossa("Incognito aperto", null, Segno.GLOBO) { servizi.navigazione.apri(Browser.PAGINA, p.chiave) } },
        ) + if (qui == null) emptyList() else ultime.filter { !it.delicata && it.id != qui.id && moduli.none { m -> m.id == it.id } }.take(ULTIME).map { pagina(it, it.titolo) }
    }

    private fun pagina(p: PaginaBreve, testo: String, inPiu: List<VoceDiMenu> = emptyList()) =
        mossa(testo, p.sito, Segno.GLOBO, menu = menuDi(p.id, p.titolo, p.indirizzo, inPiu = inPiu, delicata = p.delicata)) { servizi.navigazione.apri(Browser.PAGINA, "${p.id}") }

    /** Dalla più vicina alla barra. [vai]: apre un indirizzo, dove dice chi chiama. */
    fun scrivendo(testo: String, qui: Pagina?, vai: (String) -> Unit): List<Mossa> {
        val dove = indirizzoScritto(testo)
        // Un indirizzo può essere lungo quanto vuole: solo una frase, oltre, non si cerca più.
        if (dove == null && testo.length > FRASE_CHE_SI_CERCA) return emptyList()
        val cerca = qui != null && dove == null && !sembraUnaDomanda(testo)
        // La frase non deve restare nella barra di tutti: lì sarebbe la traccia che l'incognito non lascia.
        val inIncognito = VoceDiMenu("Cerca in incognito") { servizi.bozza.prendiTutto(); pagine.apri(cercaSulWeb(testo), incognito = true) }.takeIf { pagine.incognitoSiPuo && qui?.incognito != true }
        val scritto = normalizza(testo)
        fun loDice(voce: String) = scritto.length >= 3 && normalizza(voce).let { v -> v.startsWith(scritto) || v.split(' ').any { it.startsWith(scritto) } }
        // «Avanti» scritto per intero è quello, e non una ricerca.
        fun comando(testo: String, fai: () -> Unit) = mossa(testo, null, Segno.FRECCIA, if (normalizza(testo) == scritto) Accesa.SEMPRE else Accesa.MAI, fai = fai)
        return listOfNotNull(
            mossa("Cerca sul web", null, Segno.LENTE, if (cerca) Accesa.SE_NIENT_ALTRO else Accesa.MAI, Menu("Cerca sul web", testo, listOfNotNull(inIncognito))) { vai(cercaSulWeb(testo)) },
            dove?.let { mossa("Vai a ${sitoDi(it)}", null, Segno.GLOBO, Accesa.SEMPRE) { vai(it) } },
        ) + qui?.comandi().orEmpty().filter { loDice(it.testo) }.map { comando(it.testo, it.alTocco) } +
            listOfNotNull(if (qui?.incognito != true && pagine.incognitoSiPuo && loDice("Incognito")) comando("Incognito") { pagine.apri("", incognito = true) } else null)
    }

    private fun mossa(testo: String, dettaglio: String?, segno: Segno, accesa: Accesa = Accesa.MAI, menu: Menu? = null, fai: () -> Unit) =
        Mossa(RigaInPiu(testo, dettaglio, menu, icona = { segno(segno) }) { fai() }, accesa)

    internal companion object {
        /** Con l'id: l'allegato di una pagina già vista. */
        const val PAGINA_VISTA = "filo-pagina://"
        private const val TACIUTE = "taciute"
        private const val MODULI = 3
        private const val ULTIME = 12
        private const val FRASE_CHE_SI_CERCA = 500
    }
}

/** I segni delle sue righe, a tratto su una griglia di 24. */
internal enum class Segno(val disegna: Path.() -> Unit) {
    GLOBO({
        moveTo(21f, 12f); cubicTo(21f, 24f, 3f, 24f, 3f, 12f); cubicTo(3f, 0f, 21f, 0f, 21f, 12f); close()
        moveTo(3f, 12f); lineTo(21f, 12f)
        moveTo(12f, 3f); cubicTo(17f, 8f, 17f, 16f, 12f, 21f); cubicTo(7f, 16f, 7f, 8f, 12f, 3f); close()
    }),
    LENTE({
        moveTo(17f, 10.5f); cubicTo(17f, 19.2f, 4f, 19.2f, 4f, 10.5f); cubicTo(4f, 1.8f, 17f, 1.8f, 17f, 10.5f); close()
        moveTo(15.3f, 15.3f); lineTo(20.5f, 20.5f)
    }),
    FILO({ moveTo(3f, 17f); cubicTo(8f, 5f, 12f, 5f, 12f, 12f); cubicTo(12f, 19f, 16f, 19f, 21f, 7f) }),
    FRECCIA({
        moveTo(5f, 12f); lineTo(19f, 12f)
        moveTo(13f, 6f); lineTo(19f, 12f); lineTo(13f, 18f)
    }),
}

@Composable
internal fun segno(quale: Segno): Painter {
    val colore = Tema.accento
    return remember(quale, colore) { ATratto(Path().apply(quale.disegna), colore) }
}
