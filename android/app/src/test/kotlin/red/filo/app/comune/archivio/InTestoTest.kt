package red.filo.app.comune.archivio

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.Bozza
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Icona
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.TipoDiVoce

/**
 * Ciò che è già scritto sui telefoni, com'è scritto. Se una riga qui diventa rossa, i dati di chi usa Filo non si leggono
 * più: si aggiunge un modo di leggere, non si corregge la riga.
 */
@RunWith(AndroidJUnit4::class)
class InTestoTest {
    @Test
    fun `le cose del filo già scritte si leggono ancora`() {
        val scritte = mapOf(
            CosaScritta("domanda", "Che dice?", """{"allegati":[{"tipo":"testo","testo":"ciao"},{"tipo":"link","indirizzo":"https://esempio.it"},{"tipo":"immagine","indirizzo":"content://1","mime":"image/png"},{"tipo":"file","indirizzo":"content://2","nome":"a.pdf","mime":"application/pdf","dimensione":12}]}""") to
                CosaNelFilo.Domanda("Che dice?", listOf(Allegato.Testo("ciao"), Allegato.Link("https://esempio.it"), Allegato.Immagine("content://1", "image/png"), Allegato.File("content://2", "a.pdf", "application/pdf", 12))),
            CosaScritta("domanda", "E qui?", """{"allegati":[{"tipo":"immagine","indirizzo":"file:///1","mime":"image/jpeg","nome":"IMG_1.jpg","senzaPosizione":true},{"tipo":"file","indirizzo":"file:///2","nome":"a.pdf","mime":"application/pdf","dimensione":12,"pagine":900,"da":1,"a":600}]}""") to
                CosaNelFilo.Domanda("E qui?", listOf(Allegato.Immagine("file:///1", "image/jpeg", "IMG_1.jpg", senzaPosizione = true), Allegato.File("file:///2", "a.pdf", "application/pdf", 12, 900, 1, 600))),
            CosaScritta("risposta", "Sono", """{"finita":true,"errore":"RETE"}""") to CosaNelFilo.Risposta("Sono", true, ErroreModello.RETE),
            CosaScritta("risposta", "Dice che", """{"finita":true,"haLetto":true}""") to CosaNelFilo.Risposta("Dice che", true, haLetto = true),
            CosaScritta("risposta", "Dice che", """{"finita":true,"haLetto":true,"fonti":["https://esempio.it/a"]}""") to CosaNelFilo.Risposta("Dice che", true, haLetto = true, fonti = listOf("https://esempio.it/a")),
            CosaScritta("azione", "Luce accesa", """{"azione":"accendi_luce","ricevuta":"cucina","annullata":false}""") to CosaNelFilo.Azione("Luce accesa", Disfa("accendi_luce", "cucina")),
            CosaScritta("azione", "Quale luce?", """{"azione":"accendi_luce","ricevuta":"cucina","annullata":false,"parola":"Spegni","dopo":"Era accesa","tocco":{"testo":"Apri","azione":"a","argomenti":"{}","resta":true},"seguiti":[{"testo":"Sala","azione":"accendi_luce","argomenti":"{\"stanza\":\"sala\"}","resta":false,"frase":7}],"daScegliere":true}""") to
                CosaNelFilo.Azione("Quale luce?", Disfa("accendi_luce", "cucina", "Spegni", "Era accesa"), false, Seguito("Apri", "a", "{}", resta = true), listOf(Seguito("Sala", "accendi_luce", """{"stanza":"sala"}""", frase = 7)), true),
            CosaScritta("azione", "Timer di 5 minuti", """{"annullata":false,"seguiti":[],"daScegliere":false,"aspetta":true}""") to CosaNelFilo.Azione("Timer di 5 minuti", aspetta = true),
            CosaScritta("azione", "Evento preparato", """{"annullata":false,"haLetto":true}""") to CosaNelFilo.Azione("Evento preparato", haLetto = true),
            CosaScritta("azione", "Tolto il suono", """{"annullata":false,"perche":"Scherzano","soloQui":true}""") to CosaNelFilo.Azione("Tolto il suono", perche = "Scherzano", soloQui = true),
            CosaScritta("gruppo", "64 notifiche", """{"quanti":64,"righe":["Posta"],"riferimento":"2026-12-22"}""") to CosaNelFilo.Gruppo("64 notifiche", 64, listOf("Posta"), "2026-12-22"),
            CosaScritta("gruppo", "64 notifiche", """{"quanti":64,"righe":[],"riferimento":"2026-12-22","schermata":"notifiche","soloQui":true}""") to
                CosaNelFilo.Gruppo("64 notifiche", 64, emptyList(), "2026-12-22", schermata = "notifiche", soloQui = true),
            // Dalla versione 4 il testo porta anche ciò che si cerca di allegati e righe.
            CosaScritta("domanda", "Che dice?\nciao", """{"allegati":[{"tipo":"testo","testo":"ciao"}],"solo":"Che dice?"}""") to CosaNelFilo.Domanda("Che dice?", listOf(Allegato.Testo("ciao"))),
            CosaScritta("gruppo", "2 notifiche\nPosta\nMeteo", """{"quanti":2,"righe":["Posta","Meteo"],"solo":"2 notifiche"}""") to CosaNelFilo.Gruppo("2 notifiche", 2, listOf("Posta", "Meteo")),
            CosaScritta("risposta", "Sono", """{"finita":false,"domanda":7}""") to CosaNelFilo.Risposta("Sono", false, domanda = 7),
            CosaScritta("azione", "App aperta", """{"annullata":false,"domanda":7}""") to CosaNelFilo.Azione("App aperta", domanda = 7),
            CosaScritta("nota", "Una nota", "{}") to CosaNelFilo.Nota("Una nota"),
        )
        for ((scritta, cosa) in scritte) {
            assertEquals(cosa, scritta.letta())
            assertEquals(cosa, cosa.scritta().letta())
        }
    }

    @Test
    fun `icone, aperture e allegati già scritti si leggono ancora`() {
        assertEquals(Icona.App("finta.bussola", "Principale"), iconaDaTesto("""{"tipo":"app","pacchetto":"finta.bussola","attivita":"Principale"}"""))
        assertEquals(Icona.Immagine("content://1"), iconaDaTesto("""{"tipo":"immagine","indirizzo":"content://1"}"""))
        assertEquals(Apertura.App("finta.bussola", "Principale"), aperturaDaTesto("""{"tipo":"app","pacchetto":"finta.bussola","attivita":"Principale"}"""))
        assertEquals(Apertura.Intento("intent:#Intent;end"), aperturaDaTesto("""{"tipo":"intento","uri":"intent:#Intent;end"}"""))
        assertEquals(Apertura.Scorciatoia("finta.chat", "1"), aperturaDaTesto("""{"tipo":"scorciatoia","pacchetto":"finta.chat","id":"1"}"""))
        assertEquals(Apertura.Schermata("dati"),aperturaDaTesto("""{"tipo":"schermata","nome":"dati"}"""))
        val tutti = listOf(Allegato.Testo("con \"virgolette\"\ne a capo €"), Allegato.File("content://2", "a.pdf", "application/pdf"), Allegato.File("file:///4", "Il conto", "text/plain", unaVolta = true), Allegato.Immagine("file:///3", "image/jpeg", pezzi = 5))
        assertEquals(tutti, allegatiDaTesto(allegatiInTesto(tutti)))
    }

    @Test
    fun `le frasi lasciate a metà già scritte si leggono ancora, e un allegato che non si legge più non se le porta via`() {
        val scritte = """[{"quando":7,"testo":"ricordami","allegati":[{"tipo":"cosa_di_domani"},{"tipo":"testo","testo":"ciao"}]},{"rotta":true},{"quando":5,"testo":"il latte","allegati":[]}]"""
        val lette = lasciateDaTesto(scritte)
        assertEquals(listOf(Bozza.Lasciata(7, Bozza.Contenuto("ricordami", listOf(Allegato.Testo("ciao")))), Bozza.Lasciata(5, Bozza.Contenuto("il latte"))), lette)
        assertEquals(lette, lasciateDaTesto(lasciateInTesto(lette)))
        val detta = listOf(Bozza.Lasciata(9, Bozza.Contenuto("detta al microfono", aVoce = true)))
        assertEquals("ripresa dopo, sotto la risposta c'è ancora «Ascolta»", detta, lasciateDaTesto(lasciateInTesto(detta)))
    }

    /** Si salvano col nome che hanno nel codice: uno nuovo si aggiunge qui, uno che sparisce o cambia ferma la lettura. */
    @Test
    fun `i valori fissi salvati per nome hanno ancora quel nome`() {
        fun nomi(valori: List<Enum<*>>) = valori.joinToString(" ") { it.name }
        assertEquals("APP PERSONA CHAT IMPOSTAZIONE FILE PAGINA FILO", nomi(TipoDiVoce.entries))
        assertEquals("NOME UTENTE MODELLO", nomi(Origine.entries))
        assertEquals("RETE CHIAVE CREDITI TETTO POSTO LIMITE ALTRO", nomi(ErroreModello.entries))
        assertEquals("RICERCA QUATTRO_APP RIGA AZIONI",nomi(RigaScelta.Dove.entries))
        assertEquals("APERTA SBAGLIATA RIFIUTATA TIENILA ESCLUSA CHIESTA ABBANDONATA", nomi(RigaScelta.Gesto.entries))
        assertEquals("VERO STIMATO PRENOTATO", nomi(RigaSpesa.Conto.entries))
        assertEquals("DA_SOLA LA_SUA_APP LA_NOTTE", nomi(RigaImparata.Con.entries))
        assertEquals("SUONA SENZA_SUONO DA_PARTE",nomi(RigaNotifica.Esito.entries))
        assertEquals("DOVEVA_SUONARE NON_DOVEVA_SUONARE", nomi(RigaNotifica.Giudizio.entries))
        assertEquals("APERTA TOLTA TOLTA_DALL_APP NON_SI_SA", nomi(RigaNotifica.Fine.entries))
        assertEquals("BANCA PAGAMENTI SALUTE", nomi(RigaNotifica.Riservata.entries))
        assertEquals("SPENTO PERMESSO TELEFONO_SPENTO CHIUSO NON_SI_SA", nomi(RigaBuco.Causa.entries))
        assertEquals("ARRIVO TOLTA", nomi(RigaTempo.Cosa.entries))
        assertEquals("PERSONA CHAT CANALE APP", nomi(RigaFonte.Genere.entries))
        assertEquals("SEMPRE MAI SE RIMESSA FUORI", nomi(RigaFonte.Regola.entries))
        assertEquals("FOTOCAMERA SCHERMATA FOTO", nomi(RigaCodice.Da.entries))
        assertEquals("APERTO PREPARATO COPIATO", nomi(RigaCodice.Fatto.entries))
        assertEquals("UNA SI NO TUA", nomi(RigaRisposta.Tipo.entries))
        assertEquals("NIENTE PRONTA RIFIUTATA IN_MANO AFFIDATA MANDATA PREPARATA COPIATA NON_PARTITA", nomi(RigaRisposta.Stato.entries))
        assertEquals(
            "PERSONE CALENDARIO FOTOCAMERA MICROFONO FOTO_E_FILE FOTO AVVISI USO_DELLE_APP NOTIFICHE NON_DISTURBARE INSTALLARE CASA ASSISTENTE LINK POSIZIONE",
            nomi(Permesso.entries),
        )
    }
}
