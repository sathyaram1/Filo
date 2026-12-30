package red.filo.app.aree.perte

// Si copia in android/app/src/test/kotlin/red/filo/app/aree/perte/ e si lancia con
// npm run android:test -- --tests '*VerificaGiro1*'. Fuori da android/ perché è rossa finché i rilievi restano.

import android.service.notification.StatusBarNotification
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.filtro.Regole
import red.filo.app.aree.filtro.Stato as StatoDelFiltro
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaFonte
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.contratti.Arrivo
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.FiltroDelleNotifiche
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.normalizza
import red.filo.app.finti.AreaDelRegistro
import red.filo.app.finti.ModelloFinto
import red.filo.app.finti.ServiziFinti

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

    private companion object {
        const val UNA = """{"frase":"Chiede qualcosa","domanda":true,"risposta":"Va bene"}"""
    }
}
