package red.filo.app.aree.perte

import android.app.Notification
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.Intent
import android.os.Process
import android.service.notification.StatusBarNotification
import androidx.activity.compose.setContent
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.printToString
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.swipeRight
import androidx.core.app.NotificationCompat
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.ascolto.Arrivata
import red.filo.app.aree.ascolto.Arrivata.Messaggio
import red.filo.app.aree.ascolto.Ascolto
import red.filo.app.aree.azioni.installa
import red.filo.app.aree.filtro.Filtro
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.archivio.RigaRisposta
import red.filo.app.comune.archivio.RigaRisposta.Stato
import red.filo.app.comune.archivio.improntaDellaChiave
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Arrivo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Messaggio as Domanda
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.ModelloFinto
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.TendinaFinta

/** Tutta la catena vera: la notifica arriva, il filtro giudica, la risposta nasce, il dito la manda. */
@RunWith(AndroidJUnit4::class)
class EsploraGiro2 {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private class Due : Modello {
        val risposte = CopyOnWriteArrayList<String>()
        val giudizi = CopyOnWriteArrayList<String>()
        @Volatile var guasto: ErroreModello? = null
        @Volatile var risposta = """{"frase":"Chiede se vieni","domanda":true,"si":"Sì, vengo","no":"No, non riesco"}"""
        override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
            val testo = (richiesta.messaggi.single() as Domanda.DellUtente).testo
            if (!richiesta.istruzioni.orEmpty().startsWith("Decidi quali")) {
                risposte += testo
                guasto?.let { return@flow emit(Pezzo.Errore(it)) }
                emit(Pezzo.Testo(risposta)); emit(Pezzo.Fine(ModelloFinto.CONSUMO)); return@flow
            }
            giudizi += testo
            for (riga in testo.lines().filter { it.startsWith("{") }.map(::JSONObject)) {
                val chiede = "?" in riga.getString("testo")
                emit(Pezzo.Testo("""{"n":${riga.getInt("n")},"esito":"${if (chiede) "suona" else "da_parte"}","aspetta":$chiede,"rumore":${!chiede},"frase":"in breve","perche":"boh"}""" + "\n"))
            }
            emit(Pezzo.Fine(ModelloFinto.CONSUMO))
        }
    }

    private val modello = Due()
    private val app get() = schermo.activity.application
    private val servizi by lazy { ServiziFinti(schermo.activity, listOf(Ascolto, Filtro, PerTe), modello = modello).also { it.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO; it.permessi.stati[Permesso.AVVISI] = StatoPermesso.DATO } }
    private val motore by lazy { Motore(servizi, Tempi(quiete = 100, limite = 500, conferma = 400, confermaTardi = 60_000)) }
    private val registro by lazy { Ascolto.registro(servizi) }
    private val tendina = TendinaFinta()
    private var ora = System.currentTimeMillis() - 60_000

    @Before
    fun prepara() {
        schermo.activity.getSharedPreferences("perte", 0).edit().clear().commit()
        app.installa("Chat Finta", "finta.chat")
        PerTe.con(servizi, motore)
        servizi.impostazioni.scrivi(Filtro.ACCESO, true)
        servizi.impostazioni.scrivi(PerTe.RISPOSTE, true)
        registro.aggancia(emptyList())
        runBlocking { registro.finito() }
        Filtro.avvia(servizi)
        motore.avvia()
        finche("acceso") { servizi.aree.filtro!!.riguarda("") && motore.segni.value.inizio != null }
    }

    @After
    fun chiudi() = servizi.chiudi()

    private fun finche(cosa: String, vero: () -> Boolean) = runCatching { schermo.waitUntil(45_000) { vero() } }.getOrElse { throw AssertionError("mai successo: $cosa\n" + runCatching { schermo.onRoot().printToString() }.getOrNull(), it) }
    private fun tutte(): List<RigaRisposta> = runBlocking { servizi.archivio.risposte().da(0).first() }
    private fun notifiche() = runBlocking { servizi.archivio.notifiche().pagina(0, 5000) }
    private fun riga() = runBlocking { servizi.aree.proposte.flatMap { it.proposte.first() } }.map { it.testo }
    private fun siLegge(t: String) = finche("si legge «$t»") { schermo.onAllNodesWithText(t, substring = true).fetchSemanticsNodes().isNotEmpty() }
    private fun nonSiLegge(t: String) = schermo.onAllNodesWithText(t, substring = true).fetchSemanticsNodes().isEmpty()
    private fun apri(argomento: String? = null) {
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(servizi.bozza) { ElencoPerTe(servizi, argomento) } } }
        schermo.waitForIdle()
    }
    private fun chiude() { schermo.runOnUiThread { schermo.activity.setContent { } }; schermo.waitForIdle() }
    private fun menuDi(t: String) = schermo.onAllNodesWithText(t, substring = true)[0].performTouchInput { longClick() }
    private fun voce(t: String) = schermo.onNode(hasAnyAncestor(SemanticsMatcher.keyIsDefined(SemanticsProperties.PaneTitle)) and SemanticsMatcher.keyIsDefined(SemanticsActions.OnClick) and hasText(t)).performClick()
    private fun campo(a: String) = schermo.onNode(hasSetTextAction() and hasContentDescription("Scrivi a $a"))

    private val azione by lazy {
        Notification.Action.Builder(null, "Rispondi", PendingIntent.getBroadcast(app, 1, Intent("finta.chat.RISPOSTA").setPackage(app.packageName), PendingIntent.FLAG_MUTABLE)).addRemoteInput(RemoteInput.Builder("testo").build()).build()
    }
    private val dentro = mutableMapOf<String, MutableList<Messaggio>>()

    /** Come WhatsApp: una notifica per chat, coi messaggi di prima. */
    private fun arriva(chat: String, chi: String?, testo: String, gruppo: Boolean = false, storia: Boolean = true) {
        ora += 1_000
        val lista = dentro.getOrPut(chat) { mutableListOf() }
        if (!storia) lista.clear()
        lista += Messaggio(ora, chi, testo)
        mostra(chat, gruppo)
    }
    private fun mostra(chat: String, gruppo: Boolean = false) {
        val lista = dentro.getValue(chat)
        val n = NotificationCompat.Builder(app, "c").setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle(chat).setContentText(lista.last().testo).build()
        val sbn = StatusBarNotification("finta.chat", "finta.chat", chat.hashCode(), null, 10_001, 1, 0, n, Process.myUserHandle(), ora)
        val a = Arrivata(improntaDellaChiave(sbn.key), "finta.chat", "Chat Finta", "Messaggi", chat, titolo = chat, testo = lista.last().testo, messaggi = lista.toList(), quando = ora, suonata = true, risposta = azione)
        tendina.dentro.removeAll { it.key == sbn.key }
        tendina.dentro += sbn
        val arrivo = Arrivo(sbn, registro.righe(a), true, false, tendina)
        val tolta = servizi.aree.filtro!!.subito(arrivo)
        registro.arriva(PendingIntent.getActivity(app, 2, Intent("finta.chat.APRI"), PendingIntent.FLAG_IMMUTABLE), 5, true, arrivo, tolta) { a }
        runBlocking { registro.finito() }
    }
    private fun letta(chat: String) {
        val chiave = tendina.dentro.first { it.id == chat.hashCode() }.key
        tendina.dentro.removeAll { it.key == chiave }
        registro.sparisce(improntaDellaChiave(chiave), android.service.notification.NotificationListenerService.REASON_APP_CANCEL, null, false)
        runBlocking { registro.finito() }
        Thread.sleep(300)
    }
    private fun usciti() = shadowOf(app).broadcastIntents.filter { it.action == "finta.chat.RISPOSTA" }.map { RemoteInput.getResultsFromIntent(it)?.getCharSequence("testo")?.toString() }

    @Test
    fun `a tutta la catena`() {
        arriva("Lia Finta", "Lia Finta", "Vieni stasera?")
        finche("la riga ${riga()}") { riga() == listOf("1 per te") }
        finche("due ${tutte()}") { tutte().count { it.stato == Stato.PRONTA } == 2 }
        apri()
        siLegge("Apri la chat")
        siLegge("Sì, vengo")
        schermo.onAllNodesWithText("Manda a Lia Finta")[0].performClick()
        finche("uscito") { usciti() == listOf("Sì, vengo") }
        siLegge("Affidato a Chat Finta")
        ora = System.currentTimeMillis()
        arriva("Lia Finta", null, "Sì, vengo")
        siLegge("Mandato alle")
        chiude(); apri()
        siLegge("Non ti aspetta nessuno")
        println("ESITO a: giudizi=${modello.giudizi.size} risposte=${modello.risposte.size}")
        arriva("Lia Finta", "Lia Finta", "Porti il pane?")
        siLegge("1 nuova")
    }

    @Test
    fun `b bozza sotto una da parte si ritrova`() {
        arriva("Bocciofila", "Ugo Finto", "Buongiorno a tutti", gruppo = true)
        finche("giudicata ${notifiche()}") { notifiche().single().esito != null }
        letta("Bocciofila")
        arriva("Bocciofila", "Ugo Finto", "Buona giornata", gruppo = true, storia = false)
        finche("da parte ${notifiche()}") { notifiche().any { it.esito == Esito.DA_PARTE } }
        println("ESITO b: riga=${riga()}")
        apri()
        siLegge("Bocciofila,")
        schermo.onNodeWithText("Bocciofila,", substring = true).performClick()
        siLegge("Buona giornata")
        menuDi("Buona giornata")
        voce("Rispondi")
        finche("campo") { runCatching { campo("Bocciofila").assertExists() }.isSuccess }
        campo("Bocciofila").performTextReplacement("Domenica porto io le bocce")
        finche("salvata") { tutte().any { it.testo == "Domenica porto io le bocce" } }
        chiude()
        apri()
        println("ESITO b riaperto subito:\n" + schermo.onRoot().printToString())
        chiude()
        arriva("Bocciofila", "Ugo Finto", "Ahah", gruppo = true, storia = false)
        finche("da parte due") { notifiche().count { it.esito == Esito.DA_PARTE } == 2 }
        apri()
        siLegge("Bocciofila,")
        schermo.onNodeWithText("Bocciofila,", substring = true).performClick()
        schermo.waitForIdle()
        println("ESITO b riaperto dopo un'altra:\n" + schermo.onRoot().printToString())
        println("ESITO b filo: " + runBlocking { servizi.filo.flusso().first() }.map { it.cosa })
    }

    @Test
    fun `c mettere da parte e ritrovarla`() {
        arriva("Lia Finta", "Lia Finta", "Vieni stasera?")
        finche("due") { tutte().count { it.stato == Stato.PRONTA } == 2 }
        apri()
        siLegge("«Vieni stasera?»")
        schermo.onNodeWithText("«Vieni stasera?»", substring = true).performTouchInput { swipeRight() }
        siLegge("è fra quelle da parte")
        chiude()
        arriva("Bocciofila", "Ugo Finto", "Buongiorno a tutti", gruppo = true)
        finche("giudicata") { notifiche().last().esito != null }
        letta("Bocciofila")
        arriva("Bocciofila", "Ugo Finto", "Buona giornata", gruppo = true, storia = false)
        finche("da parte ${notifiche()}") { notifiche().count { it.esito == Esito.DA_PARTE } == 2 }
        apri()
        siLegge("Bocciofila,")
        println("ESITO c:\n" + schermo.onRoot().printToString())
    }

    @Test
    fun `d riscrivi senza rete lascia il testo e dice perche`() {
        arriva("Lia Finta", "Lia Finta", "Vieni stasera?")
        finche("due") { tutte().count { it.stato == Stato.PRONTA } == 2 }
        apri()
        siLegge("Sì, vengo")
        modello.guasto = ErroreModello.RETE
        menuDi("Sì, vengo")
        voce("Più corto")
        Thread.sleep(500)
        schermo.waitForIdle()
        println("ESITO d:\n" + schermo.onRoot().printToString())
        siLegge("Sì, vengo")
        // rifiuto due volte
        modello.guasto = null
    }

    @Test
    fun `e la persona scrive in fretta, html, emoji e tanto testo`() {
        val lungo = "<b>ciao</b> <script>alert(1)</script> 😀 " + "parola ".repeat(1500) + "?"
        arriva("Lia Finta", "Lia Finta", lungo)
        repeat(6) { arriva("Lia Finta", "Lia Finta", "altro $it?") }
        finche("due ${tutte()}") { tutte().count { it.stato == Stato.PRONTA } == 2 }
        Thread.sleep(1_000)
        println("ESITO e: domande per rispondere ${modello.risposte.size}, riga=${riga()}")
        apri()
        siLegge("<b>ciao</b>")
        println("ESITO e alto: " + schermo.onAllNodesWithText("Manda a Lia Finta").fetchSemanticsNodes().map { it.boundsInRoot } + " radice " + schermo.onRoot().fetchSemanticsNode().boundsInRoot)
    }

    @Test
    fun `f quanto ci mette con tante`() {
        runBlocking {
            for (i in 1..3000) servizi.archivio.notifiche().aggiungi(RigaNotifica(0, "k${i % 300}", "finta.chat", "Messaggi", "Persona ${i % 300}", "Persona ${i % 300}", null, "Messaggio numero $i, ci sei?", false, System.currentTimeMillis() - 86_400_000L + i * 1000, app = "Chat Finta", esito = if (i % 3 == 0) Esito.SUONA else Esito.DA_PARTE, aspetta = i % 3 == 0, giorno = java.time.LocalDate.now().toString()))
        }
        servizi.impostazioni.scrivi(PerTe.RISPOSTE, false)
        finche("contate") { (motore.quadro.value?.conversazioni?.size ?: 0) >= 100 }
        val t = System.nanoTime()
        apri()
        finche("aperto") { schermo.onAllNodesWithText("Persona", substring = true).fetchSemanticsNodes().isNotEmpty() }
        println("ESITO f: apre in ${(System.nanoTime() - t) / 1_000_000} ms, chat ${motore.quadro.value!!.conversazioni.size}")
        val q = motore.quadro.value!!
        val t2 = System.nanoTime()
        repeat(5) { conversazioni(q.ci.values.toList(), q.risposte, motore.segni.value, System.currentTimeMillis()) { false } }
        println("ESITO f: conta in ${(System.nanoTime() - t2) / 5_000_000} ms")
    }

    @Test
    fun `g due rifiuti nella stessa chat e rimetti`() {
        modello.risposta = """{"frase":"Chiede se vieni","domanda":true,"risposta":"Arrivo"}"""
        for (g in 1..2) {
            arriva("Lia Finta", "Lia Finta", "Vieni il giorno $g?")
            finche("pronta") { tutte().count { it.stato == Stato.PRONTA } == 1 }
            apri()
            siLegge("Arrivo")
            schermo.onAllNodesWithText("Arrivo")[0].performTouchInput { swipeRight() }
            siLegge("Risposta tolta")
            chiude()
        }
        println("ESITO g filo: " + runBlocking { servizi.filo.flusso().first() }.map { it.cosa })
        arriva("Lia Finta", "Lia Finta", "Allora?")
        Thread.sleep(1_500)
        println("ESITO g: " + tutte().map { it.stato to it.testo } + riga())
        apri()
        println("ESITO g:\n" + schermo.onRoot().printToString())
    }

    @Test
    fun `i un gruppo che suona sempre, quando chiede, aspetta e ha la risposta`() {
        arriva("Reparto B", "Marco Finto", "Buongiorno", gruppo = true)
        finche("giudicata") { notifiche().single().esito != null }
        val azione = servizi.aree.azioni.first { it.nome == "filtro_fonte" }
        println("ESITO i: " + runBlocking { azione.esegui(JSONObject().put("fonte", "Reparto B").put("come", "suona_sempre").put("app", "Chat Finta").put("tipo", "chat")) })
        Thread.sleep(300)
        arriva("Reparto B", "Marco Finto", "Chi fa il turno di domani?", gruppo = true)
        finche("la riga ${riga()}") { riga().any { it.startsWith("1 per te") } }
        finche("due ${tutte()}") { tutte().count { it.stato == Stato.PRONTA } == 2 }
        apri()
        siLegge("Manda a Reparto B")
        println("ESITO i:\n" + schermo.onRoot().printToString())
        // Mentre si scrive, arriva altro e si tocca «1 nuova».
        schermo.onAllNodesWithText("Sì, vengo")[0].performClick()
        campo("Reparto B").performTextReplacement("Lo faccio io")
        arriva("Ada Finta", "Ada Finta", "Ci sei?")
        siLegge("1 nuova")
        siLegge("Lo faccio io")
        schermo.onNodeWithText("1 nuova").performClick()
        siLegge("Ada Finta")
        siLegge("Lo faccio io")
        // Filo riparte: la bozza c'è ancora.
        chiude()
        PerTe.con(servizi, Motore(servizi, Tempi(quiete = 100, limite = 500, conferma = 400, confermaTardi = 60_000)).also { it.avvia() })
        finche("riparte") { PerTe.motore(servizi).quadro.value != null }
        apri()
        siLegge("Lo faccio io")
    }

    @Test
    fun `h letto altrove esce dal conto e resta con la risposta, cancellato no`() {
        arriva("Lia Finta", "Lia Finta", "Vieni stasera?")
        arriva("Ada Finta", "Ada Finta", "Ci sei?")
        finche("quattro") { tutte().count { it.stato == Stato.PRONTA } == 4 }
        assertEquals(listOf("2 per te"), riga())
        val lia = tendina.dentro.first { it.id == "Lia Finta".hashCode() }
        registro.sparisce(improntaDellaChiave(lia.key), android.service.notification.NotificationListenerService.REASON_APP_CANCEL, null, false)
        finche("una ${riga()}") { riga() == listOf("1 per te") }
        dentro["Ada Finta"]!![0] = Messaggio(dentro["Ada Finta"]!![0].quando, "Ada Finta", "Questo messaggio è stato eliminato")
        mostra("Ada Finta")
        finche("nessuna ${riga()} ${notifiche()}") { riga().isEmpty() }
        apri()
        siLegge("Lia Finta")
        siLegge("Apri Chat Finta col testo")
        println("ESITO h:\n" + schermo.onRoot().printToString())
        assertTrue(nonSiLegge("Ada Finta"))
    }
}
