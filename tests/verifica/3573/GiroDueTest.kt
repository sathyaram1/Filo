package red.filo.app.aree.ascolto

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.ascolto.Arrivata.Messaggio
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.servizi
import red.filo.app.finti.ServiziFinti

/** Verifica #3573, giro 2. Persone, codici e numeri sono inventati; delle banche c'è solo il nome che si vede sul telefono. */
@RunWith(AndroidJUnit4::class)
class GiroDueTest {
    private val servizi = ServiziFinti(ApplicationProvider.getApplicationContext<Context>()).also { it.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO }
    private val ora = LocalDate.of(2026, 3, 11).inizio() + 9 * 3_600_000L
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
    private fun app(testo: String, titolo: String = "Avviso", app: String = "Negozio Finto", pacchetto: String = "finta.negozio", sms: Boolean = false) =
        Arrivata("n${chiavi++}", pacchetto, app, titolo = titolo, testo = testo, quando = ora, suonata = true, sms = sms)
    private fun sms(testo: String, da: String) = app(testo, titolo = da, app = "Messaggi", pacchetto = "finta.sms", sms = true)
    private fun chat(vararg m: Messaggio, chi: String = "Lia Inventata") =
        Arrivata("chat $chi", "finta.chat", "Chat Finta", conversazione = chi, titolo = chi, testo = m.last().testo, messaggi = m.toList(), quando = m.maxOf { it.quando })
    private fun m(minuto: Int, testo: String, da: String? = "Lia Inventata") = Messaggio(ora + minuto * 60_000L, da, testo)

    /** Le frasi in cui il segreto è rimasto leggibile. */
    private fun rimasti(casi: List<Pair<String, String>>): List<String> {
        casi.forEach { arriva(app(it.first)) }
        return viste().map { it.testo.orEmpty() }.filter { scritto -> casi.any { it.second in scritto } }
    }

    @Test
    fun r1_sms_e_app_di_banche_e_salute() {
        for (nome in listOf("BBVA", "Cetelem", "Fiditalia", "Mooney", "Advanzia")) arriva(app("Movimento di 42 euro, app $nome", app = nome, pacchetto = "finta.x$chiavi"))
        val banca = listOf(
            "Pagato 42,00 EUR presso Bar Finto", "Il saldo e' di 1200 EUR", "Rata n. 4 di 200 EUR in scadenza", "Giroconto di 900 EUR eseguito", "Versamento di 200 EUR eseguito",
            "Autorizzazione 42 EUR Bar Finto", "La tua richiesta di prestito e' stata approvata", "Carta bloccata. Chiama il numero verde",
        )
        val salute = listOf(
            "Le ricordiamo la visita cardiologica del 14/03 alle 9:30", "Le ricordiamo l'appuntamento per ecografia addome il 14/03", "Risonanza magnetica prenotata per il 14/03",
            "I suoi esami sono pronti e scaricabili dal portale", "I risultati delle analisi sono disponibili", "La informiamo che il tampone e' negativo", "Prenotazione CUP confermata per il 14/03",
            "Il farmaco prenotato e' arrivato in farmacia", "Appuntamento col ginecologo spostato al 14/03",
        )
        for (t in banca + salute) arriva(sms(t, "+39 02 0000000"))
        assertEquals(emptyList<String>(), viste().filter { it.riservata == null }.map { it.testo })
    }

    @Test
    fun r2_la_password_accanto_a_un_altra_cosa_coperta() = assertEquals(
        emptyList<String>(),
        rimasti(
            listOf(
                "Password provvisoria girasole. Accedi su https://esempio.it" to "girasole", "La tua nuova password girasole, cambiala su https://esempio.it/profilo" to "girasole",
                "utente mario84 password girasole" to "girasole", "Rete Casa2024, password tramonto" to "tramonto", "Codice cliente 77, password tramonto" to "tramonto",
            ),
        ),
    )

    @Test
    fun r3_il_segreto_chiesto_dall_utente_nella_stessa_chat() {
        arriva(chat(m(0, "qual è la password del wifi?", null), m(1, "è girasole")))
        arriva(chat(m(2, "mi dai il codice del portone?", null), m(3, "4829 e poi cancelletto", "Ugo Inventato"), chi = "Ugo Inventato"))
        assertEquals(emptyList<String>(), viste().map { it.testo.orEmpty() }.filter { "girasole" in it || "4829" in it })
    }

    @Test
    fun r4_un_codice_coperto_non_torna_leggibile() {
        val annuncio = m(0, "ti mando il codice della cassaforte e quello dell'allarme")
        val codici = m(1, "4829 e 482913")
        arriva(chat(annuncio, codici))
        assertEquals("[codice coperto] e [codice coperto]", viste().last().testo)
        arriva(chat(codici, m(2, "fatto?")))
        assertEquals(emptyList<String>(), viste().map { it.testo.orEmpty() }.filter { "4829" in it })
    }

    @Test
    fun r5_codici_password_e_link_in_altre_frasi() = assertEquals(
        emptyList<String>(),
        rimasti(
            listOf(
                "Comunica il numero 4829 al corriere" to "4829", "Digita il 4829" to "4829", "Mostra 4829 alla cassa" to "4829", "pincode 4829" to "4829", "Your passkey 4829" to "4829",
                "codice 12/34/56" to "12/34/56", "username ada, passcode girasole" to "girasole", "Ti passo l'accesso: ada.inventata / girasole" to "girasole",
                "Wifi ospiti: tramonto99" to "tramonto99", "Codice quarantotto ventinove" to "ventinove",
                "Non hai richiesto la modifica? https://esempio.it/x/9f8e7dkk" to "9f8e7dkk", "Il tuo profilo ti aspetta: https://esempio.it/x?h=9f8e7dkk" to "9f8e7dkk",
                "Ada ti ha invitato: https://esempio.it/i/3xYz9Ab" to "3xYz9Ab", "https://ada:girasole@esempio.it/x" to "girasole",
            ),
        ),
    )

    @Test
    fun r6_il_nome_di_una_chat_non_e_un_codice() {
        val casi = listOf("MAMMA" to "conferma per domenica", "Classe 3B 2025" to "domani verifica di storia", "NONNO" to "ho perso il pin", "Calcetto 2025" to "a che ora l'accesso?")
        for ((chi, testo) in casi) arriva(chat(Messaggio(ora + chiavi++ * 1000L, "Ada Inventata", testo), chi = chi))
        assertEquals(casi.map { it.first }, viste().map { it.conversazione })
    }

    @Test
    fun r7_telefoni_totali_e_anni_restano_leggibili() {
        val innocui = listOf("Il mio numero è 333 1234567", "Il mio nuovo numero: 3331234567", "Conferma: tavolo per 4 alle 20:30, tel 055 1234567", "Totale: 1234", "Anno: 2026", "Punteggio: 1200")
        innocui.forEach { arriva(app(it)) }
        assertEquals(innocui, viste().map { it.testo })
    }

    @Test
    fun r8_due_messaggi_nello_stesso_secondo() {
        val m = (0..6).map { Messaggio(ora + (if (it < 2) 0 else it) * 1000L, "Lia Inventata", "messaggio $it") }
        arriva(chat(*m.toTypedArray()))
        // La notifica ne tiene sette: arrivato l'ottavo, il più vecchio esce per fare posto. Nessuno l'ha cancellato.
        arriva(chat(*(m.drop(1) + Messaggio(ora + 60_000, "Lia Inventata", "messaggio 7")).toTypedArray()))
        assertEquals((0..7).map { "messaggio $it" }, viste().map { it.testo })
    }
}
