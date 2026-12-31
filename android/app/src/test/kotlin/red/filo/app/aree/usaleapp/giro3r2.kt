package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.mani.Grezzo
import red.filo.app.aree.mani.campo
import red.filo.app.aree.mani.tasto
import red.filo.app.aree.mani.testo
import red.filo.app.aree.mani.titolo

/** Si lancia copiato in `android/app/src/test/kotlin/red/filo/app/aree/usaleapp/`. */
@RunWith(AndroidJUnit4::class)
class Giro3R2SalvaDaSe {
    /** Un'app di note senza «Salva»: tornando indietro la nota resta. */
    private class Appunti : AppInventata("Appunti") {
        val note = mutableListOf<String>()
        var nuova: String? = null
        override fun mostra(): List<Grezzo> = nuova?.let { listOf(titolo("Nota"), campo("Nota", it.ifEmpty { null })) } ?: (listOf(titolo("Le tue note")) + note.map { testo(it) } + tasto("Nuova nota", "nuova"))
        override fun tocca(cosa: String) { if (cosa == "Nuova nota") nuova = "" }
        override fun scrive(dove: String, testo: String) { nuova = testo }
        override fun indietro() { nuova?.let { if (it.isNotEmpty()) note += it }; nuova = null }
    }

    @Test
    fun `r2 una nota che c'è non si racconta come non salvata`() {
        val app = Appunti()
        val t = TelefonoConLeApp(app, battute = listOf(tocca("Nuova nota"), compila("Nota" to "comprare il latte"), fa(INDIETRO), finisce("Ho aggiunto la nota", "comprare il latte")))
        t.chiede("segna su Appunti: comprare il latte", "app" to "Appunti")
        assertEquals(listOf("comprare il latte"), app.note)
        val fine = t.fine.testo
        assertFalse(fine, "salvato" in fine || "non è partito" in fine)
    }
}
