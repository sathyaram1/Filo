package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.mani.Stato

/** Si lancia copiato in `android/app/src/test/kotlin/red/filo/app/aree/usaleapp/`. */
@RunWith(AndroidJUnit4::class)
class Giro1R5AppNominata {
    @Test
    fun `r5 un'app che la richiesta nomina non si chiede`() {
        val t = TelefonoConLeApp(Treni(), Chiacchiera(), battute = listOf(compila("Arrivo" to "Bologna", poi = "Cerca"), fa(APRI_APP, "nome" to "Chiacchiera"), finisce("ok")))
        t.chiede("guarda su Treni Facili quando arriva il primo intercity a Bologna e dillo a Marco Neri su Chiacchiera", "app" to "Treni Facili")
        assertEquals(emptyList<Stato>(), t.chieste.filterIsInstance<Stato.AltraApp>())
    }
}
