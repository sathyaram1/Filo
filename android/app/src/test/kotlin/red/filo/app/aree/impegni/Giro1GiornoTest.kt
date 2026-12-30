package red.filo.app.aree.impegni

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.TimeZone
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.finti.ModelloFinto

/**
 * #3580, giro 1, rilievo 15. Per lanciarla si copia in
 * android/app/src/test/kotlin/red/filo/app/aree/impegni/Giro1GiornoTest.kt, poi `npm run android:test -- --tests '*Giro1Giorno*'`.
 */
@RunWith(AndroidJUnit4::class)
class Giro1GiornoTest {
    @Test
    fun `r15 «giovedi alle 18» scritto giovedi mattina e oggi`() {
        val prima = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Rome"))
        val modello = ModelloFinto(emptyList())
        val t = Telefonino(modello, il("2026-12-31T09:00"))
        try {
            t.arriva("ricordo a tutti: assemblea giovedi alle 18", "Condominio")
            modello.pezzi = listOf(
                Pezzo.Testo("""{"perche":"","impegni":[{"tipo":"nuovo","di":"","cosa":"Assemblea","giorno":"giovedì","ora":"18:00","certa":true,"parole":"","altre":[],"luogo":"","zona":"","citta":""}]}"""),
                Pezzo.Fine(ModelloFinto.CONSUMO),
            )
            t.leggi()
            assertEquals(il("2026-12-31T18:00"), t.impegni().single().quando)
        } finally {
            t.chiudi()
            TimeZone.setDefault(prima)
        }
    }
}
