package red.filo.app.aree.perte

// Si copia in android/app/src/test/kotlin/red/filo/app/aree/perte/ e si lancia con
// npm run android:test -- --tests '*VerificaGiro1*'. Fuori da android/ perché è rossa finché i rilievi restano.

import android.service.notification.StatusBarNotification
import androidx.activity.compose.setContent
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.ascolto.Arrivata
import red.filo.app.aree.ascolto.Registro
import red.filo.app.aree.filtro.Regole
import red.filo.app.aree.filtro.Stato as StatoDelFiltro
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaFonte
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.archivio.RigaRisposta
import red.filo.app.comune.archivio.RigaRisposta.Stato
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Arrivo
import red.filo.app.comune.contratti.EsitoRisposta
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.FiltroDelleNotifiche
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.FiloApp
import red.filo.app.comune.AREE_SENZA_INTERNET
import red.filo.app.comune.componenti.SCRIVI_A_FILO
import red.filo.app.comune.normalizza
import red.filo.app.comune.senzaAvvio
import org.robolectric.annotation.Config
import androidx.compose.ui.test.onAllNodesWithContentDescription
import red.filo.app.finti.AreaDelRegistro
import red.filo.app.finti.ModelloFinto
import red.filo.app.finti.ServiziFinti

class AppDelGiro : FiloApp() {
    override val elenco = AREE_SENZA_INTERNET.map { it.senzaAvvio() }
}

/** La finestra vera, con tutte le aree. */
@RunWith(AndroidJUnit4::class)
@Config(application = AppDelGiro::class, qualifiers = "w411dp-h891dp-mdpi")
class VerificaGiro1Finestra {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private fun barre() = schermo.onAllNodesWithContentDescription(SCRIVI_A_FILO, useUnmergedTree = true).fetchSemanticsNodes().count { it.layoutInfo.isPlaced }

    @Test
    fun `r1 l'elenco aperto dalla riga ha la barra su cui trascinare un messaggio`() {
        schermo.waitUntil("la casa ha la barra", 10_000) { barre() == 1 }
        schermo.runOnUiThread { (schermo.activity.application as FiloApp).servizi.navigazione.apri(PerTe.ELENCO) }
        schermo.waitForIdle()
        assertEquals("barre in vista con l'elenco aperto", 1, barre())
    }
}

private class FiltroDelGiro: Area, FiltroDelleNotifiche {
    override val nome = "filtro_del_giro"
    override fun filtro(servizi: Servizi) = this
    override val lavora = MutableStateFlow(true)
    override fun riguarda(pacchetto: String) = false
    override fun subito(arrivo: Arrivo) = false
    override fun registrata(arrivo: Arrivo, nuove: List<RigaNotifica>?, tolta: Boolean) = Unit
    override fun haTolto(impronta: String) = false
    override fun sparita(sbn: StatusBarNotification, motivo: Int): String? = null
    override fun nellaTendina() = emptySet<String>()
    override suspend fun giudicata(riga: RigaNotifica): Evento? = null
    override fun voci(riga: RigaNotifica, detto: (Evento) -> Unit) = emptyList<VoceDiMenu>()
    override fun siPuoChiedere(riga: RigaNotifica) = true
    override fun giaNota(riga: RigaNotifica, prima: Long) = false
}

/** Persone e app sono inventate. */
@RunWith(AndroidJUnit4::class)
class VerificaGiro1 {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val registro = AreaDelRegistro()
    private val modello = ModelloFinto.cheRisponde(UNA)
    private val servizi by lazy { ServiziFinti(schermo.activity, listOf(registro, FiltroDelGiro(), PerTe), modello = modello) }
    private val motore by lazy { Motore(servizi, Tempi(quiete = 0, limite = 0, conferma = 300, confermaTardi = 60_000)) }

    @Before
    fun prepara() {
        schermo.activity.getSharedPreferences("perte", 0).edit().clear().commit()
        PerTe.con(servizi, motore)
        servizi.aree.registroNotifiche
        servizi.impostazioni.scrivi(PerTe.RISPOSTE, true)
        motore.avvia()
        finche("il conto comincia") { motore.segni.value.inizio != null }
    }

    @After
    fun chiudi() = servizi.chiudi()

    private fun finche(cosa: String, vero: () -> Boolean) = runCatching { schermo.waitUntil(8_000) { vero() } }.getOrElse { throw AssertionError("mai successo: $cosa", it) }
    private var giro = 0
    private fun riga(chi: String, testo: String, gruppo: String? = null, chiave: String = gruppo ?: chi, aspetta: Boolean? = true) =
        RigaNotifica(0, chiave, "finta.chat", "Messaggi", gruppo ?: chi, chi, null, testo, false, System.currentTimeMillis() - 5_000 + giro++, app = "Chat Finta", esito = Esito.SUONA, aspetta = aspetta, giorno = java.time.LocalDate.now().toString())
    private fun arriva(r: RigaNotifica) = runBlocking { servizi.archivio.notifiche().aggiungi(r) }
    private fun tutte(): List<RigaRisposta> = runBlocking { servizi.archivio.risposte().da(0).first() }
    private fun apri() {
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(servizi.bozza) { ElencoPerTe(servizi, null) } } }
        schermo.waitForIdle()
    }
    private fun siLegge(testo: String) = finche("si legge «$testo»") { schermo.onAllNodesWithText(testo, substring = true).fetchSemanticsNodes().isNotEmpty() }
    private fun voce(testo: String) =
        schermo.onNode(hasAnyAncestor(SemanticsMatcher.keyIsDefined(SemanticsProperties.PaneTitle)) and SemanticsMatcher.keyIsDefined(SemanticsActions.OnClick) and hasText(testo)).performClick()

    @Test
    fun `r2 un gruppo che per l'utente suona sempre resta fra chi aspetta quando chiede qualcosa`() {
        val m = riga("Marco Finto", "Chi fa il turno di domani?", gruppo = "Reparto B", aspetta = null)
        val fonte = RigaFonte(chiave = "CHAT finta.chat ${normalizza("Reparto B")}", genere = RigaFonte.Genere.CHAT, pacchetto = "finta.chat", app = "Chat Finta", nome = "Reparto B", regola = RigaFonte.Regola.SEMPRE)
        assertTrue("con «suona sempre» nessuno la giudica: aspetta resta vuoto", Regole(listOf(fonte)).stato(m, System.currentTimeMillis()) is StatoDelFiltro.Passa)
        arriva(riga("Ada Finta", "Ci sei?", aspetta = null))
        arriva(m)
        finche("Ada conta") { motore.quadro.value?.conversazioni.orEmpty().any { it.nome == "Ada Finta" } }
        assertEquals(listOf("Ada Finta", "Reparto B"), motore.quadro.value!!.conversazioni.map { it.nome }.sorted())
    }

    @Test
    fun `r3 chi ha già avuto risposta dalla tendina non è più per te`() {
        val contesto = schermo.activity
        val servizi = ServiziFinti(contesto).also { it.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO }
        val ora = System.currentTimeMillis() - 10_000
        val vero = Registro(servizi)
        fun mostra(vararg messaggi: Arrivata.Messaggio) = vero.arriva(null, 20, true) {
            Arrivata("k", "finta.chat", "Chat Finta", "Messaggi", "Lia Inventata", titolo = "Lia Inventata", testo = messaggi.last().testo, messaggi = messaggi.toList(), quando = messaggi.maxOf { it.quando }, suonata = true)
        }
        fun aspettano() = runBlocking {
            vero.finito()
            conversazioni(servizi.archivio.notifiche().pagina(0, 100).map { it.copy(aspetta = true, esito = Esito.SUONA) }, emptyList(), Segni(inizio = 0), System.currentTimeMillis()) { false }.count { it.conta }
        }
        try {
            vero.aggancia(emptyList())
            mostra(Arrivata.Messaggio(ora, "Lia Inventata", "Vieni stasera?"))
            assertEquals(1, aspettano())
            mostra(Arrivata.Messaggio(ora, "Lia Inventata", "Vieni stasera?"), Arrivata.Messaggio(ora + 2_000, null, "Sì, alle otto"))
            assertEquals("l'app mostra la risposta dell'utente sotto la domanda", 0, aspettano())
        } finally {
            servizi.chiudi()
        }
    }

    @Test
    fun `r4 riscritta dopo un altro messaggio e mandata, risponde anche a quello`() {
        registro.registro.esito = EsitoRisposta.Affidata(CompletableDeferred(Unit))
        arriva(riga("Giulia Finta", "Domani mi faresti la mattina?"))
        finche("pronta") { tutte().any { it.stato == Stato.PRONTA } }
        apri()
        siLegge("Va bene")
        arriva(riga("Giulia Finta", "Anzi, dopodomani"))
        siLegge("Ha scritto ancora")
        modello.pezzi = ModelloFinto.cheRisponde("""{"testo":"Dopodomani va benissimo"}""").pezzi
        schermo.onNodeWithText("Va bene", substring = true).performTouchInput { longClick() }
        voce("Riscrivi")
        siLegge("Dopodomani va benissimo")
        assertTrue("la riscrittura ha letto anche il secondo", "Anzi, dopodomani" in modello.richieste.last().messaggi.toString())
        schermo.onNodeWithText("Manda a Giulia Finta").performClick()
        siLegge("Mandato alle")
        finche("il conto si aggiorna") { motore.quadro.value!!.risposte.any { it.stato == Stato.MANDATA } }
        assertEquals("nessuno aspetta più", emptyList<String>(), motore.quadro.value!!.conversazioni.flatMap { c -> c.righe.map { it.testo } })
    }

    @Test
    fun `r5 un messaggio corretto mentre si guarda si legge col testo nuovo`() {
        val id = arriva(riga("Cliente Finto", "Facciamo 120 euro, ok?"))
        finche("pronta") { tutte().any { it.stato == Stato.PRONTA } }
        apri()
        siLegge("120 euro")
        runBlocking { servizi.archivio.notifiche().let { t -> t.aggiorna(t.leggi(id)!!.copy(testo = "Facciamo 150 euro, ok?")) } }
        siLegge("150 euro")
    }

    @Test
    fun `r6 a risposte spente la frase parla di tutti i messaggi, non dell'ultimo`() {
        val righe = listOf(
            riga("Sara Finta", "Chi porta mamma alla visita giovedì?").copy(id = 1, frase = "Sara chiede chi porta mamma giovedì"),
            riga("Sara Finta", "Grazie!!", aspetta = false).copy(id = 2, frase = "Sara ringrazia"),
        )
        assertTrue(conversazioni(righe, emptyList(), Segni(inizio = 0), System.currentTimeMillis()) { false }.single().frase!!.contains("mamma"))
    }

    @Test
    fun `r7 un gruppo che si chiama come una persona non porta dentro ciò che lei ha scritto in privato`() {
        arriva(riga("Sara Finta", "Non dirlo a nessuno: cambio lavoro", chiave = "privata", aspetta = false).copy(fine = RigaNotifica.Fine.APERTA))
        arriva(riga("Ugo Finto", "Chi porta la torta?", gruppo = "Sara Finta", chiave = "gruppo"))
        finche("pronta") { tutte().any { it.stato == Stato.PRONTA } }
        assertTrue("cambio lavoro" !in modello.richieste.last().messaggi.toString())
    }

    private companion object {
        const val UNA = """{"frase":"Chiede qualcosa","domanda":true,"risposta":"Va bene"}"""
    }
}
