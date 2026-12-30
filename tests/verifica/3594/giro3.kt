package red.filo.app.aree.chiedi

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.FiloApp
import red.filo.app.aree.filtro.Filtro
import red.filo.app.aree.filtro.Guarda
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.finti.AreaDelRegistro
import red.filo.app.finti.ModelloFinto
import red.filo.app.finti.ServiziFinti

/** Cosa arriva ad Anthropic delle notifiche a filtro spento. */
@RunWith(AndroidJUnit4::class)
class VerificaGiro3 {
    private val uscito = CopyOnWriteArrayList<String>()
    private val modello = object : Modello {
        override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
            uscito += (richiesta.messaggi.single() as Messaggio.DellUtente).testo
            emit(Pezzo.Testo("""{"n":1,"perche":"ti chiede una cosa","aspetta":true,"esito":"suona","rumore":false,"frase":"in breve"}""" + "\n"))
            emit(Pezzo.Fine(ModelloFinto.CONSUMO))
        }
    }
    private val servizi = ServiziFinti(ApplicationProvider.getApplicationContext<FiloApp>(), listOf(AreaDelRegistro(), Filtro), modello = modello)

    @After
    fun chiudi() = servizi.archivio.close()

    @Test
    fun `a filtro spento Guarda prima non manda le notifiche di ieri`() = runBlocking {
        servizi.archivio.notifiche().aggiungi(
            RigaNotifica(chiave = "1", pacchetto = "finta.chat", app = "Chat", canale = "Messaggi", conversazione = "Calcetto", mittente = "Marco Finto", titolo = null, testo = "Nina ci sei giovedì?", coperta = false, quando = 1_000, giorno = "${LocalDate.now().minusDays(1)}", suonata = true),
        )
        check(!servizi.impostazioni.leggi(Filtro.ACCESO)) { "il filtro doveva essere spento" }
        val guarda = Guarda(servizi)
        guarda.comincia()
        val fine = System.currentTimeMillis() + 10_000
        while (guarda.vista.value?.esiti == null) { check(System.currentTimeMillis() < fine) { "mai finito: ${guarda.vista.value}" }; Thread.sleep(10) }
        check(!servizi.impostazioni.leggi(Filtro.ACCESO)) { "il filtro doveva restare spento" }
        assertFalse("il testo della notifica è partito a filtro spento: $uscito", uscito.any { "giovedì" in it && "Marco Finto" in it })
    }
}
