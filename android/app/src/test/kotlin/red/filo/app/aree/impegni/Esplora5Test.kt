package red.filo.app.aree.impegni

import android.app.AlarmManager
import android.provider.CalendarContract
import android.provider.CalendarContract.Instances
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.time.LocalTime
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** Sola esplorazione: scrive cosa succede, non asserisce. */
@RunWith(AndroidJUnit4::class)
class Esplora5Test : ConUnTelefono() {
    private val calendario by lazy { Robolectric.buildContentProvider(CalendarioDiProva::class.java).create(CalendarContract.AUTHORITY).get() }
    private val sveglie get() = shadowOf(app.getSystemService(AlarmManager::class.java)).scheduledAlarms.map { it.triggerAtMs.locale().toLocalDateTime() }
    private fun dico(s: Any?) = File("/tmp/esplora5.txt").appendText("$s\n")
    private fun stato(nome: String) {
        val p = t.proposte()
        dico("  [$nome] ora ${t.ora.locale().toLocalDateTime()}")
        dico("    proposte: ${p.map { it.testo + " (" + it.ordine + ")" }}")
        p.forEach { dico("      menu: ${it.menu?.titolo} | ${it.menu?.spiegazione?.replace("\n", " / ")} | ${it.menu?.voci?.map { v -> v.testo }} | cosa ${it.menu?.cosa != null} | ${it.menu?.inFondo?.map { v -> v.testo }}") }
        dico("    filo: ${t.righe.map { it.testo + " " + it.parole + (it.disfa?.let { d -> " disfa:" + d.parola } ?: "") + " perche:" + it.perche }}")
        dico("    suonate: ${suonata().map { it.notification.extras.getCharSequence("android.title").toString() + " / " + it.notification.extras.getCharSequence("android.text") + " " + it.notification.actions?.map { a -> a.title } }}")
        dico("    sveglie: $sveglie")
    }
    private fun suona() = runBlocking { t.pezzi.agenda.suona() }
    private fun evento(titolo: String?, da: String, a: String, luogo: String?, intero: Boolean = false) {
        t.servizi.permessi.stati[Permesso.CALENDARIO] = StatoPermesso.DATO
        calendario.eventi += mapOf(Instances.EVENT_ID to calendario.eventi.size + 1L, Instances.TITLE to titolo, Instances.BEGIN to il(da), Instances.END to il(a), Instances.EVENT_LOCATION to luogo, Instances.ALL_DAY to if (intero) 1 else 0)
    }
    private fun prova(nome: String, fai: () -> Unit) {
        dico("=== $nome")
        runCatching(fai).onFailure { dico("  ERRORE $it\n${it.stackTraceToString().lines().take(12).joinToString("\n")}") }
    }

    @Test fun `rimandato oltre l'ora`() = prova("Fra 10 minuti dopo l'ora dell'impegno") {
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        tocca("Bruni alle 16:00 · Ricordamelo")
        val k = t.impegni().single().chiave
        runBlocking { t.pezzi.mosse.minutiPrima(k, 0) }
        stato("all'ora")
        t.ora = il("2026-12-28T16:00"); suona(); stato("suonato alle 16")
        runBlocking { t.pezzi.mosse.fraPoco(k) }; stato("rimandato")
        t.ora = il("2026-12-28T16:10"); suona(); stato("alle 16:10")
    }

    @Test fun `anticipi`() = prova("Cambia anticipo") {
        messaggio("giovedì alle 9 in via Roma 3", letto("Bruni", "giovedì", "09:00", luogo = "via Roma 3"))
        tocca(testi().single())
        stato("messo")
        t.tocca(t.righe.last(), "Cambia anticipo"); stato("scelte")
        t.tocca(t.righe.last(), "La sera prima, alle 20:00"); stato("sera prima")
        t.ora = il("2026-12-30T20:00"); suona(); stato("suonato la sera prima")
        t.ora = il("2026-12-31T08:10"); stato("un'ora prima")
    }

    @Test fun `anticipo oggi`() = prova("Cambia anticipo per un impegno vicino") {
        messaggio("alle 10:20", letto("Bruni", "oggi", "10:20"))
        tocca(testi().single()); stato("messo")
        t.tocca(t.righe.last(), "Cambia anticipo"); stato("scelte")
        t.ora = il("2026-12-28T10:15")
        t.tocca(t.righe.last(), "10 minuti prima"); suona(); stato("scelta passata")
    }

    @Test fun `cambia ora con promemoria`() = prova("Cambia ora di un promemoria messo") {
        messaggio("alle 16 in via Roma 3", letto("Bruni", "oggi", "16:00", luogo = "via Roma 3"))
        tocca(testi().single())
        val k = t.impegni().single().chiave
        dico("  esito ${runBlocking { t.pezzi.mosse.cambiaOra(k, LocalTime.of(18, 0)) }}"); stato("alle 18")
        dico("  esito passata ${runBlocking { t.pezzi.mosse.cambiaOra(k, LocalTime.of(9, 0)) }}"); stato("alle 9 già passata")
        t.annullaLUltima(); stato("annullato")
    }

    @Test fun `testi strani`() = prova("Testi strani") {
        messaggio("a", letto("<b>Bruni</b> & 🎉 co.", "oggi", "16:00"), chat = "a")
        messaggio("b", letto("   ", "oggi", "17:00"), chat = "b")
        messaggio("c", letto("Riunione straordinaria del consiglio di amministrazione della società cooperativa agricola di San Giovanni in Persiceto con tutti i soci", "domani", "11:00", luogo = "Palazzo della Regione, via dei Mille 21, interno 4, scala B, terzo piano, 40121 Bologna BO, Italia, vicino alla fermata"), chat = "c")
        messaggio("d", letto("Visita", "31 febbraio", "11:00"), chat = "d")
        messaggio("e", letto("Visita", "oggi", "25:00"), chat = "e")
        messaggio("f", letto("Cena", "2028-05-01", "20:00"), chat = "f")
        stato("tutti")
        t.proposte().first { it.testo.startsWith("Riunione") }.let { runBlocking { it.alTocco() } }; stato("lungo messo")
    }

    @Test fun `doppio tocco e tolto dal filo`() = prova("Doppio tocco, poi Togli dal filo") {
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        val p = t.proposte().single()
        runBlocking { p.alTocco(); p.alTocco() }; stato("due tocchi")
        runBlocking { t.filo.togli(t.filo.eventi.last().id) }; stato("riga tolta dal filo")
        dico("  elenco: ${azione("elenca_promemoria").frase}")
        t.ora = il("2026-12-28T15:30"); suona(); stato("all'avviso")
    }

    @Test fun `calendario`() = prova("Calendario e strada") {
        t.ora = il("2026-12-28T15:10")
        evento("Tutto il giorno", "2026-12-28T00:00", "2026-12-29T00:00", "via Roma 1", intero = true)
        evento("Meet", "2026-12-28T16:00", "2026-12-28T17:00", "Google Meet")
        evento("Teams", "2026-12-28T15:50", "2026-12-28T17:00", "Riunione di Microsoft Teams; Sala 3")
        evento("Stadio", "2026-12-28T16:05", "2026-12-28T17:00", "Stadio Olimpico")
        evento("Ristorante", "2026-12-28T16:01", "2026-12-28T17:00", "Trattoria da Gino, Piazza Dante, Roma")
        evento("Albergo", "2026-12-28T16:02", "2026-12-28T17:00", "Hotel Bristol, 12 Baker Street, London")
        evento(null, "2026-12-28T16:03", "2026-12-28T17:00", "Corso Buenos Aires 10")
        evento("In corso", "2026-12-28T15:00", "2026-12-28T17:00", "via Po 1")
        evento("Tedesco", "2026-12-28T16:04", "2026-12-28T17:00", "Hauptstraße 5, Berlin")
        evento("Viale", "2026-12-28T16:06", "2026-12-28T17:00", "V.le Monza 12, Milano")
        evento("Ospedale", "2026-12-28T16:07", "2026-12-28T17:00", "Ospedale Niguarda, Milano")
        stato("ora prima")
        dico("  lettura: ${azione("leggi_calendario", "dal" to "2026-12-28", "al" to "2026-12-28").frase}")
        dico("  lettura storta: ${azione("leggi_calendario", "dal" to "2026-12-30", "al" to "2026-12-28").frase}")
        dico("  lettura lunga: ${azione("leggi_calendario", "dal" to "2026-12-28", "al" to "2027-12-28").frase.take(600)}")
        dico("  lettura vuota: ${azione("leggi_calendario").frase.take(600)}")
    }

    @Test fun `luoghi nei messaggi`() = prova("Luoghi nei messaggi") {
        t.ora = il("2026-12-28T15:10")
        for ((i, l) in listOf("Stadio Olimpico", "bar centrale", "piazza Duomo", "da Gino, via Po 3", "campo di via Po", "Hauptstraße 5, Berlin", "12 Baker Street", "Rue de Rivoli 5", "C.so Francia 1", "loc. Il Poggio 4", "strada provinciale 12 km 3", "Km 0").withIndex())
            messaggio("x$i", letto("Cosa$i", "oggi", "16:0${i % 10}", luogo = l), chat = "c$i")
        stato("luoghi")
    }

    @Test fun `permesso tolto`() = prova("Permesso degli avvisi tolto") {
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        tocca(testi().single())
        t.proposte()
        t.servizi.permessi.stati[Permesso.AVVISI] = StatoPermesso.NEGATO; stato("tolto")
        t.servizi.permessi.stati[Permesso.AVVISI] = StatoPermesso.DATO; stato("ridato")
        t.servizi.permessi.stati[Permesso.AVVISI] = StatoPermesso.NEGATO; stato("ritolto")
        t.proposte().firstOrNull()?.let { runBlocking { it.alVia?.invoke() } }; stato("mandata via")
        t.ora = il("2026-12-28T15:30"); suona(); stato("all'ora dell'avviso")
    }

    @Test fun `due insieme`() = prova("Due promemoria alla stessa ora") {
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        messaggio("alle 16 dentista", letto("Dentista", "oggi", "16:00"), chat = "Studio")
        tocca("Bruni alle 16:00 · Ricordamelo"); tocca("Dentista alle 16:00 · Ricordamelo"); stato("messi")
        t.ora = il("2026-12-28T15:30"); suona(); stato("suonati")
        t.ora = il("2026-12-28T16:30"); suona(); stato("dopo l'ora")
        t.ora = il("2026-12-30T16:30"); suona(); stato("due giorni dopo")
        dico("  impegni in tabella ${t.impegni().map { it.cosa }}")
    }

    @Test fun `a parole`() = prova("A parole, casi storti") {
        for (a in listOf(
            arrayOf<Pair<String, Any>>("cosa" to "", "avviso" to "2026-12-28T16:00"), arrayOf("cosa" to "Leo"), arrayOf("cosa" to "Leo", "impegno" to "2026-12-28T09:00"),
            arrayOf("cosa" to "Leo", "impegno" to "2026-12-28T16:00", "avviso" to "2026-12-28T17:00"), arrayOf("cosa" to "Leo", "impegno" to "2026-12-28T16:00", "avviso" to "2026-12-28T09:00"),
            arrayOf("cosa" to "x".repeat(500), "impegno" to "2026-12-29T16:00"), arrayOf("cosa" to "Pastiglia", "avviso" to "domani"), arrayOf("cosa" to "Visita", "impegno" to "2027-06-29T16:00", "avviso" to "2027-06-28T08:00"),
        )) dico("  ${a.toList().toString().take(150)} -> ${azione("metti_promemoria", *a).let { it::class.simpleName + " " + it.frase.take(200) + " " + it }.take(500)}")
        stato("dopo")
        dico("  elenco: ${azione("elenca_promemoria").frase}")
        dico("  cambia ignoto: ${azione("cambia_promemoria", "quale" to "zebra", "togli" to true).frase}")
        dico("  cambia vuoto: ${azione("cambia_promemoria", "quale" to "", "togli" to true).frase}")
        dico("  cambia niente: ${azione("cambia_promemoria", "quale" to "Visita").frase}")
        dico("  cambia solo avviso: ${azione("cambia_promemoria", "quale" to "Visita", "avviso" to "2027-06-29T15:00").frase}")
        dico("  cambia luogo/cosa: ${azione("cambia_promemoria", "quale" to "Visita", "impegno" to "2027-06-30T10:00").frase}")
    }

    @Test fun `ripetuto a parole`() = prova("Stesso promemoria chiesto due volte") {
        dico(azione("metti_promemoria", "cosa" to "Prendere Leo", "impegno" to "2026-12-28T16:00").frase)
        dico(azione("metti_promemoria", "cosa" to "Prendere Leo", "impegno" to "2026-12-28T16:00").frase)
        dico(azione("metti_promemoria", "cosa" to "Prendere Leo", "impegno" to "2026-12-28T18:00").frase)
        stato("dopo")
    }

    @Test fun `messaggio cancellato`() = prova("Messaggio cancellato dal mittente prima del tocco") {
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        val id = runBlocking { t.pezzi.agenda.messaggi(t.impegni().single()).single().id }
        runBlocking { t.servizi.archivio.notifiche().nascondi(listOf(id), true) }; stato("cancellato")
    }

    @Test fun `spostato piu volte e nel passato`() = prova("Spostato in passato, a domani, solo il giorno") {
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        tocca(testi().single())
        messaggio("domani invece", letto("", "domani", "", tipo = "cambia", di = "a1")); stato("solo giorno")
        messaggio("anzi alle 9 di stamattina", letto("", "oggi", "09:00", tipo = "cambia", di = "a1")); stato("nel passato")
        messaggio("ok torna alle 16 di oggi", letto("", "oggi", "16:00", tipo = "cambia", di = "a1")); stato("tornato uguale")
    }

    @Test fun `mezzanotte`() = prova("Notte") {
        t.ora = il("2026-12-28T23:30")
        messaggio("alle 0:15 ti chiamo", letto("Chiamata", "domani", "00:15")); stato("0:15 di domani")
        tocca(testi().single()); stato("messo")
        messaggio("alle 1", letto("Taxi", "", "01:00", luogo = "via Po 3"), chat = "Taxi"); stato("giorno non detto, ora già passata oggi")
    }

    @Test fun `spegni tutto`() = prova("Interruttore spento con un promemoria messo") {
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        tocca(testi().single())
        t.servizi.impostazioni.scrivi(Impegni.MESSAGGI, false); stato("spento")
        t.ora = il("2026-12-28T15:30"); suona(); stato("suona lo stesso")
    }

    @Test fun `voci di pagina`() = prova("Pagina") {
        Impegni.vociDiPagina(t.servizi).forEach { dico("  $it") }
    }
}
