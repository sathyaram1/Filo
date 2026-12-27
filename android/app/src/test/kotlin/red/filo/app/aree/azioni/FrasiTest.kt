package red.filo.app.aree.azioni

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.system.measureTimeMillis
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.PrimaLeFrasi
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.LimitiDelModello
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.finti.ModelloFinto
import red.filo.app.finti.RicercaFinta
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.voceFinta

/** Le frasi che si capiscono senza rete e senza modello, e quelle che non devono far partire niente. */
@RunWith(AndroidJUnit4::class)
class FrasiTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi = ServiziFinti(app, listOf(Azioni))

    @Before
    fun telefono() = runTest {
        listOf("Bussola", "WhatsApp", "Il Meteo", "Impostazioni", "Banca Prova", "Orologio").forEach { app.installa(it) }
        (servizi.ricerca as RicercaFinta).run {
            scrivi("finta", listOf(voceFinta("Bussola")))
            impara("finta", "bussola", Parola("nord", Origine.UTENTE))
        }
    }

    private suspend fun letta(frase: String): String {
        val intesa = Azioni.capisci(servizi, frase) ?: return "niente"
        val argomenti = intesa.argomenti.keys().asSequence().sorted().joinToString("") { " $it=${intesa.argomenti.get(it)}" }
        return (if (intesa.sicura) "" else "forse ") + intesa.azione.nome + argomenti
    }

    private fun tabella(righe: List<Pair<String, String>>) = runTest {
        val sbagliate = righe.mapNotNull { (frase, attesa) -> letta(frase).takeIf { it != attesa }?.let { "«$frase»: $it, e non $attesa" } }
        assertEquals("", sbagliate.joinToString("\n"))
    }

    @Test
    fun `queste partono da sole`() = tabella(
        listOf(
            "timer 10 minuti" to "metti_timer minuti=10",
            "Timer 10 minuti!" to "metti_timer minuti=10",
            "timer 10" to "metti_timer minuti=10",
            "timer 10min" to "metti_timer minuti=10",
            "timer dieci minuti" to "metti_timer minuti=10",
            "timer di venticinque minuti" to "metti_timer minuti=25",
            "tiemr 10 minuti" to "metti_timer minuti=10",
            "timer 10 mintui" to "metti_timer minuti=10",
            "metti un timer di 5 minuti" to "metti_timer minuti=5",
            "imposta un timer da 5 minuti" to "metti_timer minuti=5",
            "fai partire un timer di 90 secondi" to "metti_timer minuti=1 secondi=30",
            "ehi Filo, timer 3 minuti per favore" to "metti_timer minuti=3",
            "timer mezz'ora" to "metti_timer minuti=30",
            "timer di mezz’ora" to "metti_timer minuti=30",
            "timer un'ora" to "metti_timer ore=1",
            "timer un'ora e un quarto" to "metti_timer minuti=15 ore=1",
            "timer un'ora e mezza" to "metti_timer minuti=30 ore=1",
            "timer 1h30" to "metti_timer minuti=30 ore=1",
            "timer 2 ore e 20 minuti" to "metti_timer minuti=20 ore=2",
            "timer un quarto d'ora" to "metti_timer minuti=15",
            "timer tre quarti d'ora" to "metti_timer minuti=45",
            "timer un minuto e mezzo" to "metti_timer minuti=1 secondi=30",
            "timer 20 minuti forno" to "metti_timer minuti=20 nome=forno",
            "timer 20 minuti per il tubo" to "metti_timer minuti=20 nome=tubo",
            "timer 10 minuti per la pasta" to "metti_timer minuti=10 nome=pasta",
            "timer pasta 10 minuti" to "metti_timer minuti=10 nome=pasta",
            "10 minuti di timer" to "metti_timer minuti=10",
            "sveglia alle 7" to "metti_sveglia ora=07:00",
            "sveglia 7:30" to "metti_sveglia ora=07:30",
            "svegliami alle 5:20" to "metti_sveglia ora=05:20",
            "svegliami alle 7.15" to "metti_sveglia ora=07:15",
            "svegliami alle 7 e mezza" to "metti_sveglia ora=07:30",
            "svegliami alle sette e un quarto" to "metti_sveglia ora=07:15",
            "svegliami alle 8 meno un quarto" to "metti_sveglia ora=07:45",
            "svegliami all'una" to "metti_sveglia ora=01:00",
            "sveglia a mezzogiorno" to "metti_sveglia ora=12:00",
            "sveglia alle 8 di sera" to "metti_sveglia ora=20:00",
            "sveglia alle 19" to "metti_sveglia ora=19:00",
            "sveglai alle 7" to "metti_sveglia ora=07:00",
            "metti la sveglia alle 6 e 45" to "metti_sveglia ora=06:45",
            "metti una sveglia per le 6" to "metti_sveglia ora=06:00",
            "svegliami domani alle 7" to "metti_sveglia giorno=domani ora=07:00",
            "domani mattina svegliami alle 7" to "metti_sveglia giorno=domani ora=07:00",
            "sveglia domattina alle 6" to "metti_sveglia giorno=domani ora=06:00",
            "sveglia stasera alle 8" to "metti_sveglia giorno=oggi ora=20:00",
            "sveglia giovedì alle 7" to "metti_sveglia giorno=giovedi ora=07:00",
            "sveglia tutti i giorni alle 7" to "metti_sveglia ora=07:00 ripeti=tutti i giorni",
            "sveglia alle 7 dal lunedì al venerdì" to "metti_sveglia ora=07:00 ripeti=lunedì,martedì,mercoledì,giovedì,venerdì",
            "sveglia tutti i giovedì alle 6" to "metti_sveglia ora=06:00 ripeti=giovedì",
            "sveglia alle 7 per il treno" to "metti_sveglia nome=treno ora=07:00",
            "torcia" to "torcia accesa=true",
            "Torcia 🔦" to "torcia accesa=true",
            "accendi la torcia" to "torcia accesa=true",
            "accendi la trocia" to "torcia accesa=true",
            "fai luce" to "torcia accesa=true",
            "spegni la torcia" to "torcia accesa=false",
            "volume al 40%" to "volume cosa=contenuti livello=40",
            "metti il volume a cinquanta" to "volume cosa=contenuti livello=50",
            "volume al massimo" to "volume cosa=contenuti livello=100",
            "volume a zero" to "volume cosa=contenuti livello=0",
            "volume al 5%" to "volume cosa=contenuti livello=5",
            "alza il volume" to "volume cosa=contenuti verso=alza",
            "abbassa il volume" to "volume cosa=contenuti verso=abbassa",
            "abbassa la musica" to "volume cosa=contenuti verso=abbassa",
            "abbassa la suoneria" to "volume cosa=suoneria verso=abbassa",
            "volume della sveglia al massimo" to "volume cosa=sveglia livello=100",
            "apri bussola" to "apri_app nome=bussola",
            "apri la Bussola" to "apri_app nome=bussola",
            "apri l'app Bussola" to "apri_app nome=bussola",
            "apri whatsap" to "apri_app nome=whatsap",
            "apri il meteo" to "apri_app nome=il meteo",
            "apri nord" to "apri_app nome=nord",
        ),
    )

    @Test
    fun `queste non fanno partire niente`() = tabella(
        listOf(
            "ho un timer rotto", "domani svegliami presto", "non accendere la torcia", "hai messo il timer?", "ho dimenticato la sveglia alle 7",
            "timer 10 minuti e poi chiama Anna", "svegliami alle 7 se piove", "alza il volume della voce quando parli", "apri un conto", "sveglia alle 25",
            "timer", "timer 0 minuti", "timer 10 minuti fa", "timer 10 minuti non suona", "il timer di 10 minuti è finito", "pasta +2", "timer -5 minuti", "ferma il timer di 10 minuti",
            "togli la sveglia alle 7", "la sveglia alle 7 non ha suonato", "svegliati", "sveglia", "sveglia alle 7 o alle 8", "sveglia alle 7:80", "sveglia alle 20 di mattina", "sveglia fra le 7 e le 8",
            "la torcia è scarica", "torcia elettrica", "accenti la torcia", "volume", "volume a 5", "volume 300", "il volume è basso", "abbassa la voce", "volume del cubo",
            "timer 10 minuti no", "sveglia alle 7 per favore no", "sveglia alle 7 per sempre", "sveglia alle 7 per una settimana",
            "apri", "apri banca intesa", "chiudi bussola", "apri la porta", "bussola", "", "   ", "🔦", "torcia ".repeat(50), "scrivi ad Anna timer 10 minuti",
        ).map { it to "niente" },
    )

    @Test
    fun `queste si capiscono, ma partono solo con un tocco`() = tabella(
        listOf(
            "avvisami fra venti minuti" to "forse metti_timer minuti=20",
            "ricordami tra mezz'ora di girare il tubo" to "forse metti_timer minuti=30 nome=girare il tubo",
            "svegliami fra 20 minuti" to "forse metti_timer minuti=20",
            "ricordami alle 8 di sera di chiamare il cliente" to "forse metti_sveglia nome=chiamare il cliente ora=20:00",
            "tmr 10" to "forse metti_timer minuti=10",
            // La parola in più può essere un nome, o un'altra richiesta su un timer che c'è già: non lo decide il codice.
            "timer 20 minuti tubo" to "forse metti_timer minuti=20 nome=tubo",
            "timer aggiungi 5 minuti" to "forse metti_timer minuti=5 nome=aggiungi",
            "timer mancano 10 minuti" to "forse metti_timer minuti=10 nome=mancano",
            "timer 10 minuti annullalo" to "forse metti_timer minuti=10 nome=annullalo",
            "10 minuti di timer sbagliato" to "forse metti_timer minuti=10 nome=sbagliato",
            "timer 10 minuti per la pasta sbagliato" to "forse metti_timer minuti=10 nome=pasta sbagliato",
            "sveglia alle 7 per Anna" to "forse metti_sveglia nome=anna ora=07:00",
            "puoi mettere un timer di 10 minuti?" to "forse metti_timer minuti=10",
            "timer 10 minuti?" to "forse metti_timer minuti=10",
            "mi puoi svegliare alle 7?" to "forse metti_sveglia ora=07:00",
            "accendi la luce" to "forse torcia accesa=true",
            "apri banca" to "forse apri_app nome=banca",
        ),
    )

    @Test
    fun `davanti al modello la frase chiara diventa la sua azione, in fretta e senza spendere, e il resto passa oltre`() = runTest {
        val vero = ModelloFinto.cheRisponde("Va bene.")
        val modello = PrimaLeFrasi(vero) { Azioni.capisci(servizi, it) }
        fun chiede(vararg messaggi: Messaggio) = modello.chiedi(Richiesta(messaggi.toList(), azioni = servizi.aree.azioni))

        val torcia = Messaggio.DellUtente("torcia")
        chiede(torcia).toList()
        lateinit var pezzi: List<Pezzo>
        val quanto = measureTimeMillis { pezzi = chiede(torcia).toList() }
        val vuole = pezzi.first() as Pezzo.VuoleAzione
        assertEquals("torcia" to true, vuole.nome to vuole.argomenti.get("accesa"))
        assertEquals(0L, (pezzi.last() as Pezzo.Fine).consumo.microdollari)
        assertTrue("dal tocco all'azione in $quanto ms", quanto < 500)
        assertTrue(chiede(torcia, Messaggio.DiFilo("", listOf(vuole)), Messaggio.EsitoDiAzione(vuole.id, "Torcia accesa")).toList().single() is Pezzo.Fine)
        assertEquals("il modello non ne sa niente", 0, vero.richieste.size)

        // Un testo condiviso, una frase non sicura, una domanda qualunque.
        chiede(Messaggio.DellUtente("torcia", listOf(Allegato.Testo("ciao")))).toList()
        chiede(Messaggio.DellUtente("avvisami fra venti minuti")).toList()
        chiede(Messaggio.DellUtente("chi era Volta?")).toList()
        assertEquals(3, vero.richieste.size)
        vero.limiti = LimitiDelModello(pagine = 100)
        assertEquals("quanto ci sta lo dice il modello vero", 100, modello.limiti.pagine)
    }
}
