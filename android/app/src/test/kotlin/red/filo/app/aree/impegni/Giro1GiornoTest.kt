package red.filo.app.aree.impegni

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.TimeZone
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.casa.daDire
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.finti.ModelloFinto

@RunWith(AndroidJUnit4::class)
class Giro1GiornoTest {
    private fun letto(cosa: String, giorno: String, ora: String) = listOf(
        Pezzo.Testo("""{"perche":"","impegni":[{"tipo":"nuovo","di":"","cosa":"$cosa","giorno":"$giorno","ora":"$ora","certa":true,"parole":"","altre":[],"luogo":"","zona":"","citta":""}]}"""),
        Pezzo.Fine(ModelloFinto.CONSUMO),
    )

    private fun conTelefono(cosa: (Telefonino, ModelloFinto) -> Unit) {
        val prima = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Rome"))
        val modello = ModelloFinto(emptyList())
        val t = Telefonino(modello, il("2026-12-31T09:00"))
        try { cosa(t, modello) } finally { t.chiudi(); TimeZone.setDefault(prima) }
    }

    @Test
    fun `r15 «giovedi alle 18» scritto giovedi mattina e oggi`() = conTelefono { t, modello ->
        t.arriva("ricordo a tutti: assemblea giovedi alle 18", "Condominio")
        modello.pezzi = letto("Assemblea", "giovedì", "18:00")
        t.leggi()
        assertEquals(il("2026-12-31T18:00"), t.impegni().single().quando)
    }

    @Test
    fun `esplora Rimetti`() = conTelefono { t, modello ->
        fun casa() = runBlocking { daDire(t.proposte(), t.servizi.archivio.scelte().di(RigaScelta.Dove.RIGA).first(), emptySet(), t.ora) }?.testo
        listOf("Bruni" to "16:00", "Ada" to "18:00", "Ivo" to "20:00").forEach { (chi, ora) ->
            t.arriva("oggi alle $ora", chi)
            modello.pezzi = letto(chi, "oggi", ora)
            t.leggi()
            if (chi != "Ivo") runBlocking { t.proposte().first().alVia!!() }
        }
        assertEquals(null, casa())
        t.annullaLUltima()
        assertEquals("Ivo alle 20:00 · Ricordamelo", casa())
    }
}
