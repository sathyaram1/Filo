package red.filo.app.aree.browser

import java.util.WeakHashMap
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import red.filo.app.aree.browser.Pagina.Companion.GUIDA
import red.filo.app.comune.contratti.PaginaGuidata
import red.filo.app.comune.contratti.PagineGuidate
import red.filo.app.comune.contratti.SottoIlMessaggio

/** Le pagine del browser in mano a chi ci lavora da sé: niente di suo, solo la porta. */
internal class Guidate(private val pagine: Pagine) : PagineGuidate {
    private val gia = WeakHashMap<Pagina, Guidata>()
    private fun di(pagina: Pagina) = gia.getOrPut(pagina) { Guidata(pagina) }

    override fun davanti(): PaginaGuidata? {
        val pila = pagine.servizi.navigazione.pila.value.asReversed()
        val pagina = pila.firstOrNull { it.schermata == Browser.PAGINA }?.let { pagine.aperte.value[it.argomento] } ?: return null
        return pagina.takeIf { !it.incognito && eWeb(it.indirizzo) }?.let(::di)
    }

    override fun apri(indirizzo: String): PaginaGuidata? = if (eWeb(indirizzo)) di(pagine.apri(indirizzo)) else null
    override suspend fun ritrova(chiave: String): PaginaGuidata? = pagine.ritrova(chiave)?.also { it.prepara() }?.let(::di)
    override fun mostra(chiave: String) { if (pagine.inCima()?.chiave != chiave) pagine.servizi.navigazione.apri(Browser.PAGINA, chiave) }
}

private class Guidata(private val pagina: Pagina) : PaginaGuidata {
    override val chiave get() = pagina.chiave

    private fun adesso(come: Come, avvisi: List<Avviso>) = PaginaGuidata.Stato(
        come.indirizzo, come.titolo, come.quanto != null && come.errore == null, come.errore?.frase(), ferma = avvisi.any { it.ordine == Avviso.Ordine.DOMANDA && it.chi != GUIDA },
    )
    override val stato: StateFlow<PaginaGuidata.Stato> =
        combine(pagina.come, pagina.avvisi, ::adesso).stateIn(pagina.ambito, SharingStarted.Eagerly, adesso(pagina.come.value, pagina.avvisi.value))

    override suspend fun chiedePrima(): Boolean =
        !pagina.siPuoMandare && chiedePrima(pagina.pagine.servizi.impostazioni.leggi(Browser.LIVELLO), pagina.eDelicata, pagina.haUnaPassword(), pagina.incognito)

    override fun daMandare(testo: String): String = pagina.pagine.copertura.senzaSegreti(testo)
    override suspend fun corri(script: String): String? = pagina.chiedi(script)
    override fun vai(indirizzo: String) { if (eWeb(indirizzo)) pagina.vai(indirizzo) }
    override fun indietro(): Boolean = pagina.indietro()
    override fun prendi(alTocco: () -> Unit): () -> Unit = pagina.prendi(alTocco)

    override fun dici(cosa: SottoIlMessaggio?) {
        val testo = cosa?.testo ?: return pagina.togli(GUIDA)
        pagina.mostra(
            if (cosa.chiede) Avviso(GUIDA, Avviso.Ordine.DOMANDA, testo, di = "Filo", risposte = cosa.risposte, alVia = { cosa.risposte.lastOrNull()?.alTocco?.invoke() })
            // Una riga sola: il gesto che ferma è la riga stessa.
            else Avviso(GUIDA, Avviso.Ordine.DOMANDA, listOfNotNull(testo, cosa.risposte.firstOrNull()?.testo).joinToString(" · "), alTocco = cosa.risposte.firstOrNull()?.alTocco),
        )
    }
}
