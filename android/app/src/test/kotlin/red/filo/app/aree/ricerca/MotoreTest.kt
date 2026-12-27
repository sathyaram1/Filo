package red.filo.app.aree.ricerca

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class MotoreTest {
    @Test
    fun `sul telefono pieno esce primo ciò che si cerca, e Invio lo apre solo quando è sicuro`() {
        assertEquals("il telefono della prova", listOf(200, 500, 30), listOf(TelefonoInventato.app.size, TelefonoInventato.persone.size, TelefonoInventato.chat.size))
        assertTrue("pochi casi", CASI.size >= 60)
        val sbagliati = CASI.mapNotNull { caso ->
            val esito = TelefonoInventato.motore(*caso.scelte.toTypedArray(), nascoste = caso.nascoste).cerca(caso.lettere)
            val primo = esito.risultati.firstOrNull()
            val giusto = primo?.voce?.nome == caso.primo && (esito.accesa != null) == caso.apre
            if (giusto) null else "«${caso.lettere}»: atteso ${caso.primo}, Invio ${if (caso.apre) "apre" else "a Filo"}; " +
                "uscito Invio ${if (esito.accesa != null) "apre" else "a Filo"}, ${esito.risultati.take(4).map { "${it.voce.nome} ${it.legame} ${it.punti.toInt()}" }}"
        }
        println("Casi: ${CASI.size}, sbagliati: ${sbagliati.size}\n${sbagliati.joinToString("\n")}")
        assertTrue("sotto il 95%:\n${sbagliati.joinToString("\n")}", sbagliati.size <= CASI.size * 0.05)
    }

    @Test
    fun `ogni lettera risponde in meno di un decimo di secondo`() {
        val motore = TelefonoInventato.motore()
        val parole = CASI.map { it.lettere }
        // Il primo giro scalda la macchina virtuale: sul telefono la ricerca gira già compilata o quasi.
        repeat(2) { parole.forEach(motore::cerca) }
        // Un articolo incollato, e uno appena sotto la misura oltre la quale non si cerca più.
        val lunghi = listOf(30_000, 999).map { misura -> generateSequence { "avvisa Marco della riunione in stazione" }.take(1000).joinToString(" ").take(misura) }
        val tempi = (parole.flatMap { p -> (1..p.length).map { n -> p.take(n) } } + lunghi).map { lettere ->
            val inizio = System.nanoTime()
            motore.cerca(lettere)
            lettere to (System.nanoTime() - inizio) / 1e6
        }.sortedBy { it.second }
        val (lettere, peggiore) = tempi.last().let { it.first.take(60) to it.second }
        println("Lettere: ${tempi.size}, a metà classifica ${"%.2f".format(tempi[tempi.size / 2].second)} ms, la peggiore ${"%.2f".format(peggiore)} ms («$lettere»)")
        assertTrue("«$lettere» ci ha messo $peggiore ms", peggiore < 100)
    }
}
