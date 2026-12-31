package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.mani.titolo
import red.filo.app.comune.contratti.EsitoAzione

/**
 * Si lancia copiato in `android/app/src/test/kotlin/red/filo/app/aree/usaleapp/`. L'accento serve solo a dare due identificativi
 * alle app finte: per Filo i due nomi sono uguali.
 */
@RunWith(AndroidJUnit4::class)
class Giro2R3StessoNome {
    private class Agenda(nome: String) : AppInventata(nome) { override fun mostra() = listOf(titolo("Oggi")) }

    @Test
    fun `r3 con due app che si chiamano uguali il compito parte, o la risposta permette di scegliere`() {
        val t = TelefonoConLeApp(Agenda("Calendario"), Agenda("Càlendario"), battute = listOf(finisce("ok")))
        val e = t.chiede("guarda sul Calendario cosa ho oggi", "app" to "Calendario")
        assertTrue("$e", e is EsitoAzione.Fatta || (e as EsitoAzione.NonRiuscita).seguiti.isNotEmpty() || "finta." in e.frase)
    }
}
