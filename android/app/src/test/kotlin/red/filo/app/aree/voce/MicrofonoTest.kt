package red.filo.app.aree.voce

import android.app.Application
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.azioni.AzioniAllOra
import red.filo.app.aree.azioni.installa
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Ascolto
import red.filo.app.comune.contratti.CHIAVE_TOLTA
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** Il microfono della barra, dal tocco a dove finisce ciò che si è detto. */
@RunWith(AndroidJUnit4::class)
class MicrofonoTest {
    private val affitti = "Confronta il bilocale di via Zamboni a 650 euro con quello di via Irnerio"

    @Test
    fun `ciò che si dice si legge già alla prima pausa, poi intero, e parte dopo i due secondi`() = conLaVoce {
        server.sente = { if (it < 2) "Confronta il bilocale" else affitti }
        ascolta()
        orecchio.parla(1.0)
        orecchio.taci(0.8)
        aspetta("le prime parole mentre si ascolta ancora") { stato == Ascolto.InAscolto(true, "Confronta il bilocale") }
        orecchio.parla(1.5)
        orecchio.taci(2.5)
        aspetta("il testo intero") { stato == Ascolto.InAttesa(affitti) }
        val letto = System.nanoTime()
        assertEquals(emptyList<Any>(), mandate)
        aspetta("che parta") { mandate.isNotEmpty() }
        val attesa = (System.nanoTime() - letto) / 1_000_000
        assertTrue("è partita dopo $attesa ms", attesa in 1_700..3_000)
        assertEquals(affitti, mandate.single().first)
        aRiposo()
        assertEquals("", scritto)
        aspetta("che l'audio sia cancellato") { audio == 0 }
        assertTrue("ogni richiesta porta la lista degli esclusi", server.sentite.all { it.ignorati == ESCLUSI && it.modello == "openai/whisper-large-v3-turbo" })
    }

    @Test
    fun `nei due secondi un tocco la ferma, e il testo resta da correggere`() = conLaVoce {
        server.sente = { affitti }
        detta()
        aspetta("l'attesa") { stato is Ascolto.InAttesa }
        barra.tocca()
        aRiposo()
        assertEquals(affitti, scritto)
        delay(2_300)
        assertEquals(emptyList<Any>(), mandate)
        assertEquals(0, audio)
    }

    @Test
    fun `un secondo tocco smette di ascoltare, e chi vuole correggere trova il testo nella barra`() = conLaVoce {
        servizi.impostazioni.scrivi(PARTE_DA_SOLA, false)
        server.sente = { affitti }
        ascolta()
        orecchio.parla(1.0)
        aspetta("che senta") { barra.livello.value > 0.3f }
        barra.tocca()
        aRiposo()
        assertEquals(affitti, scritto)
        assertFalse(orecchio.aperto)
        assertEquals(emptyList<Any>(), mandate)
    }

    @Test
    fun `senza la chiave il microfono non c'è, con una buona compare, tolta sparisce`() = conLaVoce(chiave = false) {
        assertEquals(Ascolto.Assente, stato)
        copiato = "la mia chiave: ${ServerDellaVoce.CATTIVA}"
        barra.incollaLaChiave()
        assertEquals("Questa chiave non va: controlla di averla copiata intera", detti.last())
        assertEquals(Ascolto.Assente, stato)
        copiato = ServerDellaVoce.BUONA
        barra.incollaLaChiave()
        aspetta("il microfono") { stato == Ascolto.Riposo }
        barra.chiave.togli()
        aspetta("che sparisca") { stato == Ascolto.Assente }
    }

    @Test
    fun `il permesso si chiede al primo tocco dicendo a chi va l'audio, e dopo il sì ascolta senza un secondo tocco`() = conLaVoce(permesso = false) {
        assertEquals(emptyList<Any>(), permessi.chiesti)
        permessi.risposta = StatoPermesso.NEGATO
        servizi.bozza.allega(Allegato.Testo("la bolletta"))
        val prima = servizi.bozza.contenuto.value
        val lette = mutableListOf<String>()
        permessi.stati[Permesso.MICROFONO] = StatoPermesso.MAI_CHIESTO
        barra.tocca()
        aspetta("la domanda di Android") { riga()?.let(lette::add); permessi.chiesti.size == 1 }
        aRiposo()
        assertEquals(0, orecchio.volte)
        assertEquals("la barra è com'era", prima, servizi.bozza.contenuto.value)
        assertEquals("un no non si commenta", null, riga())

        barra.tocca()
        aspetta("la strada per chi ha già detto di no") { riga() == "Per parlarmi serve il microfono · Consenti" }
        aRiposo()
        permessi.risposta = StatoPermesso.DATO
        barra.riga.proposte.first().single().alTocco()
        aspetta("che ascolti") { orecchio.aperto }
        assertEquals("DeepInfra o Groq", barra.chiTrascrive())
    }

    @Test
    fun `una chiamata ferma l'ascolto, il detto resta nella barra e non parte`() = conLaVoce {
        server.sente = { "Avvisa la Bruni che tardo" }
        ascolta()
        orecchio.parla(1.5)
        orecchio.prendi()
        aRiposo()
        assertEquals("Avvisa la Bruni che tardo", scritto)
        assertFalse(orecchio.aperto)
        delay(300)
        assertEquals(emptyList<Any>(), mandate)

        server.sente = { "mezz'ora" }
        barra.continua(scritto.length)
        aspetta("che riascolti") { orecchio.aperto }
        orecchio.parla(1.0)
        orecchio.taci(2.5)
        aspetta("che parta intera") { mandate.isNotEmpty() }
        assertEquals("Avvisa la Bruni che tardo mezz'ora", mandate.single().first)
    }

    @Test
    fun `durante una chiamata lo dice, e non perde ciò che è nella barra`() = conLaVoce {
        servizi.bozza.allega(Allegato.Testo("la bolletta"))
        ascolta()
        orecchio.prendi()
        aRiposo()
        assertEquals("Un'altra app sta usando il microfono · Riprova", riga())
        assertEquals(1, servizi.bozza.contenuto.value.allegati.size)
        assertEquals(0, audio)
    }

    @Test
    fun `senza rete la frase resta nel filo, e quando torna parte con l'ora in cui è stata detta`() = conLaVoce {
        server.rete = false
        server.sente = { affitti }
        servizi.bozza.allega(Allegato.Testo("la bolletta"))
        val detta = ora
        detta(3.0)
        aspetta("la riga nel filo") { sotto()?.testo == "trascrivo appena c'è rete" }
        aRiposo()
        assertEquals(listOf(CosaNelFilo.Nota("Frase a voce di 5 secondi")), nelFilo())
        assertTrue("la barra è libera", servizi.bozza.contenuto.value.vuoto)
        assertEquals(1, audio)

        ora += 2 * 60 * 60_000
        server.rete = true
        rete.emit(Unit)
        aspetta("che parta") { mandate.isNotEmpty() }
        assertEquals(affitti to detta, mandate.single())
        assertEquals(listOf(Allegato.Testo("la bolletta")), domande.mandate.single().allegati)
        aspetta("che resti solo la domanda") { nelFilo().single() is CosaNelFilo.Domanda && audio == 0 && sotto() == null }
    }

    @Test
    fun `una chiave rimasta nella barra non resta in chiaro nel file della frase che aspetta la rete, il resto sì`() = conLaVoce {
        val chiave = ServerDellaVoce.CATTIVA
        server.rete = false
        servizi.bozza.scrivi("Ecco la chiave $chiave del forno")
        servizi.bozza.allega(Allegato.Testo("La password di Renato: $chiave"))
        barra.continua(servizi.bozza.contenuto.value.testo.length)
        aspetta("che il microfono sia aperto") { orecchio.aperto }
        orecchio.parla(1.5)
        orecchio.taci(2.5)
        aspetta("la riga nel filo") { sotto()?.testo == "trascrivo appena c'è rete" }
        aRiposo()
        val file = contesto.getSharedPreferences("voce", Context.MODE_PRIVATE).getString("dette", null).orEmpty()
        assertFalse(file, chiave in file)
        val riletta = Cassetto(contesto).dette.value.single()
        assertEquals("Ecco la chiave $CHIAVE_TOLTA del forno", riletta.prima)
        assertEquals(listOf(Allegato.Testo("La password di Renato: $CHIAVE_TOLTA")), riletta.allegati)
    }

    @Test
    fun `una frase tolta dal filo non parte più, e il suo audio se ne va`() = conLaVoce {
        server.rete = false
        server.sente = { affitti }
        detta()
        aspetta("la riga nel filo") { sotto() != null }
        servizi.navigazione.apri("filo")
        delay(50)
        servizi.filo.togli(servizi.filo.flusso(500).first().single().id)
        servizi.navigazione.indietro()
        aspetta("che l'audio se ne vada") { audio == 0 }
        server.rete = true
        rete.emit(Unit)
        delay(200)
        assertEquals(emptyList<Any>(), mandate)
        assertEquals(emptyList<Any>(), server.sentite)
    }

    @Test
    fun `a chi serve un escluso l'audio non arriva, e lo dice`() = conLaVoce {
        server.host = mapOf(MODELLI[0] to listOf("DeepInfra", "Google Vertex"), MODELLI[1] to listOf("Novita"))
        detta()
        aspetta("che lo dica") { riga() == "Non ho mandato l'audio: lo avrebbe trascritto un servizio che Filo esclude" }
        aRiposo()
        assertEquals(emptyList<Any>(), server.sentite)
        assertEquals("l'audio resta sul telefono", 1, audio)
        assertEquals(emptyList<Any>(), mandate)
    }

    @Test
    fun `se ha risposto un escluso il testo non parte da solo, e quel modello non si usa più`() = conLaVoce {
        server.haServito = "OpenAI"
        server.sente = { affitti }
        detta()
        aspetta("che lo dica") { riga() == "Ha trascritto un servizio che Filo esclude" }
        aRiposo()
        assertEquals(affitti, scritto)
        assertEquals(emptyList<Any>(), mandate)

        servizi.bozza.scrivi("")
        server.haServito = "Together"
        server.sentite.clear()
        detta()
        aspetta("che parta col secondo") { mandate.isNotEmpty() }
        assertEquals(setOf("nvidia/parakeet-tdt-0.6b-v3"), server.sentite.map { it.modello }.toSet())
    }

    @Test
    fun `«timer dieci minuti» trascritto col punto e con un ehm è la stessa richiesta di quello scritto`() {
        val app = ApplicationProvider.getApplicationContext<Application>()
        app.installa("Orologio")
        conLaVoce(inPiu = listOf(AzioniAllOra { 0L })) {
            for ((sentita, minuti) in listOf("Ehm, timer 10 minuti." to 10, "Timer dieci minuti!" to 10, "Mmh... timer 5 minuti, ehm." to 5, "Emh, timer dieci minuti" to 10)) {
                server.sente = { sentita }
                detta()
                aspetta("che parta: $sentita") { mandate.isNotEmpty() }
                aRiposo()
                val capita = servizi.aree.capisci(mandate.single().first)
                assertEquals(sentita, "metti_timer", capita?.azione?.nome)
                assertEquals(sentita, minuti, capita?.argomenti?.optInt("minuti"))
                mandate.clear()
            }
            server.sente = { "Timer 10 minuti e avvisa la Bruni." }
            detta()
            aspetta("che parta") { mandate.isNotEmpty() }
            assertNull("la seconda metà va a Filo", servizi.aree.capisci(mandate.single().first))
        }
        assertEquals("il punto resta, o le due frasi diventano una", "Domani vado. Avvisa la Bruni", pulisci("Domani vado, ehm. Avvisa la Bruni"))
        assertEquals("Eh già, 5 mm in casa", pulisci("Eh già, 5 mm, uhm, in casa").replace("mm,", "mm"))
    }

    @Test
    fun `se Android chiude l'app mentre si parla, riaperta la frase c'è ancora`() = conLaVoce {
        server.rete = false
        ascolta()
        orecchio.parla(2.0)
        aspetta("che sia sul disco") { barra.cassetto.dette.value.isNotEmpty() && barra.livello.value > 0 }
        servizi.chiudi()
        server.sente = { affitti }
        accendi()
        aspetta("la riga nel filo") { sotto()?.testo == "trascrivo appena c'è rete" }
        server.rete = true
        rete.emit(Unit)
        aspetta("che sia fra le frasi a metà") { aMeta == listOf(affitti) }
        assertEquals("a metà non parte", emptyList<Any>(), mandate)
        aspetta("che l'audio sia cancellato") { audio == 0 }
    }

    @Test
    fun `chi mette via il telefono nei due secondi la fa partire, chi esce mentre parla la ritrova`() = conLaVoce {
        server.sente = { affitti }
        detta()
        aspetta("l'attesa") { stato is Ascolto.InAttesa }
        davanti.value = false
        aspetta("che parta") { mandate.isNotEmpty() }
        aRiposo()
        davanti.value = true
        mandate.clear()
        ascolta()
        orecchio.parla(1.0)
        aspetta("che senta") { barra.livello.value > 0.3f }
        davanti.value = false
        aRiposo()
        assertEquals(affitti, scritto)
        assertEquals(emptyList<Any>(), mandate)
    }

    @Test
    fun `chi tace non manda niente, e un rumore di fondo non tiene acceso il microfono`() = conLaVoce {
        ascolta()
        orecchio.taci(8.5)
        aspetta("che si spenga") { riga() == "Non ho sentito parole · Riprova" }
        aRiposo()
        assertEquals(emptyList<Any>(), server.sentite)
        assertEquals(0, audio)

        server.sente = { affitti }
        ascolta()
        orecchio.rumore(1.0)
        orecchio.parla(2.0)
        orecchio.rumore(2.5)
        aspetta("che parta") { mandate.isNotEmpty() }
        assertEquals(affitti, mandate.single().first)
    }

    @Test
    fun `una voce normale si sente anche a un metro, e un furgone acceso non è una voce`() = conLaVoce {
        server.sente = { affitti }
        ascolta()
        // 60 decibel: Android chiede ai microfoni 2.500 per 90.
        orecchio.parla(2.0, forte = 112)
        orecchio.taci(2.5)
        aspetta("che parta") { mandate.isNotEmpty() }
        aRiposo()
        val sentite = server.sentite.size
        ascolta()
        orecchio.rumore(8.5, forte = 1_500)
        aspetta("che si spenga") { riga() == "Non ho sentito parole · Riprova" }
        assertEquals(sentite, server.sentite.size)
    }

    @Test
    fun `un «sì» fermato subito, se non si capisce lo dice, e chi ci ripensa non legge niente`() = conLaVoce {
        server.sente = { "" }
        ascolta()
        // Finisce su una parola, non fra due: il livello resta alto finché non arriva altro.
        orecchio.parla(0.7)
        aspetta("che senta") { barra.livello.value > 0.3f }
        barra.tocca()
        aRiposo()
        assertEquals("Non ho sentito parole · Riprova", riga())
        ascolta()
        orecchio.taci(0.5)
        barra.tocca()
        aRiposo()
        assertNull(riga())
    }

    @Test
    fun `la chiave che non va lo dice, e la frase parte con quella nuova`() = conLaVoce {
        server.codice = 401
        server.sente = { affitti }
        detta()
        aspetta("che lo dica") { riga() == "La chiave della voce non va · Cambia" }
        aRiposo()
        assertEquals(1, audio)
        server.codice = 200
        copiato = ServerDellaVoce.BUONA
        // La stessa rimessa: la cifra vera ne scrive una diversa ogni volta, questa no.
        barra.chiave.togli()
        barra.incollaLaChiave()
        aspetta("che parta") { mandate.isNotEmpty() }
        assertEquals(affitti, mandate.single().first)
    }
}
