package red.filo.app.aree.ascolto

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.ascolto.Arrivata.Messaggio
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Giudizio
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.servizi
import red.filo.app.finti.ServiziFinti

/** Verifica #3573, giro 1. Persone, codici e numeri sono inventati; delle banche c'è solo il nome che si vede sul telefono. */
@RunWith(AndroidJUnit4::class)
class GiroUnoTest {
    private val servizi = ServiziFinti(ApplicationProvider.getApplicationContext<Context>()).also { it.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO }
    private val oggi = LocalDate.of(2026, 3, 11).inizio()
    private var ora = oggi + 9 * ORA
    private val registro = Registro(servizi, { ora }, { null }, { 0L })
    private var chiavi = 0

    @Before
    fun aspettaLApp() = runBlocking {
        Ascolto.registro(servizi.contesto.servizi).finito()
        registro.aggancia(emptyList())
        registro.finito()
    }

    @After
    fun chiudi() = servizi.archivio.close()

    private fun arriva(vararg quali: Arrivata) = runBlocking { quali.forEach { a -> registro.arriva(null, 20, true) { a } }; registro.finito() }
    private fun viste(): List<RigaNotifica> = runBlocking { servizi.archivio.notifiche().pagina(0, 5000) }.filterNot { it.nascosta }
    private fun app(testo: String, titolo: String = "Avviso", app: String = "Negozio Finto", pacchetto: String = "finta.negozio", chiave: String = "n${chiavi++}", quando: Long = ora, sms: Boolean = false) =
        Arrivata(chiave, pacchetto, app, titolo = titolo, testo = testo, quando = quando, suonata = true, sms = sms)
    private fun sms(testo: String, da: String) = app(testo, titolo = da, app = "Messaggi", pacchetto = "finta.sms", sms = true)
    private fun chat(vararg m: Messaggio) = Arrivata("chat", "finta.chat", "Chat Finta", conversazione = "Lia Inventata", titolo = "Lia Inventata", testo = m.last().testo, messaggi = m.toList(), quando = m.maxOf { it.quando })
    private fun m(minuto: Int, testo: String) = Messaggio(ora + minuto * 60_000L, "Lia Inventata", testo)

    /** Le frasi in cui il segreto è rimasto leggibile. */
    private fun rimasti(casi: List<Pair<String, String>>): List<String> {
        casi.forEach { arriva(app(it.first)) }
        return viste().map { it.testo.orEmpty() }.filter { scritto -> casi.any { it.second in scritto } }
    }

    @Test
    fun r1_codici_e_link_senza_una_parola_dell_elenco() = assertEquals(
        emptyList<String>(),
        rimasti(
            listOf(
                "Usa 482913 per completare la registrazione" to "482913", "482913 per attivare il tuo account" to "482913", "Usa 482913 per registrarti" to "482913",
                "Inserisci 482913 nell'app" to "482913", "Enter 482913 to continue" to "482913", "Entra con 482913" to "482913", "Telegram: 48291" to "48291",
                "psw: girasole42" to "girasole42", "Pass: girasole42" to "girasole42",
                "Magic link: https://esempio.it/a/9f8e7d" to "9f8e7d", "Attiva il tuo account: https://esempio.it/a/9f8e7d" to "9f8e7d",
                "Completa la registrazione: https://esempio.it/r/9f8e7d" to "9f8e7d", "Recupera il tuo account: https://esempio.it/u/9f8e7d" to "9f8e7d",
                "Reset your account: https://esempio.it/u/9f8e7d" to "9f8e7d",
            ),
        ),
    )

    @Test
    fun r2_banche_e_loro_sms() {
        for (nome in listOf("Crédit Agricole Italia", "Findomestic", "Compass", "Agos", "BPER", "Mediolanum", "Barclays", "Santander")) arriva(app("Movimento di 42 euro, app $nome", app = nome, pacchetto = "finta.x${chiavi}"))
        for (da in listOf("CreditAgricole", "Cariparma", "Volksbank", "PopSondrio")) arriva(sms("Accesso da un nuovo dispositivo, sms $da", da))
        for (t in listOf("Hai speso 42,00 EUR presso Bar Finto", "Acquisto di 42 euro presso Bar Finto con carta *1234", "Spesa autorizzata: 42 euro presso Bar Finto")) arriva(sms(t, "+39 02 0000000"))
        assertEquals(emptyList<String>(), viste().filter { it.riservata == null }.map { it.testo })
    }

    @Test
    fun r3_un_app_che_riusa_la_stessa_notifica_per_cose_diverse() = runBlocking<Unit> {
        arriva(app("Sciopero dei treni", titolo = "Notizia 1", chiave = "news"))
        registro.giudica(viste().single().id, Giudizio.NON_DOVEVA_SUONARE)
        ora += 2 * ORA
        arriva(app("Scuole chiuse domani", titolo = "Notizia 2", chiave = "news"))
        val seconda = viste().single { it.titolo == "Notizia 2" }
        assertEquals("11:00 e nessun giudizio", "11:00" to null, ora(seconda.quando) to seconda.giudizio)
    }

    @Test
    fun r4_codici_di_sole_lettere_minuscole_o_corti() = assertEquals(
        emptyList<String>(),
        rimasti(listOf("kxrtpl è il tuo codice" to "kxrtpl", "Use KxRtPl to sign in" to "KxRtPl", "verde-tavolo-luna is your login code" to "verde-tavolo-luna", "PIN 12" to "12")),
    )

    @Test
    fun r5_cancellato_il_primo_di_due_messaggi() {
        arriva(chat(m(0, "una confidenza"), m(1, "ciao")), chat(m(1, "ciao")))
        assertEquals(listOf("ciao"), viste().map { it.testo })
    }

    @Test
    fun r6_la_media_non_cambia_togliendo_un_giorno_dal_filo() = runBlocking<Unit> {
        for (g in 1..3) { ora = oggi + (g * 24 + 9) * ORA; repeat(60) { arriva(app("n $it", quando = ora + it)) } }
        ora = oggi + (4 * 24 + 1) * ORA
        suspend fun media() = mediaAlGiorno(servizi.archivio.notifiche().perGiorno().first().associate { it.giorno to it.quante }, emptyList(), oggi, ora)?.first
        assertEquals(60, media())
        servizi.filo.togli(servizi.filo.flusso().first().first().id)
        repeat(200) { registro.finito(); if (viste().size == 120) return@repeat; delay(10) }
        assertEquals(60, media())
    }

    @Test
    fun r7_messaggi_innocui_che_spariscono() {
        val sms = listOf("Ing. Rossi" to "Il progetto è pronto, passi alle 15", "Ugo Inventato" to "Non mi fido di lui, vediamoci alle 8")
        sms.forEach { arriva(sms(it.second, it.first)) }
        val altri = listOf("CONFERMA RIUNIONE DOMANI MATTINA", "https://esempio.it/authors/ada-inventata", "https://esempio.it/articolo/accessori-moto")
        altri.forEach { arriva(app(it)) }
        assertEquals(sms.map { it.second } + altri, viste().map { it.testo })
    }

    @Test
    fun r8_un_testo_enorme_non_ferma_le_altre() = runBlocking<Unit> {
        registro.arriva(null, 1, true) { app("codice " + "1-".repeat(5_000)) }
        registro.arriva(null, 1, true) { app("dopo") }
        assertNotNull("la fila si è fermata", withTimeoutOrNull(20_000) { registro.finito() })
        assertEquals("dopo", viste().last().testo)
    }

    @Test
    fun r9_il_ricontrollo_non_cancella_cio_che_era_gia_coperto() = runBlocking<Unit> {
        arriva(app("Ritira il pacco alle 18:30 in via Roma, il codice è 482913"))
        val prima = viste().single().testo
        assertEquals("Ritira il pacco alle 18:30 in via Roma, il codice è [codice coperto]", prima)
        servizi.contesto.getSharedPreferences("ascolto", Context.MODE_PRIVATE).edit().remove("regole").commit()
        Registro(servizi, { ora }, { null }, { 0L }).run { avvio(); finito() }
        assertEquals(prima, viste().single().testo)
    }

    private companion object {
        const val ORA = 3_600_000L
    }
}
