package red.filo.app.aree.ingresso

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.Area
import red.filo.app.comune.Cifra
import red.filo.app.comune.Servizi
import red.filo.app.comune.Telefono
import red.filo.app.comune.contratti.Domande
import red.filo.app.finti.DomandeFinte
import red.filo.app.finti.ServiziFinti

/** Rilievo r1 del terzo giro. */
@RunWith(AndroidJUnit4::class)
class Giro3VerificaTest {
    /** «C'è una chiave propria» lo leggono in due appena Filo parte: qui il primo a chiederlo lo sa un attimo dopo l'altro, come capita da solo ogni tanto. */
    @Test
    fun `r1 con una chiave propria Filo che si apre non chiede un posto`() = ServerDeiPosti().use { server ->
        val letture = AtomicInteger()
        val sua: Flow<Boolean> = flow {
            if (letture.getAndIncrement() == 0) delay(300)
            emit(true)
            awaitCancellation()
        }
        val area = AreaIngresso {
            Attrezzi(
                server.indirizzi, server.http, "1.2.3",
                object : Cifra {
                    override fun chiudi(testo: String) = testo.reversed()
                    override fun apri(chiuso: String) = chiuso.reversed()
                },
                emptyFlow(), MutableStateFlow(true),
                object : Telefono {
                    override suspend fun copiato(): String? = null
                    override fun apriPagina(indirizzo: String) = Unit
                    override fun cercaSulWeb(parole: String) = Unit
                    override suspend fun dici(testo: String) = Unit
                },
                avvisa = {}, sottofondo = {}, adesso = System::currentTimeMillis, 20_000,
            )
        }
        val servizi = ServiziFinti(
            ApplicationProvider.getApplicationContext<Application>(),
            listOf(area, object : Area {
                override val nome = "chiedi"
                private val finte = DomandeFinte()
                override fun domande(servizi: Servizi): Domande = object : Domande by finte { override val chiaveTua = sua }
            }),
        )
        try {
            area.avvia(servizi)
            runBlocking { delay(1_500) }
            assertEquals("posti chiesti da chi ha una chiave sua", 0, server.quante("walletRedeem"))
        } finally {
            servizi.chiudi()
        }
    }
}
