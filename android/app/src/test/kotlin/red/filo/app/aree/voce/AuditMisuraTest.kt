package red.filo.app.aree.voce

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.delay
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.Ascolto

/** Usa e getta. */
@RunWith(AndroidJUnit4::class)
class AuditMisuraTest {
    private suspend fun BancoDellaVoce.dalVivo(voce: Boolean, secondi: Double) = repeat((secondi * 20).toInt()) {
        if (voce) orecchio.parla(0.05 + 0.0001) else orecchio.taci(0.05 + 0.0001)
        delay(49)
    }

    @Test
    fun `tempi`() {
        for (ritardo in listOf(300L, 1_000L, 2_500L)) for (tocco in listOf(false, true)) conLaVoce {
            server.ritardo = ritardo
            server.sente = { "prova" }
            val t = System.nanoTime()
            barra.tocca()
            while (!orecchio.aperto) delay(1)
            orecchio.taci(0.06)
            while ((stato as? Ascolto.InAscolto)?.registra != true) delay(1)
            val pronto = (System.nanoTime() - t) / 1_000_000
            dalVivo(true, 3.0)
            val fine = System.nanoTime()
            if (tocco) barra.tocca() else dalVivo(false, 2.2)
            while (stato !is Ascolto.InAttesa) delay(1)
            println("MISURA server=$ritardo tocco=$tocco tiAscolto=$pronto fineVoceTesto=${(System.nanoTime() - fine) / 1_000_000}")
        }
    }

    @Test
    fun `ripetizioni`() {
        for (frasi in listOf(1, 3, 12, 60)) conLaVoce {
            server.sente = { "prova" }
            ascolta()
            repeat(frasi) { orecchio.parla(4.0); if (it < frasi - 1) orecchio.taci(0.9); delay(150) }
            orecchio.taci(2.5)
            aspetta("fine") { mandate.isNotEmpty() }
            val somma = server.sentite.sumOf { it.secondi }
            println("MISURA frasi=$frasi durata=${server.sentite.last().secondi} volte=${server.sentite.size} mandati=$somma minimo10=${server.sentite.sumOf { maxOf(10.0, it.secondi) }}")
        }
    }
}
