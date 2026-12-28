package red.filo.app.aree.qr

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import com.android.tools.screenshot.PreviewTest
import java.time.LocalDate
import java.time.ZoneId
import okhttp3.OkHttp
import red.filo.app.Aspetti
import red.filo.app.AspettiInteri
import red.filo.app.Foglio
import red.filo.app.comune.archivio.RigaCodice
import red.filo.app.comune.archivio.RigaCodice.Da
import red.filo.app.comune.archivio.RigaCodice.Fatto
import red.filo.app.comune.archivio.RigaGiornoQr
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.MenuLungo
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.finti.ServiziFinti

@Composable
private fun mosse(): Mosse {
    val contesto = LocalContext.current
    return remember {
        OkHttp.initialize(contesto) // L'elenco dei domini, che dice quale pezzo dell'indirizzo mettere in evidenza.
        Mosse(contesto, Sguardo(), siApre = { true })
    }
}

/** Le due richieste, come nella riga: si devono leggere fino alla parola da toccare. */
@PreviewTest
@Aspetti
@Composable
fun RichiesteDiPermesso() = Foglio { Column { listOf(Codici.CHIEDE_LA_FOTOCAMERA, Codici.CHIEDE_LE_FOTO).forEach { RigaDiTesto(it, righe = 8) {} } } }

private val Esempi = listOf(
    "https://menu.ristorante.it/12", "WIFI:T:WPA;S:Bar Roma;P:benvenuti2026;;", "BEGIN:VCARD\nVERSION:3.0\nFN:Mario Rossi\nTEL:061234567\nEND:VCARD", "BEGIN:VEVENT\nSUMMARY:Concerto\nDTSTART:20260314T210000\nEND:VEVENT",
    "https://poste.it.verifica-pagamenti.com/login", "https://bit.ly/3x", "https://p\u0430ypal.com/", "https://sito.it/app.apk", "MX-20418-B",
)

/** Ciò che la riga dice: il sito vero pesa di più, e un inganno si legge. */
@PreviewTest
@Aspetti
@Composable
fun CosaDiceUnCodice() = Foglio {
    val mosse = mosse()
    Column { Esempi.forEach { testo -> mosse.di(testo).let { RigaDiTesto(it.frase, evidenza = it.evidenza, righe = 3) {} } } }
}

@PreviewTest
@Aspetti
@Composable
fun MenuDiUnCodice() = Foglio {
    val mossa = mosse().di("https://p\u0430ypal.com/accedi?da=qr")
    MenuLungo(Menu(mossa.frase, mossa.intero, listOf(VoceDiMenu("Collegati al Wi-Fi Bar Roma") {}, VoceDiMenu("Copia") {}, VoceDiMenu("Condividi") {}, VoceDiMenu("Non guardare più i QR") {}), mossa.cosa), {}, {})
}

@PreviewTest
@AspettiInteri
@Composable
fun CodiciDiUnGiorno() {
    val contesto = LocalContext.current
    val servizi = remember { ServiziFinti(contesto) }
    val mattina = LocalDate.of(2026, 3, 11).atTime(9, 12).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
    val righe = Esempi.mapIndexed { i, testo -> RigaCodice(i + 1L, mattina + i * 47 * 60_000L, "2026-03-11", Da.entries[i % 3], testo, listOf(Fatto.APERTO, null, Fatto.PREPARATO)[i % 3]) }.reversed()
    AmbienteFilo(servizi.bozza) { Elenco(servizi, "2026-03-11", righe, mosse()) }
}

@PreviewTest
@Aspetti
@Composable
fun VociDeiQrERigaNelFilo() = Foglio {
    Column {
        MessaggioDelFilo(CosaNelFilo.Gruppo("4 codici letti, fra cui menu.ristorante.it e Wi-Fi Bar Roma", 4, emptyList(), "2026-03-11", Qr.ELENCO, soloQui = true))
        RigaDiTesto("QR che inquadri", valore = "Acceso") {}
        RigaDiTesto("QR nelle schermate", valore = "Manca il permesso · Attiva") {}
        RigaDiTesto("Fotocamera accesa oggi", valore = RigaGiornoQr("2026-03-11", 9, 4, 14_200).inParole(0.0204)) {}
        RigaDiTesto("Martedì 10 marzo",sotto = RigaGiornoQr("2026-03-10", 12, 0, 23_800).inParole(null)) {}
    }
}
