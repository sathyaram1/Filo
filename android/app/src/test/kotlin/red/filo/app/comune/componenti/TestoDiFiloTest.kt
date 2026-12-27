package red.filo.app.comune.componenti

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import org.junit.Assert.assertEquals
import org.junit.Test

/** Ciò che scrive il modello, letto come sul PC. I casi sono quelli di tests/unit/filoMarkdown.test.mjs. */
class TestoDiFiloTest {
    private fun link(testo: String) = leggi(testo).tocchi.filterIsInstance<Tocco.Link>().map { it.indirizzo }

    private fun pezzi(testo: String, come: (androidx.compose.ui.text.SpanStyle) -> Boolean) =
        leggi(testo).colorato(Color.Black, cresce = false).let { t -> t.spanStyles.filter { come(it.item) }.map { t.text.substring(it.start, it.end) } }

    @Test
    fun `i segni si leggono e non si vedono`() {
        val casi = mapOf(
            "Sono **Tre** euro" to "Sono Tre euro",
            "Sono *tre* euro, non 2*3*4 né 5 * 6 * 7" to "Sono tre euro, non 2*3*4 né 5 * 6 * 7",
            "scrivi `**così**` e basta" to "scrivi **così** e basta",
            "# Titolo\n- uno\n* **due**\n1. tre" to "Titolo\n• uno\n• due\n1. tre",
            "```js\n- a *b*\n```\ndopo" to "- a *b*\ndopo",
            "Scrivi:\n```git status```\ne poi *leggi*" to "Scrivi:\ngit status\ne poi leggi",
            "```git pull``` prende, ```git push``` manda" to "git pull prende, git push manda",
            "**[qui](https://esempio.it)**" to "qui",
            "[**qui**](https://esempio.it), e [là](a)" to "qui, e là",
            "Un asterisco * solo, una [quadra] e {una graffa}" to "Un asterisco * solo, una [quadra] e {una graffa}",
            "" to "",
            "\n\nciao\n" to "\n\nciao\n",
        )
        for ((scritto, letto) in casi) assertEquals(letto, senzaSegni(scritto))
        assertEquals(listOf("Tre", "Titolo"), pezzi("**Tre**\n## Titolo") { it.fontWeight == FontWeight.SemiBold })
        assertEquals("il corsivo è solo delle spiegazioni", listOf("rete"), pezzi("*enfasi* e {{rete|cosa collega}}") { it.fontStyle == FontStyle.Italic })
    }

    @Test
    fun `un indirizzo finisce dove finisce, e si apre solo se è del web o della posta`() {
        val casi = mapOf(
            "Vedi https://esempio.it/a, poi (https://esempio.it/b_(c)). Fine" to listOf("https://esempio.it/a", "https://esempio.it/b_(c)"),
            "**https://esempio.it/x**" to listOf("https://esempio.it/x"),
            "[a](https://esempio.it/w_(x)) [b](mailto:a@esempio.it)" to listOf("https://esempio.it/w_(x)", "mailto:a@esempio.it"),
            "[a](intent:#Intent;end) [b](file:///x) [c](javascript:x) [d](/su) [e](filo://dati)" to emptyList(),
            "`https://esempio.it`" to emptyList(),
        )
        for ((scritto, attesi) in casi) assertEquals(scritto, attesi, link(scritto))
        assertEquals("Vedi https://esempio.it/a, poi", senzaSegni("Vedi https://esempio.it/a, poi"))
    }

    @Test
    fun `una spiegazione dentro l'altra si legge senza graffe, e una che sta arrivando non le mostra`() {
        val sola = leggi("Hai finito i {{crediti|Ciò che {{resta|avanza}} da *spendere*}}.")
        assertEquals("Hai finito i crediti.", sola.testo)
        assertEquals(listOf(Tocco.Spiegazione(13, 20, "crediti", "Ciò che resta da spendere")), sola.tocchi)
        for (meta in listOf("i {{crediti|Ciò", "i {{crediti|")) assertEquals("i crediti", senzaSegni(meta))
        assertEquals("i crediti…", leggi("i {{crediti|Ciò").colorato(Color.Black, cresce = true).text)
    }

    private val farmaci = "Attenzione:\n\n| Farmaco | Effetto |\n|:---|---:|\n| {{FANS|Gli a\\|b}} | **irrita** `a|b` |\n| [Altro](https://esempio.it/x) | |\n\nChiedi al medico."

    @Test
    fun `una tabella e un codice stanno in un blocco loro, con le stanghette al posto giusto`() {
        val tabella = Blocco.Tabella(listOf("Farmaco", "Effetto"), listOf(listOf("{{FANS|Gli a|b}}", "**irrita** `a|b`"), listOf("[Altro](https://esempio.it/x)", "")))
        assertEquals(listOf(Blocco.Frasi("Attenzione:"), tabella, Blocco.Frasi("Chiedi al medico.")), blocchi(farmaci))
        assertEquals(listOf(Blocco.Codice("| a | b |\n|---|---|")), blocchi("```\n| a | b |\n|---|---|\n```"))
        assertEquals("una stanghetta sola non è una tabella", 1, blocchi("a | b\nc | d\n---").size)
        assertEquals(listOf(Blocco.Codice("val x = 1")), blocchi("```kotlin\nval x = 1", cresce = true))
        assertEquals(listOf(Blocco.Frasi("Scrivi:"), Blocco.Codice("git status"), Blocco.Frasi("e poi leggi")), blocchi("Scrivi:\n```git status```\ne poi leggi"))
    }

    @Test
    fun `una tabella che sta arrivando non mostra mai stanghette`() {
        for (fin in farmaci.indexOf('|') + 1..farmaci.length) {
            val frasi = blocchi(farmaci.take(fin), cresce = true).filterIsInstance<Blocco.Frasi>()
            assertEquals(farmaci.take(fin), emptyList<Blocco>(), frasi.filter { '|' in it.testo })
        }
    }

    @Test
    fun `copiata, una tabella si legge riga per riga, un link tiene l'indirizzo e il codice i suoi a capo`() {
        assertEquals("Attenzione:\nFarmaco: FANS, Effetto: irrita a|b\nFarmaco: Altro (https://esempio.it/x)\nChiedi al medico.", testoDaCopiare(farmaci))
        assertEquals("vedi https://esempio.it e scrivi (a@esempio.it)", testoDaCopiare("vedi https://esempio.it e [scrivi](mailto:a@esempio.it)"))
        assertEquals("Così:\nif (**x**) {\n    y\n}", testoDaCopiare("**Così**:\n```c\nif (**x**) {\n    y\n}\n```"))
    }

    @Test
    fun `un testo lunghissimo o storto non ferma niente`() {
        for (pezzo in listOf("[", "{{", "{{a|", "**", "*a ", "a`", "```", "```a", "(", "https://a(")) assertEquals(true, senzaSegni(pezzo.repeat(3_000)).isNotEmpty())
        val lunga = "a".repeat(50_000)
        assertEquals(lunga, senzaSegni("{{x|y}}$lunga").drop(1))
        assertEquals(listOf("https://esempio.it/$lunga"), link("[z](https://esempio.it/$lunga)"))
    }
}
