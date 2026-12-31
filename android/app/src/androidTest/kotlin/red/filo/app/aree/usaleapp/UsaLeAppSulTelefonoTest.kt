package red.filo.app.aree.usaleapp

import android.os.SystemClock
import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.mani.ConLeMani
import red.filo.app.aree.mani.Motore
import red.filo.app.aree.mani.PROVA
import red.filo.app.aree.mani.Stato
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.comune.lavoro.Attrezzi
import red.filo.app.comune.lavoro.Avvisi
import red.filo.app.finti.ModelloACopione
import red.filo.app.finti.ModelloACopione.Companion.usa

private const val OROLOGIO = "com.google.android.deskclock"
private const val RUBRICA = "com.google.android.contacts"
private const val DIARIO = "UsaLeAppProva"

/** Compiti interi su app vere, con un modello che segue un copione: tutto il resto è quello che gira sul telefono di chi usa Filo. */
@RunWith(AndroidJUnit4::class)
class UsaLeAppSulTelefonoTest : ConLeMani() {
    override val altre = listOf(OROLOGIO, RUBRICA)
    private lateinit var compiti: Compiti

    /** → le conferme chieste sulla striscia. [si]: come si risponde. */
    private fun fai(pacchetto: String, compito: String, vararg battute: (String) -> List<Pezzo>, si: (Stato.Domanda) -> Unit = { Thread.sleep(Motore.SVELTO + 100); motore.rispondi(it, true) }): List<Stato.Domanda> {
        val copione = ModelloACopione(*battute)
        val coi = object : Servizi by servizi { override val modello: Modello = copione }
        compiti = Compiti(coi, Attrezzi(MutableStateFlow(true), flowOf(Unit), Avvisi.Nessuno), servizi.aree.appGuidate!!)
        UsaLeApp.usa(servizi, compiti)
        val da = SystemClock.elapsedRealtime()
        // Il filo ne dà solo le ultime duecento, e le altre prove ne hanno già scritte: si guarda ciò che viene dopo questa.
        val gruppo = runBlocking { compiti.comincia(CompitoApp.Richiesto(compito, compito, true, pacchetto, true)) }.let { (id, no) -> assertEquals(null, no); id!! }
        var gia: Stato? = null
        val esito = runCatching {
            finche("«$compito» finisce", 60_000) {
                val s = motore.stato.value
                if (s is Stato.Domanda && s !== gia) { gia = s; si(s) }
                righe().any { it.id > gruppo && it.cosa is CosaNelFilo.Azione }
            }
        }
        val ms = SystemClock.elapsedRealtime() - da
        val ultima = copione.richieste.lastOrNull()
        MISURA = "MISURA $compito: $ms ms, ${copione.richieste.size} richieste, circa ${peso(copione.richieste)} token in entrata; fissi ${ultima?.istruzioni?.length} | " +
            ultima?.messaggi?.joinToString(" ¶ ") { "$it".replace("\n", " | ").take(3_500) } + " | RIGHE: ${righe().takeLast(3)} | SOTTO: ${runBlocking { compiti.sotto.first() }} | ${esito.exceptionOrNull()}"
        esito.getOrThrow()
        return ms
    }
    private var MISURA = ""

    /** Come si pagano: il nuovo un quarto in più, il riletto un decimo. Un token, tre lettere e mezza. */
    private fun peso(richieste: List<Richiesta>): Long {
        var gia = 0
        return richieste.sumOf { r ->
            val lungo = r.istruzioni.length + r.azioni.sumOf { a -> a.nome.length + a.descrizione.length + a.parametri.sumOf { "$it".length } } + r.messaggi.sumOf { "$it".length }
            ((lungo - gia) * 1.25 + gia * 0.1).also { gia = lungo }
        }.div(3.5).toLong()
    }

    private fun righe() = runBlocking { servizi.filo.flusso().first() }
    private val fine get() = righe().last { it.cosa is CosaNelFilo.Azione }.cosa as CosaNelFilo.Azione

    private fun String.rif(vararg nomi: String): Int? = nomi.firstNotNullOfOrNull { n -> Regex("\\[(\\d+)] [^«\\n]*«$n»").find(this)?.groupValues?.get(1)?.toInt() }

    @After
    fun lascia() {
        InstrumentationRegistry.getInstrumentation().runOnMainSync { compiti.ferma(); servizi.navigazione.allaBase() }
        shell("content delete --uri content://com.android.contacts/raw_contacts --where \"display_name='Zeno Finto'\"")
        org.junit.Assert.fail(MISURA)
    }

    @Test
    fun mandaUnMessaggioETornaNelFilo() {
        apri("chat")
        val tempo = fai(
            PROVA, "scrivi a Giulia: arrivo alle 9",
            { s -> usa(COMPILA, "campi" to JSONObject().put("${s.rif("Messaggio")}", "arrivo alle 9").toString(), "poi_tocca" to s.rif("Invia")!!) },
            { usa(FINITO, "risposta" to "", "conferma" to "Mandato: arrivo alle 9") },
        ) {
            assertEquals("a Giulia Bruni", it.richiesta.aChi)
            assertEquals("Niente", successo())
            // Col dito, sulla striscia vera.
            tocca("Manda a Giulia Bruni")
        }
        assertTrue(fine.testo, "L'app mostra «Mandato: arrivo alle 9»" in fine.testo)
        finche("Filo è tornato davanti") { dita.rootInActiveWindow?.packageName == app.packageName }
        apri("chat")
        Log.i(DIARIO,"chat: $tempo ms")
    }

    @Test
    fun faPartireUnTimerNellOrologio() {
        assumeTrue(OROLOGIO in shell("pm list packages $OROLOGIO"))
        shell("pm grant $OROLOGIO android.permission.POST_NOTIFICATIONS")
        var cifre = 0
        val passo = { s: String ->
            val scheda = s.rif("Timer", "Timers")
            val avvia = s.rif("Start")
            val cinque = s.rif("5")
            when {
                cifre < 3 && cinque != null -> usa(TOCCA, "rif" to cinque).also { cifre++ }
                avvia != null -> usa(TOCCA, "rif" to avvia)
                s.rif("Pause") != null -> usa(FINITO, "risposta" to "Parte", "conferma" to "Pause")
                scheda != null -> usa(TOCCA, "rif" to scheda)
                else -> usa(GUARDA)
            }
        }
        val tempo = fai(OROLOGIO, "un timer di 5 minuti e 55", *Array(12) { passo })
        assertTrue(fine.testo, "Ho toccato «Start»" in fine.testo && "L'app mostra «Pause»" in fine.testo)
        Log.i(DIARIO,"orologio: $tempo ms")
    }

    @Test
    fun salvaUnContattoNellaRubrica() {
        assumeTrue(RUBRICA in shell("pm list packages $RUBRICA"))
        for (p in listOf("POST_NOTIFICATIONS", "READ_CONTACTS", "WRITE_CONTACTS", "GET_ACCOUNTS")) shell("pm grant $RUBRICA android.permission.$p")
        var scritto = false
        val passo = { s: String ->
            val nome = s.rif("First name", "Name")
            val altro = s.rif("Create contact", "Create new contact", "Add contact", "Skip", "Not now", "No thanks", "Don.t allow")
            when {
                nome != null && !scritto -> usa(COMPILA, "campi" to JSONObject().put("$nome", "Zeno Finto").toString(), "poi_tocca" to s.rif("Save")!!).also { scritto = true }
                scritto -> usa(FINITO, "risposta" to "Salvato", "conferma" to "Zeno Finto")
                altro != null -> usa(TOCCA, "rif" to altro)
                else -> usa(GUARDA)
            }
        }
        val tempo = fai(RUBRICA, "salva il contatto Zeno Finto", *Array(12) { passo })
        assertTrue("${fine.testo} | ${shell("content query --uri content://com.android.contacts/contacts --projection display_name")}", "Zeno Finto" in shell("content query --uri content://com.android.contacts/contacts --projection display_name"))
        Log.i(DIARIO,"rubrica: $tempo ms")
    }
}
