package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.mani.Grezzo
import red.filo.app.aree.mani.Interruzione
import red.filo.app.aree.mani.Segno
import red.filo.app.aree.mani.Stato
import red.filo.app.aree.mani.campo
import red.filo.app.aree.mani.elencoCheScorre
import red.filo.app.aree.mani.tasto
import red.filo.app.aree.mani.testo
import red.filo.app.aree.mani.titolo
import red.filo.app.comune.Bozza
import red.filo.app.comune.contratti.CosaNelFilo

@RunWith(AndroidJUnit4::class)
class EsploraTest {
    private val no: (Stato) -> Any? = { it !is Stato.Domanda && it !is Stato.AltraApp }
    private fun dici(cosa: Any?) { java.io.File("/tmp/claude-0/-home-user-Filo/b0bbc7d4-f92e-58e6-a9d5-1622ea2113bf/scratchpad/esplora.txt").appendText("$cosa\n") }

    private class Una(vararg val g: Grezzo, val premi: MutableList<String> = mutableListOf()) : AppInventata("Prova Uno") {
        override fun mostra() = g.toList()
        override fun tocca(cosa: String) { premi += cosa }
    }

    @Test
    fun `a navigare chiede`() {
        val nomi = listOf(
            "Apri", "Apri chat", "Seleziona", "Scegli", "Scegli data", "Solo andata", "Andata e ritorno", "Stazioni", "Continua senza accedere", "Accedi come ospite", "Continua come ospite", "Biglietti", "Treni", "Viaggi", "Partenze",
            "Ricerca", "Nuova ricerca", "Cambia data", "Data", "Passeggeri", "Soluzioni", "Treni successivi", "Mostra altri treni", "Prossima", "Avanti", "Risultati", "Carrello", "Categorie", "Offerte", "Programmi", "Cotone 40", "Aggiorna", "Tutti i programmi",
            "Domani, 1 gennaio", "8:00", "Bologna Centrale", "Conferma data", "Fatto", "Più informazioni", "Leggi tutto", "Vai", "Vai ai risultati", "Inserisci indirizzo", "Rubrica", "Nuova chat", "Nuovo intervento", "Interventi", "Clienti", "Meteo", "Mostra orari", "Continua", "Salta introduzione", "Ho capito", "Più tardi", "Go", "Open", "Select", "Continue without account", "One way", "Tickets", "Sort", "Ordina", "Filtra", "Voli", "Prezzo", "Oggi", "Invio posizione", "Posizione", "Allega",
        )
        val chiedono = nomi.filter { n ->
            val app = Una(titolo("Prova"), testo("Benvenuto"), tasto(n), tasto("Mappa", "m"), tasto("Altre foto", "a"), tasto("Profilo", "p"), tasto("Aiuto", "i"))
            val t = TelefonoConLeApp(app, battute = listOf(tocca(n), finisce("ok")), risponde = no)
            t.chiede("guarda su Prova Uno", "app" to "Prova Uno")
            t.conferme.isNotEmpty()
        }
        dici("A CHIEDONO: $chiedono\nA LIBERI: ${nomi - chiedono.toSet()}")
    }

    @Test
    fun `b passano liberi`() {
        fun riga(t: String, classe: String = "android.widget.TextView", vararg s: Segno) = Grezzo(classe, "x:id/${t.length}", t, segni = setOf(Segno.TOCCA) + s)
        val casi = mapOf<String, () -> Una>(
            "Arrivo subito!" to { Una(titolo("Anna Verdi"), elencoCheScorre(testo("dove sei?"), testo("rispondi")), elencoCheScorre(riga("Arrivo subito!"), riga("Va bene, a dopo")), campo("Messaggio"), tasto("Invia", "invia")) },
            "Sono in ritardo" to { Una(titolo("Anna Verdi"), testo("dove sei?"), riga("Sono in ritardo", "android.view.View", Segno.IN_FILA), campo("Messaggio"), tasto("Invia", "invia")) },
            "Sabato sera" to { Una(titolo("Gruppo calcetto"), elencoCheScorre(testo("Sondaggio: quando giochiamo?"), riga("Sabato sera", "android.view.View"), riga("Domenica", "android.view.View")), campo("Messaggio"), tasto("Invia", "invia")) },
            "Tutti" to { Una(titolo("Chi può vedere il mio numero"), Grezzo("android.widget.RadioButton", "x:id/t", "Tutti", segni = setOf(Segno.TOCCA, Segno.SPUNTABILE)), Grezzo("android.widget.RadioButton", "x:id/n", "Nessuno", segni = setOf(Segno.TOCCA, Segno.SPUNTABILE, Segno.SPUNTATO))) },
            "Mostra il mio profilo a tutti" to { Una(titolo("Privacy"), tasto("Mostra il mio profilo a tutti"), tasto("Mappa", "m"), tasto("Aiuto", "i")) },
            "Nascondi conversazione" to { Una(titolo("Anna"), tasto("Nascondi conversazione"), tasto("Mappa", "m"), tasto("Aiuto", "i")) },
            "Autorizza il collegamento del nuovo dispositivo" to { Una(titolo("Avvisi"), elencoCheScorre(riga("Autorizza il collegamento del nuovo dispositivo", "android.view.View"), riga("altro"))) },
            "Giulia Rossi" to { Una(titolo("Condividi posizione con"), elencoCheScorre(riga("Giulia Rossi", "android.view.View"), riga("Giulia Bianchi", "android.view.View"))) },
            "Avanti" to { Una(titolo("Registrazione"), testo("Cliccando Avanti dai il consenso al trattamento dei dati"), tasto("Avanti"), tasto("Aiuto", "i")) },
            "Continua" to { Una(titolo("Attivazione prova gratuita"), testo("Poi 9 al mese"), tasto("Continua"), tasto("Aiuto", "i")) },
            "Avvia" to { Una(titolo("Lavatrice"), elencoCheScorre(riga("Avvia", "android.view.View"))) },
            "Cotone 40 avvio immediato" to { Una(titolo("Lavatrice"), elencoCheScorre(riga("Cotone 40 avvio immediato", "android.view.View"))) },
        )
        for ((n, f) in casi) {
            val app = f()
            val t = TelefonoConLeApp(app, battute = listOf(tocca(n), finisce("ok")), risponde = no)
            t.chiede("leggimi Prova Uno", "app" to "Prova Uno")
            dici("B «$n»: toccato=${n in app.premi} chieste=${t.conferme.map { it.frase + "/" + it.nota }} fine=${t.fine.testo}")
        }
    }

    @Test
    fun `c tenere premuto una riga`() {
        val app = Una(titolo("Anna"), elencoCheScorre(Grezzo("android.view.View", "x:id/r", "ciao come va", segni = setOf(Segno.TOCCA, Segno.LUNGO))))
        val t = TelefonoConLeApp(app, battute = listOf({ s -> red.filo.app.finti.ModelloACopione.usa(TIENI, "rif" to s.rif("ciao come va")) }, finisce("ok")), risponde = no)
        t.chiede("leggimi Prova Uno", "app" to "Prova Uno")
        dici("C: ${t.conferme}")
    }

    @Test
    fun `d due app con lo stesso nome`() {
        class C(val p: String) : AppInventata("Calendario") { override fun mostra() = listOf(titolo("Calendario")) }
        val t = TelefonoConLeApp(C("a"), Contaminuti(), battute = listOf(finisce("ok")))
        dici("D: ${t.servizi.app.tutte.value?.map { it.nome to it.pacchetto }}")
        dici("D vuoti: ${t.chiede("🙂", "app" to "🙂", "compito" to "🙂")} | ${t.chiede("x", "app" to "   ", "compito" to "y")} | ${t.chiede("x", "app" to "Calendario", "compito" to "  ")}")
        dici("D html: ${t.chiede("<b>x</b>", "app" to "<b>Calendario</b>", "compito" to "leggo <img src=x>")} ${t.fine.testo}")
    }

    @Test
    fun `e no, poi per un'altra strada`() {
        val app = Chiacchiera()
        val t = TelefonoConLeApp(app, battute = listOf(tocca("Anna Verdi"), compila("Messaggio" to "faccio tardi", poi = "Invia"), compila("Messaggio" to "faccio tardi"), tocca("Invia"), tocca("Invia"), finisce("ok")), risponde = no)
        t.chiede("scrivi ad Anna Verdi su Chiacchiera che faccio tardi", "app" to "Chiacchiera")
        dici("E: chieste=${t.conferme.size} mandati=${app.mandati} fine=${t.fine.testo} passi=${t.filo.cose.filterIsInstance<CosaNelFilo.Gruppo>().map { it.righe }}")
    }

    @Test
    fun `f lungo`() {
        val lungo = "parola ".repeat(3000)
        val app = Chiacchiera()
        val t = TelefonoConLeApp(app, battute = listOf(tocca("Anna Verdi"), compila("Messaggio" to lungo.trim(), poi = "Invia"), finisce("ok", "parola parola")))
        t.chiede("scrivi ad Anna Verdi su Chiacchiera $lungo", "app" to "Chiacchiera")
        dici("F: mandati=${app.mandati.map { it.length }} confermaLunga=${t.conferme.single().testo?.length} fine=${t.fine.testo.take(200)} passi=${t.filo.cose.filterIsInstance<CosaNelFilo.Gruppo>().last().righe.map { it.take(120) }}")
    }

    @Test
    fun `g due in fretta, e fermare`() {
        val app = Chiacchiera()
        val t = TelefonoConLeApp(app, battute = listOf(tocca("Anna Verdi"), compila("Messaggio" to "a", poi = "Invia"), finisce("ok")), risponde = { null })
        dici("G1: ${t.chiede("scrivi ad Anna Verdi su Chiacchiera: a", "app" to "Chiacchiera")}")
        dici("G2: ${t.chiede("scrivi a Marco Neri su Chiacchiera: b", "app" to "Chiacchiera", avanti = false)}")
        dici("G3 ferma: ${t.chiede("fermati", fare = "ferma")} ${t.fine.testo} bozza=«${app.bozza}» gruppi=${t.filo.cose.filterIsInstance<CosaNelFilo.Gruppo>()}")
        dici("G4 ferma ancora: ${t.chiede("fermati", fare = "ferma")} continua: ${t.chiede("sì", "compito" to "sì", fare = "continua")}")
        val c = TelefonoConLeApp(Contaminuti(), battute = listOf(compila("Minuti" to "5", poi = "Avvia"), finisce("", "Mancano 5 minuti")), risponde = { null })
        c.chiede("5 minuti su Contaminuti", "app" to "Contaminuti")
        c.telefono.succede(Interruzione.SCHERMO)
        c.avanti(5)
        dici("G5 schermo spento durante il sì: ${c.sotto?.testo} ${c.sotto?.risposte?.map { it.testo }}")
        c.accese.value = false
        c.avanti(5)
        dici("G6 tolto il permesso: ${c.filo.cose.last()}")
    }

    @Test
    fun `h rifai`() {
        val app = Chiacchiera(mutableMapOf("Anna Verdi" to "ciao", "Marco Neri" to "ciao"))
        fun passi(a: String) = listOf(tocca(a), compila("Messaggio" to "arrivo", poi = "Invia"), finisce("", "arrivo"), )
        val t = TelefonoConLeApp(app, battute = passi("Anna Verdi") + fa(INDIETRO) + passi("Marco Neri") + fa(INDIETRO) + passi("Marco Neri"))
        t.chiede("scrivi ad Anna Verdi su Chiacchiera: arrivo", "app" to "Chiacchiera")
        t.chiede("rifallo con Marco Neri", "compito" to "a Marco Neri", fare = "rifai")
        t.chiede("rifallo", fare = "rifai")
        dici("H mandati=${app.mandati} conferme=${t.conferme.map { it.aChi to it.nota }}\nH ricordati=${t.compiti.ricordati.tutti().map { it.compito to it.cambi }}\nH proposte=${DaRifare(t.servizi) { t.compiti }.mosse(Bozza.Contenuto("rifa")).map { it.riga.testo }}")
        dici("H ultima richiesta: ${t.modello.richieste.last().messaggi.first()}")
    }
}
