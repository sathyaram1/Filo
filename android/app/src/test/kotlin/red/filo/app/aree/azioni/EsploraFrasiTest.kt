package red.filo.app.aree.azioni

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlinx.coroutines.test.runTest
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.finti.ServiziFinti

/** Usa e getta: scrive cosa si capisce di ogni frase. */
@RunWith(AndroidJUnit4::class)
class EsploraFrasiTest {
    @Test
    fun esplora() = runTest {
        val app = ApplicationProvider.getApplicationContext<Application>()
        val servizi = ServiziFinti(app, listOf(Azioni))
        val frasi = """
            timer aggiungi 5 minuti|timer allunga 5 minuti|timer riduci 5 minuti|timer mancano 10 minuti|timer restano 5 minuti
            timer 10 minuti annullalo|timer 10 minuti eliminalo|timer 10 minuti no|timer 10 minuti sbagliato
            sveglia alle 7 per favore no|sveglia alle 7 per sempre|sveglia alle 7 per una settimana
            sveglia alle 7 per la settimana|sveglia alle 7 per il weekend|sveglia alle 7 per il fine settimana|sveglia alle 7 per i weekend|sveglia alle 7 per il lunedì|sveglia alle 7 per la domenica
            sveglia alle 7 per i feriali|sveglia alle 7 per i festivi|sveglia alle 7 per la mattina|sveglia alle 8 per la sera|sveglia alle 7 per il sabato|sveglia alle 7 per sabato|sveglia alle 7 il lunedì
            sveglia per il weekend alle 9|metti la sveglia alle 9 per il weekend|svegliami alle 9 per il weekend|sveglia alle 7 nel weekend|sveglia alle 7 per i giorni feriali|sveglia alle 7 per il giorno dopo
            sveglia alle 7 per Natale|sveglia alle 7 per il compleanno|sveglia alle 7 per il lavoro|sveglia alle 7 lavoro|sveglia alle 7 per lavoro|sveglia alle 7 chiamata lavoro|sveglia alle 7 per l'aereo
            timer 10 minuti ancora|timer altri 10 minuti|timer 10 minuti anzi|timer 10 minuti anzi 5|timer 10 minuti per la pasta no|timer 10 minuti per la pasta annullalo|timer pasta mancano 10 minuti
            timer 10 minuti pasta|timer uova 7 minuti|timer 7 minuti per le uova sode|timer 25 minuti studio|timer 10 minuti di pausa|timer 5 minuti per la pausa|timer 12 minuti per gli spaghetti
            timer 10 minuti per il momento|timer 10 minuti in meno|timer 10 minuti extra|timer 10 minuti per la prossima|timer 10 minuti per la torta 🎂|timer 10 minuti <b>pasta</b>|timer 10 minuti PASTA
            timer 10 minuti per il secondo|timer 10 minuti per il primo|timer 10 minuti per l'annullamento|10 minuti di timer per la pasta|10 minuti di timer pasta|tmr 10 minuti pasta
        """.trimIndent().split("|", "\n").map { it.trim() }
        File("/tmp/filo-esplora.txt").writeText(frasi.map {
            val i = Azioni.capisci(servizi, it)
            "$it  ->  " + if (i == null) "modello" else (if (i.sicura) "PARTE " else "propone ") + i.azione.nome + " " + i.argomenti
        }.joinToString("\n"))
    }
}
