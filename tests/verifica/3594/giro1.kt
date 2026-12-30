package red.filo.app.aree.chiedi

import android.app.Application
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import red.filo.app.aree.azioni.AzioniAllOra
import red.filo.app.aree.azioni.RubricaDiProva
import red.filo.app.aree.azioni.filtro
import red.filo.app.aree.azioni.installa
import red.filo.app.aree.chiedi.ServerFinto.Companion.azione
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.ServiziFinti

/** Cosa arriva ad Anthropic della rubrica. */
@RunWith(AndroidJUnit4::class)
class VerificaGiro1 {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val telefono = ServiziFinti(app, listOf(AzioniAllOra { System.currentTimeMillis() }))
    private val azioni = telefono.aree.azioni.toTypedArray()

    @Before
    fun prepara() {
        app.installa("Telefono", prende = arrayOf(filtro(Intent.ACTION_DIAL, "tel"), filtro(Intent.ACTION_DIAL)))
        app.installa("Messaggi", prende = arrayOf(filtro(Intent.ACTION_SENDTO, "smsto")))
        telefono.permessi.stati[Permesso.PERSONE] = StatoPermesso.DATO
        RubricaDiProva.con(RubricaDiProva.Riga("Marta Verdi", "3331234567"))
    }

    @After
    fun chiudi() = telefono.archivio.close()

    private fun Banco.numeroUscito() = server.richieste.any { "1234567" in it.toString().filter(Char::isLetterOrDigit) }

    @Test
    fun `chiama Marta non manda il numero`() = conBanco(*azioni) {
        server.poi(pezzi(azione("prepara_chiamata", mapOf("persona" to "Marta")), perche = "tool_use"))
        chiediEAspetta("chiama Marta")
        assertTrue(cose().toString(), "Numero pronto" in cose().toString())
        server.poi(pezzi(parole("Le nove.")))
        ora += 24 * 3_600_000L
        chiediEAspetta("che ore sono a Londra?")
        assertFalse("il numero di Marta è partito: ${server.richieste.last().toString().let { val i = it.indexOf("Numero pronto"); if (i < 0) "" else it.substring(i, i + 60) }}", numeroUscito())
    }

    @Test
    fun `scrivi a Marta non manda il numero`() = conBanco(*azioni) {
        server.poi(pezzi(azione("prepara_messaggio", mapOf("persona" to "Marta", "testo" to "Arrivo")), perche = "tool_use"))
        chiediEAspetta("scrivi a Marta che arrivo")
        assertTrue(cose().toString(), "Preparato per" in cose().toString())
        assertFalse("il numero di Marta è partito", numeroUscito())
    }
}
