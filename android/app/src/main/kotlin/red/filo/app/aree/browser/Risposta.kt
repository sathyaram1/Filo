package red.filo.app.aree.browser

import android.net.Uri
import java.io.File
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import red.filo.app.comune.Bozza
import red.filo.app.comune.Copertura
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.chi
import red.filo.app.comune.piena

/** Una domanda fatta su una pagina. [eventi]: ciò che ne è venuto, con [sotto] lo stato di ognuno. */
internal class Qui(val chiesto: String, val eventi: List<Evento> = emptyList(), val sotto: Map<Long, SottoIlMessaggio> = emptyMap(), val attesa: SottoIlMessaggio? = null) {
    val risposta get() = eventi.lastOrNull { it.cosa is CosaNelFilo.Risposta }?.cosa as? CosaNelFilo.Risposta
}

/** Il nome con cui una pagina sta fra le cose allegate: lo legge anche il modello. */
internal fun Copertura.nomeIntero(titolo: String, di: String) = listOf(senzaSegreti(titolo.replace('\n', ' ').trim()), di).filter { it.isNotEmpty() }.distinct().joinToString(" · ")

/** «Chiedi su questa pagina»: il suo testo parte solo da qui, solo con una domanda, e dopo un sì dove la pagina è delicata. */
internal class SullaPagina(private val pagine: Pagine) {
    private val servizi = pagine.servizi
    private var preparo: Job? = null

    fun chiedi(pagina: Pagina, bozza: Bozza) {
        if (preparo?.isActive == true || !bozza.contenuto.value.piena) return
        preparo = pagina.ambito.launch {
            // Il sì e il testo sono di questa pagina: se intanto il sito ne ha aperta un'altra non valgono più.
            val dove = pagina.indirizzo
            val vuoleIlSi = chiedePrima(servizi.impostazioni.leggi(Browser.LIVELLO), pagina.eDelicata, pagina.haUnaPassword(), pagina.incognito)
            if (pagina.indirizzo != dove) return@launch
            if (vuoleIlSi && !pagina.siPuoMandare) {
                if (pagina.domanda(MANDA, "Per rispondere mando il testo di questa pagina al modello", listOf("Manda", "No")) != 0 || pagina.indirizzo != dove) return@launch
                pagina.siPuoMandare = true
            }
            val testo = if (pagina.come.value.errore == null) pagina.testoDiAdesso()?.takeIf { it.isNotBlank() } else null
            if (pagina.indirizzo != dove) return@launch
            if (testo == null) return@launch pagina.mostra(
                Avviso(MANDA, Avviso.Ordine.AVVISO, "Non riesco a leggere questa pagina · Chiedi lo stesso") { pagina.togli(MANDA); pagina.ambito.launch { manda(pagina, bozza, null) } },
            )
            if (testo.length > TESTO_MASSIMO) {
                val parte = pagina.stato.lettere.takeIf { it > TESTO_MASSIMO }?.let { ", circa il ${(TESTO_MASSIMO * 100L / it).coerceAtLeast(1)}%" }.orEmpty()
                pagina.mostra(Avviso(MANDA, Avviso.Ordine.AVVISO, "La pagina è molto lunga: leggo solo l'inizio$parte"))
            }
            val com = pagina.come.value
            val parte = withContext(Dispatchers.Default) { pagine.copertura.comeParte(com.titolo, if (eWeb(com.indirizzo)) com.indirizzo else com.diChiE, testo.take(TESTO_MASSIMO)) }
            if (pagina.indirizzo == dove) manda(pagina, bozza, parte, unaVolta = vuoleIlSi)
        }
    }

    /** [unaVolta]: il sì valeva per questa domanda, e il testo non resta. */
    private suspend fun manda(pagina: Pagina, bozza: Bozza, testo: String?, unaVolta: Boolean = false) {
        pagina.chiudiLaRisposta()
        if (pagina.incognito) return senzaTracce(pagina, bozza, testo)
        val domande = servizi.aree.domande ?: return pagina.mostra(Avviso(MANDA, Avviso.Ordine.AVVISO, ErroreModello.ALTRO.frase))
        val file = testo?.let { tieni(it, pagine.copertura.nomeIntero(pagina.come.value.titolo, pagina.come.value.diChiE), unaVolta) }
        val prima = servizi.filo.flusso(1).first().lastOrNull()?.id ?: -1
        val contenuto = bozza.prendi()
        if (contenuto.vuoto) return
        pagina.risposta.value = Qui(contenuto.testo)
        servizi.ambito.launch { domande.manda(contenuto.copy(allegati = contenuto.allegati + listOfNotNull(file))) }
        fun CosaNelFilo.eQuesta() = this is CosaNelFilo.Domanda && if (file != null) allegati.any { it.chi == file.chi } else this.testo == contenuto.testo
        pagina.seguo = pagina.ambito.launch {
            combine(servizi.filo.flusso(ULTIMI), domande.stati) { eventi, stati ->
                val domanda = eventi.lastOrNull { it.id > prima && it.cosa.eQuesta() }?.id ?: return@combine null
                val suoi = eventi.filter { e -> e.cosa.let { it is CosaNelFilo.Risposta && it.domanda == domanda || it is CosaNelFilo.Azione && it.domanda == domanda } }
                Qui(contenuto.testo, suoi, stati, stati[domanda])
            }.collect { if (it != null) pagina.risposta.value = it }
        }
    }

    /** Il testo sta fra gli argomenti tenuti da Filo: la domanda aspetta la rete, si riapre dal filo e si toglie con lui. */
    private suspend fun tieni(testo: String, nome: String, unaVolta: Boolean): Allegato.File = withContext(Dispatchers.IO) {
        val file = File(pagine.contesto.filesDir, "allegati/${UUID.randomUUID()}").also { it.parentFile?.mkdirs(); it.writeText(testo) }
        Allegato.File(Uri.fromFile(file).toString(), nome, "text/plain", file.length(), unaVolta = unaVolta)
    }

    /** In incognito la domanda e la risposta stanno solo nella pagina, e spariscono con lei. */
    private suspend fun senzaTracce(pagina: Pagina, bozza: Bozza, testo: String?) {
        val contenuto = bozza.prendi()
        if (contenuto.vuoto) return
        val allegati = contenuto.allegati + listOfNotNull(testo?.let(Allegato::Testo))
        pagina.risposta.value = Qui(contenuto.testo)
        pagina.seguo = pagina.ambito.launch {
            var detto = ""
            fun mostra(finita: Boolean, errore: ErroreModello? = null) {
                pagina.risposta.value = Qui(contenuto.testo, listOf(Evento(0, 0, CosaNelFilo.Risposta(detto, finita, errore, haLetto = true))))
            }
            servizi.modello.chiedi(Richiesta(pagina.conversazione + Messaggio.DellUtente(contenuto.testo, allegati), ISTRUZIONI)).collect { pezzo ->
                when (pezzo) {
                    is Pezzo.Testo -> { detto += pezzo.testo; mostra(finita = false) }
                    is Pezzo.Errore -> {
                        mostra(finita = true, errore = pezzo.causa)
                        if (detto.isEmpty() && bozza.contenuto.value.vuoto) bozza.scrivi(contenuto.testo)
                    }
                    is Pezzo.Fine -> mostra(finita = true)
                    is Pezzo.VuoleAzione -> Unit
                }
            }
            if (detto.isNotEmpty()) pagina.conversazione += listOf(Messaggio.DellUtente(contenuto.testo), Messaggio.DiFilo(detto))
        }
    }

    /** Porta la pagina al punto da cui viene la risposta. */
    fun mostraDove(pagina: Pagina) {
        val detto = pagina.risposta.value?.risposta?.testo ?: return
        pagina.ambito.launch {
            val testo = pagina.testoDiAdesso().orEmpty()
            val passaggio = withContext(Dispatchers.Default) { inComune(detto, testo) }
            if (passaggio != null) pagina.evidenzia(passaggio) else pagina.mostra(Avviso(MANDA, Avviso.Ordine.AVVISO, "Non trovo nella pagina il punto da cui viene"))
        }
    }

    private companion object {
        const val MANDA = "manda"
        const val ULTIMI = 40
        const val ISTRUZIONI = "Sei Filo, e l'utente ti chiede della pagina web che sta leggendo. Rispondi in italiano semplice e corto, senza titoli né introduzioni. Se non sei sicuro dillo."
    }
}
