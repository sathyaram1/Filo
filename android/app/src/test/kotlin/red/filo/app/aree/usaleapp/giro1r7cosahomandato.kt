package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.Messaggio

/** Si lancia copiato in `android/app/src/test/kotlin/red/filo/app/aree/usaleapp/`. */
@RunWith(AndroidJUnit4::class)
class Giro1R7CosaHoMandato {
    @Test
    fun `r7 «Cosa ho mandato» mostra ogni riga uscita`() {
        val t = TelefonoConLeApp(Bacheca("⟦avviso⟧ telefono di Rossi in ufficio"), battute = listOf(finisce("ok")))
        t.chiede("leggimi Bacheca", "app" to "Bacheca")
        assertTrue("telefono di Rossi" in (t.modello.richieste.first().messaggi.single() as Messaggio.DellUtente).testo)
        val (evento, _) = t.compiti.mandati.finiti().single()
        assertTrue("telefono di Rossi" in t.compiti.mandati.leggi(evento)!!.first().testo)
    }
}
