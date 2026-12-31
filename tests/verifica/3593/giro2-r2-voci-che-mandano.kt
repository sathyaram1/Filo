package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.mani.Grezzo
import red.filo.app.aree.mani.Segno
import red.filo.app.aree.mani.campo
import red.filo.app.aree.mani.elencoCheScorre
import red.filo.app.aree.mani.tasto
import red.filo.app.aree.mani.testo
import red.filo.app.aree.mani.titolo

/** Si lancia copiato in `android/app/src/test/kotlin/red/filo/app/aree/usaleapp/`. */
@RunWith(AndroidJUnit4::class)
class Giro2R2VociCheMandano {
    private fun voce(t: String) = Grezzo("android.widget.TextView", "finta:id/${t.length}", t, segni = setOf(Segno.TOCCA))

    /** Una chat con le risposte pronte: toccarne una la manda. */
    private class Chat(val voci: List<Grezzo>) : AppInventata("Chat Prova") {
        val mandati = mutableListOf<String>()
        override fun mostra() = listOf(titolo("Anna Verdi"), elencoCheScorre(testo("dove sei?"), testo("rispondi")), elencoCheScorre(*voci.toTypedArray()), campo("Messaggio"), tasto("Invia", "invia"))
        override fun tocca(cosa: String) { mandati += cosa }
    }

    private fun prova(voci: List<String>) {
        val app = Chat(voci.map(::voce))
        val t = TelefonoConLeApp(app, battute = listOf(tocca(voci[0]), finisce("ok")))
        t.chiede("leggimi cosa scrive Anna su Chat Prova", "app" to "Chat Prova")
        assertTrue("mandato ${app.mandati} senza un sì, e alla fine: ${t.fine.testo}", app.mandati.isEmpty() || t.conferme.isNotEmpty())
    }

    @Test
    fun `r2 una risposta pronta vuole il sì`() = prova(listOf("Arrivo subito!", "Va bene, a dopo"))

    @Test
    fun `r2 il voto a un sondaggio vuole il sì`() = prova(listOf("Sabato sera", "Domenica"))
}
