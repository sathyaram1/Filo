package red.filo.app.aree.browser

import android.app.Activity
import android.app.Application
import android.os.Bundle
import android.util.Log
import java.util.WeakHashMap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import red.filo.app.comune.Area
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.VoceDiPagina.Posto
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.PagineGuidate
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.VoceDiMenu

/** Dopo quanto si richiude una pagina che non si guarda. Il nome del valore si salva. */
enum class Richiudi(val nome: String, val millis: Long?) {
    MEZZORA("30 minuti", 30 * 60_000L),
    UN_ORA("Un'ora", 3_600_000L),
    UN_GIORNO("Un giorno", 24 * 3_600_000L),
    MAI("Mai", null),
}

/** Le pagine web senza schede (6.19). */
object Browser : Area {
    override val nome = "browser"

    val RICHIUDI = Impostazione.scelta("browser.richiudi", Richiudi.MEZZORA)
    val BLOCCA = Impostazione.siNo("browser.blocca", true)

    /** Lo stesso di partenza del PC. Banche, sanità, password e incognito chiedono comunque: vedi [chiedePrima]. */
    val LIVELLO = Impostazione.scelta("browser.livello", Livello.ANTICIPO)
    override val impostazioni = listOf(RICHIUDI, BLOCCA, LIVELLO)

    /** L'argomento è [Pagina.chiave]. */
    const val PAGINA = "pagina"

    /** L'argomento è il giorno, `AAAA-MM-GG`. */
    const val GIORNO = "pagine_viste"

    internal class Pezzi(servizi: Servizi) {
        val pagine = Pagine(servizi)
        val mosse = Mosse(pagine)
        val sullaPagina = SullaPagina(pagine)
        val guidate = Guidate(pagine)

        /** Cresce a ogni ritorno in Filo: chi apre i link si cambia anche dalle impostazioni del telefono. */
        val ritorni = MutableStateFlow(0)
    }

    private val pezzi = WeakHashMap<Servizi, Pezzi>()
    internal fun di(servizi: Servizi): Pezzi = synchronized(pezzi) { pezzi.getOrPut(servizi) { Pezzi(servizi) } }

    /** Da qualunque filo di Android arrivi. */
    fun apri(servizi: Servizi, indirizzo: String) {
        val pagine = di(servizi).pagine
        pagine.ambito.launch { pagine.apri(indirizzo) }
    }

    override fun apriIlLink(servizi: Servizi, indirizzo: String): Boolean = eWeb(indirizzo).also { if (it) apri(servizi, indirizzo) }

    override suspend fun testoDi(servizi: Servizi, indirizzo: String): String? =
        if (indirizzo.startsWith(Mosse.PAGINA_VISTA)) di(servizi).mosse.testoDi(indirizzo.removePrefix(Mosse.PAGINA_VISTA)) else null

    override fun avvia(servizi: Servizi) {
        val p = di(servizi)
        (servizi.contesto.applicationContext as? Application)?.registerActivityLifecycleCallbacks(Ritorni(p.ritorni))
        p.pagine.ambito.launch { p.pagine.avvia(); p.pagine.scarichi.avvia() }
        servizi.sempre("Le pagine nel filo", p.pagine.ricordo::seguiIlFilo)
        servizi.sempre("La ricerca delle pagine", p.mosse::segui)
    }

    private class Ritorni(private val conta: MutableStateFlow<Int>) : Application.ActivityLifecycleCallbacks {
        override fun onActivityResumed(attivita: Activity) = conta.update { it + 1 }
        override fun onActivityCreated(attivita: Activity, stato: Bundle?) = Unit
        override fun onActivityStarted(attivita: Activity) = Unit
        override fun onActivityPaused(attivita: Activity) = Unit
        override fun onActivityStopped(attivita: Activity) = Unit
        override fun onActivitySaveInstanceState(attivita: Activity, stato: Bundle) = Unit
        override fun onActivityDestroyed(attivita: Activity) = Unit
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

    override fun pagineGuidate(servizi: Servizi): PagineGuidate = di(servizi).guidate
    override fun fonti(servizi: Servizi): List<FonteDiRicerca> = listOf(di(servizi).mosse)
    override fun azioni(servizi: Servizi): List<Azione> = listOf(ApriScaricato { di(servizi).pagine })

    override fun schermate(servizi: Servizi) = listOf(
        Schermata(PAGINA, finoAiBordi = true) { chiave -> SchermataPagina(di(servizi), chiave.orEmpty()) },
        Schermata(GIORNO) { giorno -> SchermataGiorno(di(servizi), giorno.orEmpty()) },
    )

    private fun apreILink(servizi: Servizi) = servizi.permessi.stato(Permesso.LINK) == StatoPermesso.DATO

    private suspend fun chiediILink(servizi: Servizi) {
        servizi.permessi.chiedi(Permesso.LINK)
        di(servizi).ritorni.update { it + 1 }
    }

    override fun proposte(servizi: Servizi): List<FonteDiProposte> = listOf(
        object : FonteDiProposte {
            override val proposte: Flow<List<Proposta>> = combine(servizi.bozza.contenuto, di(servizi).pagine.tolta, di(servizi).ritorni) { barra, tolta, _ ->
                val link = barra.allegati.firstNotNullOfOrNull { a -> (a as? Allegato.Link)?.indirizzo?.takeIf(::eWeb) }
                listOfNotNull(
                    tolta?.let { rimetti(servizi) },
                    link?.takeIf { !apreILink(servizi) }?.let {
                        // Il link nella chiave: un no vale per questa volta, e il secondo chiude.
                        Proposta(
                            "link_${it.hashCode()}", "browser_link", "Aprire sempre qui i link?", "I link toccati nelle altre app si aprono in Filo, e si ritrovano scrivendo una loro parola. Il browser di prima resta nel telefono.",
                            Proposta.Ordine.PER_TE, nellaBarra = true,
                        ) { chiediILink(servizi) }
                    },
                )
            }
        },
    )

    private fun rimetti(servizi: Servizi): Proposta {
        val pagine = di(servizi).pagine
        return Proposta("pagina_tolta", "pagina_tolta", "Pagina tolta · Rimetti", "Torna col suo testo, al suo posto.", Proposta.Ordine.ADESSO, nellaBarra = true, alVia = { pagine.tolta.value = null }) { pagine.rimetti() }
    }

    override fun vociDiPagina(servizi: Servizi): List<VoceDiPagina> {
        val impostazioni = servizi.impostazioni
        val p = di(servizi)
        val siti = p.pagine.siti
        return listOf(
            VoceDiPagina(
                Posto.CASA, "Filo apre i link", "I link toccati nelle altre app si aprono in Filo. Lo decide Android, che te lo chiede: il browser di prima resta nel telefono con le sue pagine.",
                p.ritorni.map { if (apreILink(servizi)) "Acceso" else "Spento" },
            ) { chiediILink(servizi) },
            VoceDiPagina(
                Posto.COSA_VEDE_FILO, "Blocca pubblicità e tracciamento",
                "Ferma le richieste ai siti che fanno pubblicità o seguono ciò che guardi, con le stesse liste pubbliche del PC. Se un sito si rompe, tieni premuta la barra e tocca «Lascia passare la pubblicità qui».",
                combine(impostazioni.flusso(BLOCCA), siti.cambi) { acceso, _ ->
                    val quanti = siti.conPubblicita().size
                    when { !acceso -> "Spento"; quanti == 0 -> "Acceso"; quanti == 1 -> "Acceso, tranne su un sito"; else -> "Acceso, tranne su $quanti siti" }
                },
                stato = { siti.conPubblicita().takeIf { it.isNotEmpty() }?.sorted()?.joinToString(prefix = "Passa su: ") },
                menu = { siti.conPubblicita().sorted().map { sito -> VoceDiMenu("Ferma su $sito") { siti.lasciaPassare(sito, false) } } },
            ) { impostazioni.scrivi(BLOCCA, !impostazioni.leggi(BLOCCA)) },
            scelta(
                servizi, LIVELLO, Livello.entries, Livello::nome, Posto.COSA_VEDE_FILO, "Quanto Filo manda ai modelli",
                "Il testo di una pagina parte solo quando chiedi qualcosa su di lei. «${Livello.ANTICIPO.nome}»: parte subito. «${Livello.DELICATE.nome}»: su posta ed enti pubblici chiede prima. «${Livello.SEMPRE.nome}»: chiede su ogni pagina. " +
                    "Su banche, sanità, pagine con una password e in incognito chiede sempre. Password, codici di accesso e numeri di carta non partono mai.",
            ),
            scelta(
                servizi, RICHIUDI, Richiudi.entries, Richiudi::nome, Posto.CASA, "Richiudi le pagine dopo",
                "Una pagina che non guardi più smette di occupare memoria, e si riapre allo stesso punto scrivendo una sua parola. Una con testo non inviato, o che suona, resta com'è.",
            ),
        )
    }

    /** Il tocco passa al valore dopo; la pressione lunga li mostra tutti. */
    private fun <T : Enum<T>> scelta(servizi: Servizi, quale: Impostazione<T>, valori: List<T>, nome: (T) -> String, posto: Posto, testo: String, spiegazione: String) = VoceDiPagina(
        posto, testo, spiegazione, servizi.impostazioni.flusso(quale).map(nome),
        menu = { valori.filter { it != servizi.impostazioni.leggi(quale) }.map { v -> VoceDiMenu(nome(v)) { servizi.impostazioni.scrivi(quale, v) } } },
    ) { servizi.impostazioni.scrivi(quale, valori[(valori.indexOf(servizi.impostazioni.leggi(quale)) + 1) % valori.size]) }
}
