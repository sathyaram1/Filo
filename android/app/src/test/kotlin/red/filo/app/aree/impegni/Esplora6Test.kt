package red.filo.app.aree.impegni

import android.app.AlarmManager
import android.provider.CalendarContract
import android.provider.CalendarContract.Instances
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** Sola esplorazione: scrive cosa succede, non asserisce. */
@RunWith(AndroidJUnit4::class)
class Esplora6Test : ConUnTelefono() {
    private val calendario by lazy { Robolectric.buildContentProvider(CalendarioDiProva::class.java).create(CalendarContract.AUTHORITY).get() }
    private val sveglie get() = shadowOf(app.getSystemService(AlarmManager::class.java)).scheduledAlarms.map { it.triggerAtMs.locale().toLocalDateTime() }
    private fun dico(s: Any?) = File("/tmp/esplora6.txt").appendText("$s\n")
    private fun stato(nome: String) {
        dico("  [$nome] ora ${t.ora.locale().toLocalDateTime()}")
        dico("    proposte: ${t.proposte().map { it.testo + " " + it.menu?.voci?.map { v -> v.testo } }}")
        dico("    filo: ${t.righe.map { it.testo + " " + it.parole + (it.disfa?.let { d -> " disfa:" + d.parola } ?: "") + if (it.annullata) " ANNULLATA" else "" }}")
        dico("    suonate: ${suonata().map { it.notification.extras.getCharSequence("android.title").toString() }}  sveglie: $sveglie")
    }
    private fun suona() = runBlocking { t.pezzi.agenda.suona() }
    private fun evento(titolo: String?, da: String, a: String, luogo: String?) {
        t.servizi.permessi.stati[Permesso.CALENDARIO] = StatoPermesso.DATO
        calendario.eventi += mapOf(Instances.EVENT_ID to calendario.eventi.size + 1L, Instances.TITLE to titolo, Instances.BEGIN to il(da), Instances.END to il(a), Instances.EVENT_LOCATION to luogo, Instances.ALL_DAY to 0)
    }
    private fun prova(nome: String, fai: () -> Unit) {
        dico("=== $nome")
        runCatching(fai).onFailure { dico("  ERRORE $it\n${it.stackTraceToString().lines().take(8).joinToString("\n")}") }
    }

    @Test fun `suonato la sera prima, poi a parole`() = prova("Suonato la sera prima, poi a parole") {
        messaggio("domani alle 9 in via Roma 3", letto("Bruni", "domani", "09:00", luogo = "via Roma 3"))
        tocca(testi().single())
        val k = t.impegni().single().chiave
        runBlocking { t.pezzi.mosse.laSeraPrima(k) }; stato("sera prima")
        t.ora = il("2026-12-28T20:00"); suona(); stato("suonato")
        dico("  elenco: ${azione("elenca_promemoria")}")
        dico("  cambia: ${azione("cambia_promemoria", "quale" to "Bruni", "impegno" to "2026-12-29T10:00").toString().take(250)}")
        dico("  togli: ${azione("cambia_promemoria", "quale" to "Bruni", "togli" to true).toString().take(250)}")
        messaggio("anzi facciamo alle 10", letto("Bruni", "", "10:00", tipo = "cambia", di = "a1")); stato("spostato")
        dico("  elenco: ${azione("elenca_promemoria")}")
        t.tocca(t.righe.last(), "Sposta"); stato("accettato")
    }

    @Test fun `disdetto dopo il suono`() = prova("Disdetto dopo il suono") {
        messaggio("alle 16 in via Roma 3", letto("Bruni", "oggi", "16:00", luogo = "via Roma 3"))
        tocca(testi().single())
        t.ora = il("2026-12-28T15:00"); suona(); stato("suonato")
        messaggio("non posso più", letto("Bruni", "", "", tipo = "disdice", di = "a1")); stato("disdetto")
        t.ora = il("2026-12-28T15:20"); stato("dopo")
    }

    @Test fun `fuso perso`() = prova("Due fusi e spostamento") {
        messaggio("alle 15 a Lisbona", letto("Ana", "oggi", "15:00", zona = "Europe/Lisbon", citta = "Lisbona")); stato("arrivato")
        messaggio("facciamo alle 16", letto("Ana", "", "16:00", tipo = "cambia", di = "a1")); stato("spostato senza fuso")
        messaggio("facciamo alle 17", letto("Ana", "", "17:00", tipo = "cambia", di = "a1", zona = "Europe/Lisbon", citta = "Lisbona")); stato("spostato col fuso")
    }

    @Test fun `taxi`() = prova("Taxi all'una") {
        t.ora = il("2026-12-28T23:30")
        messaggio("taxi all'una", letto("Taxi", "non detto", "01:00", luogo = "via Po 3")); stato("arrivato")
        t.ora = il("2026-12-29T00:10"); stato("nell'ora prima")
    }

    @Test fun `due impegni della stessa chat`() = prova("Due impegni e uno spostamento") {
        messaggio("alle 15 e alle 18", letto("Notaio", "oggi", "15:00"), letto("Cena", "oggi", "18:00", luogo = "via Po 3")); stato("arrivati")
        tocca("Notaio alle 15:00 · Ricordamelo")
        messaggio("la cena alle 19", letto("Cena", "", "19:00", tipo = "cambia", di = "a2")); stato("spostata una")
        messaggio("salta tutto", letto("", "", "", tipo = "disdice", di = "a1"), letto("", "", "", tipo = "disdice", di = "a2")); stato("disdetti")
    }

    @Test fun `annulla vecchio dopo un cambio`() = prova("Annulla di una riga vecchia") {
        dico("  metti: ${azione("metti_promemoria", "cosa" to "Leo", "impegno" to "2026-12-28T16:00").toString().take(120)}")
        val e = azione("cambia_promemoria", "quale" to "Leo", "impegno" to "2026-12-28T17:00"); dico("  sposta: ${e.toString().take(120)}")
        val r = (e as red.filo.app.comune.contratti.EsitoAzione.Fatta).ricevuta!!
        val cambia = t.servizi.aree.azioni.first { it.nome == "cambia_promemoria" }
        dico("  si annulla? ${runBlocking { cambia.siAnnullaAncora(r) }}")
        dico("  togli: ${azione("cambia_promemoria", "quale" to "Leo", "togli" to true).toString().take(120)}")
        runBlocking { cambia.annulla(r) }; stato("annullato")
        dico("  elenco: ${azione("elenca_promemoria")}")
    }

    @Test fun `rimetti`() = prova("Due no alla strada e Rimetti") {
        for (n in 1..2) evento("Bruni$n", "2026-12-28T10:4$n", "2026-12-28T12:00", "via Roma $n")
        stato("due strade")
        for (n in 1..2) runBlocking { t.proposte().first().alVia?.invoke() }
        stato("due no")
        evento("Verdi", "2026-12-28T10:50", "2026-12-28T12:00", "via Verdi 3"); stato("terza")
        t.tocca(t.righe.last(), "Rimetti"); stato("rimessa")
    }

    @Test fun `permesso negato`() = prova("Notifiche negate al primo tocco") {
        t.servizi.permessi.stati[Permesso.AVVISI] = StatoPermesso.NEGATO
        messaggio("alle 16", letto("Bruni", "oggi", "16:00")); tocca(testi().single()); stato("negato")
        t.ora = il("2026-12-28T16:01"); stato("passata")
    }

    @Test fun `strada e link`() = prova("Luoghi con link") {
        messaggio("x", letto("A", "oggi", "10:40", luogo = "geo:0,0?q=banca"), chat = "a")
        messaggio("x", letto("B", "oggi", "10:41", luogo = "via Roma 3 bit.ly/abc"), chat = "b")
        messaggio("x", letto("C", "oggi", "10:42", luogo = "intent:#Intent;end"), chat = "c")
        messaggio("x", letto("D", "oggi", "10:43", luogo = "javascript:alert(1)"), chat = "d")
        messaggio("x", letto("E", "oggi", "10:44", luogo = "via Roma 3&mode=d"), chat = "e")
        stato("luoghi")
        tocca(testi().first { it.contains("&mode") })
        dico("    aperto: ${shadowOf(app).nextStartedActivity?.dataString}")
    }

    @Test fun `vecchio promemoria di un mese`() = prova("Tra un anno e oltre") {
        messaggio("x", letto("Esame", "2027-06-15", "09:00")); stato("giugno"); tocca(testi().single()); stato("messo")
        t.ora = il("2027-06-15T08:30"); suona(); stato("suonato")
        t.ora = il("2027-06-23T09:30"); stato("otto giorni dopo"); dico("  righe in tabella ${t.impegni().size}")
    }
}
