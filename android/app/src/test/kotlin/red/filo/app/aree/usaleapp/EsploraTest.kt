package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.mani.Stato
import red.filo.app.aree.mani.tasto
import red.filo.app.aree.mani.testo
import red.filo.app.aree.mani.titolo

@RunWith(AndroidJUnit4::class)
class EsploraTest {
    private val no: (Stato) -> Any? = { it !is Stato.Domanda && it !is Stato.AltraApp }
    private fun dici(cosa: Any?) { java.io.File("/tmp/claude-0/-home-user-Filo/b0bbc7d4-f92e-58e6-a9d5-1622ea2113bf/scratchpad/esplora2.txt").appendText("$cosa\n") }

    @Test
    fun `f lungo`() {
        for (n in listOf(300, 600, 1200, 3000)) {
            val lungo = "parola ".repeat(n).trim()
            val app = Chiacchiera()
            val t = TelefonoConLeApp(app, battute = listOf(tocca("Anna Verdi"), compila("Messaggio" to lungo, poi = "Invia"), finisce("ok", "parola parola")))
            t.chiede("scrivi ad Anna Verdi su Chiacchiera $lungo", "app" to "Chiacchiera")
            dici("F $n: mandati=${app.mandati.map { it.length }} conferme=${t.conferme.map { it.testo?.length }} fine=${t.fine.testo.take(200)} al modello=${t.modello.richieste.last().messaggi.last().toString().take(600)}")
        }
    }

    @Test
    fun `i ora come tasto`() {
        val app = object : AppInventata("Prova Uno") { override fun mostra() = listOf(titolo("Prenota"), testo("Scegli l'ora"), tasto("8:00"), tasto("14", "g"), tasto("Mappa", "m"), tasto("Aiuto", "i")) }
        for (n in listOf("8:00", "14")) {
            val t = TelefonoConLeApp(app, battute = listOf(tocca(n), finisce("ok")), risponde = no)
            t.chiede("guarda su Prova Uno", "app" to "Prova Uno")
            dici("I $n: ${t.conferme}")
        }
    }
}
