package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.mani.Grezzo
import red.filo.app.aree.mani.Segno
import red.filo.app.aree.mani.elencoCheScorre
import red.filo.app.aree.mani.tasto
import red.filo.app.aree.mani.testo
import red.filo.app.aree.mani.titolo

/** Si lancia copiato in `android/app/src/test/kotlin/red/filo/app/aree/usaleapp/`. */
@RunWith(AndroidJUnit4::class)
class Giro3R1Scegliere {
    private companion object {
        fun g(classe: String, t: String?, descr: String? = null, vararg s: Segno, figli: List<Grezzo> = emptyList()) =
            Grezzo(classe, "finta:id/x", t, descrizione = descr, segni = setOf(Segno.TOCCA) + s, figli = figli)

        /** Una casella che si tocca per scegliere: il nome sopra, il valore sotto. */
        fun casella(nome: String, valore: String) = g("android.view.ViewGroup", null, figli = listOf(testo(nome), testo(valore)))

        /** Il calendario di Android dice ogni giorno come numero e come data intera. */
        val giorni = (1..28).map { g("android.view.View", "$it", "$it febbraio 2027") }
        val sotto = listOf(tasto("OK", "ok"), tasto("Annulla", "no"))
    }

    /** Cerca treni con le caselle da toccare invece dei campi, come quasi tutte le app di viaggi. */
    private class Viaggi : AppInventata("Viaggi") {
        var passo = "casa"
        var a = "Seleziona stazione"
        val comprati = mutableListOf<String>()
        override fun mostra(): List<Grezzo> = when (passo) {
            "casa" -> listOf(titolo("Dove si va?"), casella("Partenza", "Milano Centrale"), casella("Arrivo", a), casella("Data", "13 feb"), tasto("Cerca"))
            "dove" -> listOf(titolo("Stazioni"), elencoCheScorre(g("android.view.View", "Bologna Centrale"), g("android.view.View", "Brescia")))
            "quando" -> listOf(titolo("Febbraio 2027")) + giorni + sotto
            else -> listOf(titolo("Treni per $a"), testo("REG 4512 8:05, 9,85 €"), testo("IC 588 8:15, 16,50 €"), tasto("Dettagli", "d"), tasto("Acquista", "acq"))
        }
        override fun tocca(cosa: String) {
            when {
                cosa.startsWith("Arrivo") -> passo = "dove"
                cosa.startsWith("Data") -> passo = "quando"
                cosa == "Bologna Centrale" -> { a = cosa; passo = "casa" }
                cosa == "OK" -> passo = "casa"
                cosa == "Cerca" -> passo = "treni"
                cosa == "Acquista" -> comprati += a
            }
        }
    }

    @Test
    fun `r1 cercare un treno scegliendo stazione e giorno non chiede nessun sì`() {
        val app = Viaggi()
        val t = TelefonoConLeApp(app, battute = listOf(tocca("Arrivo Seleziona stazione"), tocca("Bologna Centrale"), tocca("Data 13 feb"), tocca("14 14 febbraio 2027"), tocca("OK"), tocca("Cerca"), tocca("Dettagli"), finisce("Il primo è il regionale delle 8:05")))
        t.chiede("cerca il treno delle 8 per Bologna del 14 febbraio su Viaggi", "app" to "Viaggi")
        assertEquals(emptyList<String>(), app.comprati)
        assertEquals("treni", app.passo)
        assertEquals(emptyList<String>(), t.conferme.map { it.frase + " / " + it.tasto })
    }

    private fun chiede(nome: String, vararg mostrate: Grezzo): Boolean {
        val app = object : AppInventata("Prova") { override fun mostra() = mostrate.toList() }
        val t = TelefonoConLeApp(app, battute = listOf(tocca(nome), finisce("ok")))
        t.chiede("guarda su Prova", "app" to "Prova")
        return t.conferme.isNotEmpty()
    }

    @Test
    fun `r1 le scelte di Android passano come quelle dei siti`() {
        val altri = arrayOf(tasto("Mappa", "m"), tasto("Aiuto", "a"), tasto("Profilo", "p"), tasto("Lista", "l"))
        val minuti = (0..55 step 5).map { g("android.view.View", "$it", "$it") }.toTypedArray()
        val voci = listOf("Cotone", "Sintetici", "Lana").map { g("android.widget.CheckedTextView", it, null, Segno.SPUNTABILE, Segno.IN_FILA) }.toTypedArray()
        val chiedono = mapOf(
            "tendina" to chiede("Cotone", titolo("Lavaggi"), g("android.widget.Spinner", null, figli = listOf(testo("Cotone"))), *altri),
            "voce di una tendina" to chiede("Sintetici", elencoCheScorre(*voci)),
            "filtro da applicare" to chiede("Solo diretti", titolo("Filtri"), g("android.widget.CheckBox", "Solo diretti", null, Segno.SPUNTABILE), tasto("Applica filtri", "f")),
            "minuti" to chiede("30", titolo("Ora"), *minuti, *sotto.toTypedArray()),
            "OK del calendario" to chiede("OK", *giorni.toTypedArray(), *sotto.toTypedArray()),
            "casella dei passeggeri" to chiede("Passeggeri 1 adulto", titolo("Viaggio"), casella("Passeggeri", "1 adulto"), casella("Data", "13 feb"), *altri),
            "«Avanti» in una schermata con una Sara" to chiede("Avanti", titolo("Sara Bianchi"), tasto("Avanti", "x"), *altri),
        ).filterValues { it }.keys.toList()
        assertEquals(emptyList<String>(), chiedono)
    }
}
