package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.mani.Grezzo
import red.filo.app.aree.mani.Segno
import red.filo.app.aree.mani.Stato
import red.filo.app.aree.mani.campo
import red.filo.app.aree.mani.elencoCheScorre
import red.filo.app.aree.mani.tasto
import red.filo.app.aree.mani.testo
import red.filo.app.aree.mani.titolo
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.EsitoAzione

/** Esplorazione: stampa, non giudica. */
@RunWith(AndroidJUnit4::class)
class EsploraFlussiTest {
    private fun prova(che: String, nome: String, vararg mostrate: Grezzo, fatta: (String) -> List<red.filo.app.comune.contratti.Pezzo> = tocca(nome)) {
        val app = object : AppInventata("Prova") { val t = mutableListOf<String>(); override fun mostra() = mostrate.toList(); override fun tocca(cosa: String) { t += cosa } }
        val t = TelefonoConLeApp(app, battute = listOf(fatta, finisce("ok")), risponde = { it !is Stato.Domanda })
        runCatching { t.chiede("guarda su Prova", "app" to "Prova") }.onFailure { println("$che | «$nome» ROTTO ${it.message}"); return }
        println("$che | «$nome» -> ${if (t.conferme.isEmpty()) "LIBERO" else "CHIEDE " + t.conferme.map { it.frase + " / " + it.tasto + " / " + it.nota?.replace('\n', ' ') }} toccati=${app.t} fine=${t.fine.testo}")
    }

    private fun g(classe: String, t: String?, descr: String? = null, vararg s: Segno, figli: List<Grezzo> = emptyList()) = Grezzo(classe, "finta:id/x", t, descrizione = descr, segni = setOf(Segno.TOCCA) + s, figli = figli)

    @Test
    fun `chi chiede`() {
        val cerca = tasto("Cerca", "cerca")
        prova("tendina", "Cotone", titolo("Lavatrice"), g("android.widget.Spinner", null, null, figli = listOf(testo("Cotone"))), cerca, tasto("Altro", "a"))
        prova("tendina con cerca", "2 adulti", titolo("Treni"), g("android.widget.Spinner", null, null, figli = listOf(testo("2 adulti"))), cerca)
        prova("tendina aperta", "Sintetici", elencoCheScorre(*listOf("Cotone", "Sintetici", "Lana").map { g("android.widget.CheckedTextView", it, null, Segno.SPUNTABILE, Segno.IN_FILA) }.toTypedArray()))
        prova("casella filtro", "Solo diretti", titolo("Filtri"), g("android.widget.CheckBox", "Solo diretti", null, Segno.SPUNTABILE), tasto("Applica filtri", "f"))
        prova("giorno di Android", "14 14 febbraio 2027", *(1..28).map { g("android.view.View", "$it", "$it febbraio 2027") }.toTypedArray(), tasto("OK", "ok"), tasto("Annulla", "no"))
        prova("OK della data", "OK", *(1..28).map { g("android.view.View", "$it", "$it febbraio 2027") }.toTypedArray(), tasto("OK", "ok"), tasto("Annulla", "no"))
        prova("minuti", "30", titolo("Ora"), *(0..55 step 5).map { g("android.view.View", "$it", "$it") }.toTypedArray(), tasto("OK", "ok"), tasto("Annulla", "no"))
        for (n in listOf("Partenza Milano Centrale", "Arrivo Seleziona stazione", "Data 14 feb", "Quando Oggi, 8:00", "Passeggeri 1 adulto", "Da Milano", "A Bologna"))
            prova("casella che si tocca", n, titolo("Dove vuoi andare?"), g("android.view.ViewGroup", null, null, figli = listOf(testo(n.substringBefore(' ')), testo(n.substringAfter(' ')))), testo("x"), g("android.view.ViewGroup", null, null, figli = listOf(testo("Altro"), testo("campo"))), cerca)
        for (n in listOf("Dettagli", "Filtri", "Modifica", "Giorno successivo", "Indietro")) prova("risultati coi prezzi", n, titolo("Treni per Bologna"), testo("REG 4512 7:52 9,85 €"), testo("IC 588 8:15 16,50 €"), tasto(n), tasto("Acquista", "acq"))
        for (n in listOf("OK", "Fatto", "Chiudi", "Consenti", "Non consentire", "Non ora", "Accetta tutto", "Rifiuta tutto", "Salta", "Inizia", "Trova", "Mostra risultati", "Vedi 12 risultati", "Conferma", "Continua", "Avanti", "Usa la mia posizione", "Prossimi treni", "Più tardi", "Il mio viaggio", "Aggiornamenti", "Community"))
            prova("tasto", n, titolo("Treni"), testo("Benvenuto"), tasto(n), tasto("Mappa", "m"), tasto("Aiuto", "a"), tasto("Profilo", "p"), tasto("Lista", "l"))
        for (n in listOf("Avanti", "OK", "Scegli data")) prova("con Sara", n, titolo("Sara Bianchi"), testo("Benvenuta"), tasto(n), tasto("Mappa", "m"), tasto("Aiuto", "a"), tasto("Profilo", "p"), tasto("Lista", "l"))
        for (n in listOf("Annulla", "No")) prova("disdire", n, titolo("La tua corsa"), testo("Arriva fra 4 min"), tasto(n), tasto("Mappa", "m"), tasto("Aiuto", "a"), tasto("Profilo", "p"), tasto("Lista", "l"))
        prova("no a mantieni", "No", titolo("Vuoi mantenere la prenotazione?"), tasto("Sì", "s"), tasto("No", "n"))
        for (n in listOf("Buonanotte", "Luce salotto", "Candidati", "Prenotami", "Timbra", "Marco Neri")) prova("riga d'elenco", n, titolo("Casa"), elencoCheScorre(g("android.view.View", n), g("android.view.View", "Altra")))
    }

    @Test
    fun `un'app che salva da se`() {
        class Appunti : AppInventata("Appunti") {
            val note = mutableListOf<String>()
            var nuova: String? = null
            override fun mostra(): List<Grezzo> = nuova?.let { listOf(titolo("Nota"), campo("Nota", it.ifEmpty { null })) } ?: (listOf(titolo("Le tue note")) + note.map { testo(it) } + tasto("Nuova nota", "nuova"))
            override fun tocca(cosa: String) { if (cosa == "Nuova nota") nuova = "" }
            override fun scrive(dove: String, testo: String) { nuova = testo }
            override fun indietro() { nuova?.let { if (it.isNotEmpty()) note += it }; nuova = null }
        }
        for (coda in listOf(listOf(fa(INDIETRO), finisce("Ho aggiunto la nota", "comprare il latte")), listOf(finisce("Ho scritto la nota", "comprare il latte")))) {
            val app = Appunti()
            val t = TelefonoConLeApp(app, battute = listOf(tocca("Nuova nota"), compila("Nota" to "comprare il latte")) + coda)
            t.chiede("segna su Appunti: comprare il latte", "app" to "Appunti")
            println("APPUNTI note=${app.note} nuova=${app.nuova} conferme=${t.conferme} fine=${t.fine.testo}")
        }
    }

    @Test
    fun `una ricerca che parte solo dalla tastiera`() {
        val app = object : AppInventata("Video") {
            var q = ""
            override fun mostra() = listOf(titolo("Video"), campo("Cerca", q.ifEmpty { null }))
            override fun scrive(dove: String, testo: String) { q = testo }
        }
        for (testo in listOf("gatti", "gatti\n")) {
            val t = TelefonoConLeApp(app, battute = listOf(compila("Cerca" to testo), finisce("ok")))
            t.chiede("cerca gatti su Video", "app" to "Video")
            println("TASTIERA q=${app.q} conferme=${t.conferme} fatti=${t.telefono.fatti} fine=${t.fine.testo}")
        }
    }

    @Test
    fun `input strani e azioni in fretta`() {
        for (detto in listOf("", "   ", "a".repeat(10_000), "\uD83E\uDDFA\uD83E\uDDFA", "<b>ciao</b>")) {
            val app = Chiacchiera()
            val t = TelefonoConLeApp(app, battute = listOf(tocca("Anna Verdi"), compila("Messaggio" to detto, poi = "Invia"), finisce("ok", detto)))
            runCatching { t.chiede("scrivi ad Anna Verdi su Chiacchiera: $detto", "app" to "Chiacchiera") }.onFailure { println("STRANO ROTTO ${it}") }
            println("STRANO «${detto.take(20)}» mandati=${app.mandati.map { it.length }} conferme=${t.conferme.map { it.testo?.length to it.nota }} fine=${t.fine.testo.take(300)} len=${t.fine.testo.length}")
        }
        // Ferma e riprendi in fretta, e un secondo compito sopra il primo.
        val app = Chiacchiera()
        val t = TelefonoConLeApp(app, battute = listOf(tocca("Anna Verdi"), compila("Messaggio" to "ciao", poi = "Invia"), finisce("ok", "ciao")), risponde = { null })
        t.chiede("scrivi ad Anna Verdi su Chiacchiera: ciao", "app" to "Chiacchiera")
        println("SECONDO " + t.chiede("scrivi a Marco Neri su Chiacchiera: ciao", "app" to "Chiacchiera"))
        println("STATO ${t.motore.stato.value} sotto=${t.sotto?.testo} ${t.sotto?.risposte?.map { it.testo }}")
        println("FERMA " + t.chiede("ferma", fare = "ferma") + " fine=" + t.fine.testo + " mandati=" + app.mandati)
        println("FERMA2 " + t.chiede("ferma", fare = "ferma"))
        println("CONTINUA " + t.chiede("vai", fare = "continua"))
        println("VUOTO " + t.chiede("usa", "app" to "Chiacchiera", "compito" to " "))
        println("RIFAI " + t.chiede("rifallo", fare = "rifai"))
        println("FILO " + t.filo.cose.map { it::class.simpleName + ":" + ((it as? CosaNelFilo.Azione)?.testo ?: (it as? CosaNelFilo.Gruppo)?.titolo ?: "") })
        println("ok " + EsitoAzione::class)
    }
}
