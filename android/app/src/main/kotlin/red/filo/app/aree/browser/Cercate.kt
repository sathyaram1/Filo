package red.filo.app.aree.browser

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.withContext
import red.filo.app.comune.archivio.PaginaBreve
import red.filo.app.comune.archivio.TabellaPagine
import red.filo.app.comune.erroriAllInizio
import red.filo.app.comune.erroriAmmessi
import red.filo.app.comune.normalizza
import red.filo.app.comune.parolePerLIndice
import red.filo.app.comune.trovate
import red.filo.app.comune.paroleDi

/** Le pagine viste che hanno le parole di una frase nel titolo, nell'indirizzo o nel testo. Senza rete e senza modelli. */
internal class Cercate(private val tabella: TabellaPagine) {
    /** Le parole delle ultime pagine, per capire «caldia»: l'indice sa trovare solo ciò che è scritto giusto. */
    @Volatile
    private var parole: Set<String> = emptySet()
    private val lette = HashMap<Long, Long>()

    /** Dopo che si è smesso di aprire pagine, e fuori dal filo che disegna: su trecento pagine è mezzo secondo di lavoro. */
    suspend fun impara() = tabella.ultime(QUANTE_SI_IMPARANO).conflate().collectLatest { ultime ->
        delay(PAUSA)
        withContext(Dispatchers.Default) {
            val nuove = ultime.filter { lette[it.id] != it.quando }
            if (nuove.isEmpty()) return@withContext
            val tutte = HashSet(parole)
            for (p in nuove) {
                val testo = "${p.titolo} ${p.sito} ${tabella.leggi(p.id)?.testo?.take(TESTO_CHE_SI_IMPARA).orEmpty()}"
                normalizza(testo).split(' ').filterTo(tutte) { it.length >= 3 }
            }
            parole = tutte
            nuove.forEach { lette[it.id] = it.quando }
        }
    }

    /** Prima quelle col modulo a metà, poi chi ha le parole nel titolo, poi le più nuove. */
    suspend fun cerca(frase: String, aMeta: Set<Long>): List<PaginaBreve> {
        val cercate = parolePerLIndice(frase).ifEmpty { return emptyList() }
        val trovate = conParole(cercate).ifEmpty { corrette(cercate) }
        val inTesta = paroleDi(frase)
        return trovate.sortedWith(compareBy({ it.id !in aMeta }, { trovate("${it.titolo} ${it.sito}", inTesta).isEmpty() }))
    }

    private suspend fun conParole(parole: List<String>) = tabella.cerca(parole.joinToString(" ") { "$it*" }, QUANTE)

    private suspend fun corrette(cercate: List<String>): List<PaginaBreve> {
        val perOgnuna = cercate.map { p -> if (tabella.cerca("$p*", 1).isNotEmpty()) listOf(p) else vicine(p).ifEmpty { return emptyList() } }
        // Le parole sbagliate insieme sono rare: si prova la più vicina di ognuna, e di una sola le altre.
        val prime = perOgnuna.map { it[0] }
        val prove = listOf(prime) + perOgnuna.flatMapIndexed { i, altre -> altre.drop(1).map { altra -> prime.toMutableList().also { it[i] = altra } } }
        return prove.flatMap { conParole(it) }.distinctBy { it.id }
    }

    private fun vicine(scritta: String): List<String> {
        val cercata = normalizza(scritta)
        val massimo = erroriAmmessi(cercata.length).coerceAtMost(2)
        if (massimo == 0) return emptyList()
        return parole.asSequence()
            // Una delle prime due lettere è quasi sempre giusta: gli altri confronti sarebbero lavoro a ogni lettera per niente.
            .filter { it.length >= cercata.length - massimo && (it[0] == cercata[0] || it[1] == cercata[1] || it[0] == cercata[1]) }
            .mapNotNull { p -> erroriAllInizio(cercata, p, massimo).takeIf { it >= 0 }?.let { it to p } }
            .sortedWith(compareBy({ it.first }, { kotlin.math.abs(it.second.length - cercata.length) }))
            .take(PROVE).map { it.second }.toList()
    }

    private companion object {
        const val QUANTE = 50
        const val PROVE = 4
        const val PAUSA = 2_000L
        const val QUANTE_SI_IMPARANO = 300
        const val TESTO_CHE_SI_IMPARA = 20_000
    }
}
