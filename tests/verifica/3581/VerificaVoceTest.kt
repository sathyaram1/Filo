package red.filo.app.aree.voce

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.math.PI
import kotlin.math.sin
import kotlin.random.Random
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.Ascolto
import red.filo.app.comune.contratti.CosaNelFilo

/** Le prove del giro 1 sulla logica del microfono. Le lancia giro1-*.spec.mjs, che copia questo file fra le prove dell'app. */
@RunWith(AndroidJUnit4::class)
class VerificaVoceTest {
    private val frase = "Confronta il bilocale di via Zamboni a 650 euro"

    /** Come fa chi ha la barra: la svuota, e ciò che c'era lo dà a chi manda le domande. */
    private suspend fun BancoDellaVoce.invio(testo: String = scritto) {
        servizi.bozza.scrivi(testo)
        servizi.aree.domande!!.manda(servizi.bozza.prendi())
        aspetta("che parta") { mandate.isNotEmpty() }
    }

    private suspend fun BancoDellaVoce.ascoltaSottoLaRisposta(): Boolean {
        val domanda = servizi.filo.flusso().first().first { it.cosa is CosaNelFilo.Domanda }.id
        servizi.filo.aggiungi(CosaNelFilo.Risposta("Conviene il primo, che costa meno.", finita = true, domanda = domanda), null)
        repeat(60) {
            if (barra.sotto.first().values.any { s -> s.risposte.any { it.testo == "Ascolta" } }) return true
            delay(20)
        }
        return false
    }

    @Test
    fun `r1 chi ha scelto «Resta da correggere» trova «Ascolta» sotto la risposta`() = conLaVoce {
        servizi.impostazioni.scrivi(PARTE_DA_SOLA, false)
        server.sente = { frase }
        detta()
        aRiposo()
        assertEquals(frase, scritto)
        invio()
        assertTrue("la domanda era a voce", ascoltaSottoLaRisposta())
    }

    @Test
    fun `r1 chi corregge una parola nei due secondi trova «Ascolta» sotto la risposta`() = conLaVoce {
        server.sente = { "Confronta il bilocale di via Zambelli a 650 euro" }
        detta()
        aspetta("l'attesa") { stato is Ascolto.InAttesa }
        barra.trattieni()
        aRiposo()
        invio(frase)
        assertTrue("la domanda era a voce", ascoltaSottoLaRisposta())
    }

    /** Un suono dalla forza vera: 2.500 è un suono da 90 dB per il microfono di Android (CDD, 5.4). */
    private fun forza(decibel: Int) = 2_500 * Math.pow(10.0, (decibel - 90) / 20.0)

    @Suppress("UNCHECKED_CAST")
    private suspend fun OrecchioFinto.suona(secondi: Double, decibel: Int) {
        val caso = Random(1)
        val suoni = OrecchioFinto::class.java.getDeclaredField("suoni").apply { isAccessible = true }.get(this) as Channel<Suono>
        suspend fun manda(campioni: ShortArray) = suoni.send(Suono.Pezzo(campioni))
        repeat((secondi * 20).toInt()) { n ->
            val piccolo = forza(35)
            // Sillabe: forte, poi quasi niente, come `parla`.
            val quanto = if (n % 5 == 0) piccolo else forza(decibel) * 1.41
            manda(ShortArray(AL_SECONDO / 20) { i -> (quanto * sin(2 * PI * 220 * i / AL_SECONDO) + piccolo * caso.nextDouble(-1.0, 1.0)).toInt().toShort() })
        }
    }

    private suspend fun BancoDellaVoce.sentita(decibel: Int): Boolean {
        server.sente = { frase }
        ascolta()
        orecchio.suona(3.0, decibel)
        orecchio.taci(9.0)
        aspetta("che finisca") { mandate.isNotEmpty() || riga() != null }
        return mandate.isNotEmpty()
    }

    @Test
    fun `r3 una voce normale col telefono sul tavolo, a un metro, si sente`() = conLaVoce {
        assertTrue("70 dB: il telefono in mano", sentita(70))
        aRiposo()
        mandate.clear()
        barra.riga.zitta()
        assertTrue("60 dB: a un metro. Dice: ${riga()}", sentita(60))
    }

    @Test
    fun `r4 un sì detto e toccato in fretta, se non si capisce, lo dice`() = conLaVoce {
        server.sente = { "" }
        ascolta()
        orecchio.parla(0.8)
        aspetta("che senta") { barra.livello.value > 0.3f }
        barra.tocca()
        aRiposo()
        assertEquals("Non ho sentito parole · Riprova", riga())
    }

    // ---- Esplorazione

    @Test
    fun `x due frasi dette in galleria partono tutte e due, nell'ordine`() = conLaVoce {
        server.rete = false
        server.sente = { if (it < 1.6) "La prima" else "La seconda" }
        detta(1.0)
        aspetta("la prima nel filo") { nelFilo().size == 1 }
        aRiposo()
        ora += 60_000
        detta(3.0)
        aspetta("la seconda nel filo") { nelFilo().size == 2 }
        aRiposo()
        server.rete = true
        rete.emit(Unit)
        aspetta("che partano") { mandate.size == 2 }
        assertEquals(listOf("La prima", "La seconda"), mandate.map { it.first })
        aspetta("niente audio") { audio == 0 }
    }

    @Test
    fun `x segni, faccine e codice restano testo, e «Ascolta» legge solo parole`() = conLaVoce {
        server.sente = { "<b>ciao</b> 😀 & <script>alert(1)</script>" }
        detta()
        aspetta("che parta") { mandate.isNotEmpty() }
        assertEquals("<b>ciao</b> 😀 & <script>alert(1)</script>", mandate.single().first)
        println("VOCE: " + perVoce("# Titolo\n\n- **Uno**: costa 3.50 €\n- Due\n\n| Casa | Euro |\n|---|---|\n| Zamboni | 650 |\n\n```js\nlet a = 1;\n```\n\nIl {{mutuo|un prestito}} vedi [qui](https://a.b/c_(d)) o https://x.y/z."))
        println("FRASI: " + frasi(perVoce("Il Sig. Rossi alle 7.30. Poi 1. uno 2. due\nCosta 3.500 €; ok?"), true))
    }

    @Test
    fun `x tre tocchi in fretta non lasciano il microfono acceso`() = conLaVoce {
        server.sente = { frase }
        repeat(3) { barra.tocca() }
        delay(300)
        println("DOPO TRE: $stato aperto=${orecchio.aperto} riga=${riga()}")
        barra.trattieni()
        aRiposo()
        assertTrue(!orecchio.aperto)
    }

    @Test
    fun `x continua a voce in mezzo al testo, senza rete, e torna`() = conLaVoce {
        server.sente = { "mezz'ora" }
        servizi.bozza.scrivi("Avvisa la Bruni che tardo per colpa del traffico")
        server.rete = false
        barra.continua("Avvisa la Bruni che tardo".length)
        aspetta("aperto") { orecchio.aperto }
        orecchio.parla(1.0)
        orecchio.taci(2.5)
        aspetta("nel filo") { sotto() != null }
        aRiposo()
        println("BARRA: «$scritto»")
        server.rete = true
        rete.emit(Unit)
        aspetta("parte") { mandate.isNotEmpty() }
        assertEquals("Avvisa la Bruni che tardo mezz'ora per colpa del traffico", mandate.single().first)
    }

    @Test
    fun `x il tempo dalla fine della frase al testo, col servizio in mezzo secondo`() = conLaVoce {
        server.ritardo = 500
        server.sente = { frase }
        ascolta()
        orecchio.parla(2.0)
        // In tempo vero: i due secondi di silenzio sono due secondi.
        val fine = System.nanoTime()
        repeat(50) { orecchio.taci(0.05); delay(50) }
        aspetta("il testo") { stato is Ascolto.InAttesa || mandate.isNotEmpty() }
        println("TEMPO: ${(System.nanoTime() - fine) / 1_000_000} ms, richieste ${server.sentite.map { it.secondi }}")
        aspetta("parte") { mandate.isNotEmpty() }
    }

    @Test
    fun `x cinque minuti di fila, e quante volte si trascrive`() = conLaVoce {
        server.sente = { frase }
        ascolta()
        repeat(80) { orecchio.parla(3.0); orecchio.taci(0.9) }
        aspetta("che si fermi") { riga() == "Mi sono fermato a cinque minuti" }
        aRiposo()
        println("CINQUE MINUTI: ${server.sentite.size} richieste, ${server.sentite.sumOf { it.secondi }} secondi in tutto")
        assertEquals(frase, scritto)
        assertEquals(emptyList<Any>(), mandate)
    }
}
