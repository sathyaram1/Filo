package red.filo.app.aree.mani

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import com.android.tools.screenshot.PreviewTest
import red.filo.app.Aspetti
import red.filo.app.AspettiInteri
import red.filo.app.Foglio
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

private object NienteDaFare : Comandi {
    override fun alt() {}
    override fun ferma() {}
    override fun riprendi() {}
    override fun mandaVia() {}
    override fun passi() {}
    override fun maiPiu() {}
    override fun cambia(pacchetto: String) {}
    override fun rispondi(domanda: Stato, risposta: Any) {}
}

private const val PERCHE = "Inviare, pagare, comprare, cancellare, pubblicare e chiamare vogliono sempre il tuo sì."

@Composable
private fun Strisce(vararg stati: Stato) = Foglio { Column { stati.forEach { Striscia(it, NienteDaFare, pronta = true) } } }

@PreviewTest
@Aspetti
@Composable
fun StrisciaCheLavora() = Strisce(
    Stato.Lavora("WhatsApp"),
    Stato.Pausa("Fermo: hai toccato lo schermo"),
    Stato.Pausa("ASL Finta: è un'app di salute. Di partenza non la apro", cambia = "it.asl"),
    Stato.Finito("Finito, non guardo più"),
    Stato.Finito("Fermo al passo 4. Già fatto: Toccato «Invia» (12:24)"),
)

@PreviewTest
@Aspetti
@Composable
fun StrisciaCheChiede() = Strisce(
    Stato.Domanda("WhatsApp", Richiesta(true, "Tocco «Invia»", "Manda a Giulia Bruni", "Arrivo alle 9, scusami", "a Giulia Bruni", perche = PERCHE), 0),
    Stato.Domanda("WhatsApp", Richiesta(false, "Scrivo nel campo «Messaggio»", "Va bene", "Arrivo alle 10", sparisce = "Arrivo alle 9", perche = PERCHE), 0),
    Stato.AppNuova("Esselunga", "finta.esselunga"),
    Stato.Ancora(40),
)

@PreviewTest
@Aspetti
@Composable
fun StrisciaDiUnCompito() = Strisce(
    Stato.Lavora("Treni Finti", "tocco «Bologna Centrale»"),
    Stato.Pausa("Hai toccato lo schermo. Fermo al passo 3. Non è partito niente", app = "Treni Finti"),
    Stato.AltraApp("Messaggi"),
)

@PreviewTest
@Aspetti
@Composable
fun StrisciaColDatoDaUnAltraApp() = Strisce(
    Stato.Domanda(
        "Chat Finta",
        Richiesta(true, "Tocco «Invia»", "Manda a Giulia Bruni", "Il treno parte dal binario 4", "a Giulia Bruni", nota = "«Il treno parte dal binario 4» viene da Treni Finti: «Bologna 8:05, binario 4»\nNon so se dopo si può annullare", perche = PERCHE), 0,
    ),
)

@PreviewTest
@Aspetti
@Composable
fun StrisciaColTestoLungo() = Strisce(
    Stato.Domanda("Posta Finta", Richiesta(true, "Tocco «Invia»", "Manda a giulia@esempio.it", "Gentile Giulia, le scrivo per la visita di giovedì. ".repeat(20), "a giulia@esempio.it", nota = "Quello che c'è scritto qui può andare perso", perche = PERCHE), 0),
)

@Composable
private fun Intera(contenuto: @Composable () -> Unit) {
    val contesto = LocalContext.current
    val servizi = remember { ServiziFinti(contesto) }
    AmbienteFilo(servizi.bozza, contenuto = contenuto)
}

@PreviewTest
@AspettiInteri
@Composable
fun PrimaDiAccendere() = Intera { PaginaSpenta("Forse Android tiene bloccata questa voce. Tocca i tre puntini in alto a destra, poi «Consenti impostazioni con restrizioni». Poi torna qui e riprova.") {} }

@PreviewTest
@AspettiInteri
@Composable
fun ElencoDelleApp() = Intera {
    fun riga(nome: String, g: Giudizio) = Portineria.Riga(appFinta(nome), g)
    PaginaAccesa(
        listOf(
            riga("Chat Finta", Giudizio(Scelta.USA)), riga("Appunti Finti", Giudizio(Scelta.GUARDA)), riga("Negozio Finto", Giudizio(null)), riga("Mappe Finte", Giudizio(null)),
            riga("ASL Finta", Giudizio(Scelta.MAI, motivo = "È un'app di salute")), riga("Banca Finta", Giudizio(Scelta.MAI, true, "È una banca")), riga("Impostazioni", Giudizio(Scelta.MAI, true, "Comanda la sicurezza e i permessi del telefono")),
        ),
        prima = appFinta("ASL Finta").pacchetto, spegni = {}, scegli = { _, _ -> }, guarda = {}, aperte = true,
    )
}

@PreviewTest
@AspettiInteri
@Composable
fun CosaVedeQui() = Intera {
    PaginaVisto(
        Visto(
            "Chat Finta",
            Schermo(
                "finta.chat", "Giulia Bruni",
                listOf(
                    Elemento(1, Ruolo.TITOLO, "Giulia Bruni"), Elemento(2, Ruolo.ELENCO, null), Elemento(3, Ruolo.TESTO, "Il codice è [codice coperto]", coperto = true),
                    Elemento(4, Ruolo.CAMPO, "Messaggio", "Arrivo alle 9"), Elemento(5, Ruolo.CAMPO, "Password", coperto = true, segreto = Segreto.PASSWORD), Elemento(6, Ruolo.PULSANTE, null), Elemento(7, Ruolo.SPUNTA, "Notifiche", acceso = true),
                ),
            ),
            null,
        ),
    )
}

@PreviewTest
@AspettiInteri
@Composable
fun PassiDelCompito() = Intera {
    val alle = 1_790_000_000_000
    PaginaPassi(
        listOf(
            Passo(alle, "Chat Finta", "Aperta", Esito.FATTO),
            Passo(alle + 9_000, "Chat Finta", "Scritto «Arrivo alle 9» in «Messaggio»", Esito.FATTO, "Prima c'era: «Arrivo alle 8»"),
            Passo(alle + 20_000, "Chat Finta", "Toccato «Invia»", Esito.FATTO, "Premuto, non so se è arrivato", true),
            Passo(alle + 30_000, "Chat Finta", "Non fatto: toccato «Elimina»", Esito.RIFIUTATO, "Non l'ho fatto"),
        ),
        {}, {},
    )
}
