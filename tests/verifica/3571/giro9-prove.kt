package red.filo.app.aree.chiedi

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.TimeZone
import kotlinx.coroutines.delay
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.ServerFinto.Companion.azione
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.chiedi.ServerFinto.Companion.ricerca
import red.filo.app.comune.contratti.Costo

@RunWith(AndroidJUnit4::class)
class Giro9Test {
    /** Il tasto casa mette davanti la casa di Filo, non il filo: la risposta non l'ha ancora letta nessuno. */
    @Test
    fun `r1 tornando in casa l'avviso di una risposta non ancora letta resta`() = conBanco {
        davanti.value = false
        chiediEAspetta("quanto cuoce il riso inventato?")
        assertEquals(listOf("Va bene."), avvisi.map { it.second })
        servizi.navigazione.allaBase()
        davanti.value = true
        delay(500)
        assertEquals("l'avviso è sparito, e nella casa non c'è niente al suo posto: ${proposte().map { it.testo }}", listOf("Va bene."), avvisi.map { it.second })
    }

    /** Anthropic, se il modello chiede insieme un'azione e una ricerca, prima vuole l'esito dell'azione e cerca solo dopo. */
    @Test
    fun `r2 una ricerca chiesta insieme a un'azione si fa, e la risposta arriva`() = conBanco(AzioneContata("accendi_luce", Costo.SI_DISFA)) {
        server.poi(pezzi(ricerca("meteo di domani"), azione("accendi_luce", mapOf("a" to "cucina")), perche = "tool_use"), pezzi(parole("Domani piove.")))
        chiediEAspetta("accendi la luce e dimmi che tempo fa domani")
        assertEquals("la ricerca è rimasta a metà: nel filo c'è solo ${cose().drop(1)}", "Domani piove.", risposta())
    }

    @Test
    fun `r3 la domanda dice in che fuso è il telefono`() {
        val prima = TimeZone.getDefault()
        try {
            TimeZone.setDefault(TimeZone.getTimeZone("Europe/London"))
            conBanco {
                chiediEAspetta("che ore sono a New York?")
                assertTrue("al modello arriva solo: ${Regex("Adesso: [^\"\\\\]*").find(server.uscito)?.value}", Regex("London|Londra|GMT|UTC|fuso").containsMatchIn(server.uscito))
            }
        } finally { TimeZone.setDefault(prima) }
    }
}
