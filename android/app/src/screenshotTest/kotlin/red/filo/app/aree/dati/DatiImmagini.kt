package red.filo.app.aree.dati

import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import com.android.tools.screenshot.PreviewTest
import java.time.LocalDate
import java.time.ZoneId
import red.filo.app.AspettiInteri
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo

// Dati inventati, con giorni lontani: «oggi» cambierebbe le immagini ogni notte.
private fun il(anno: Int, mese: Int, giorno: Int) = LocalDate.of(anno, mese, giorno).atTime(21, 14).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()

private val Pieno = Contenuto(
    TABELLE.zip(listOf(312L, 112_480L, 9_804L, 41L, 1_204L, 1L, 230L, 242L, 3L)).map { (tabella, righe) -> Conto(tabella, righe, righe * 160, il(2025, 4, 14), il(2025, 12, 12), "$righe") },
    List(8) { "prova.$it" to "1" },
    listOf(Bozza.Contenuto("faccio tardi")),
)
private fun copia(trovata: Boolean) = UltimaCopia(il(2025, 12, 1), "Filo 2025-12-01 21.14.zip", Uri.EMPTY, 112_140, "vecchia", trovata)

@Composable
private fun Schermo(cosa: @Composable () -> Unit) = AmbienteFilo(remember { Bozza() }, contenuto = cosa)

@Composable
private fun Salva(contenuto: Contenuto?, stato: Salvataggio) = Schermo { PaginaSalva(contenuto, stato, {}, {}, {}, {}, {}) }

@Composable
private fun Rimetti(stato: Rimessa) = Schermo { PaginaRimetti(stato, {}, {}, {}, nonAnnullata = false, {}) }

@PreviewTest @AspettiInteri @Composable
fun SalvaPrima() = Salva(Pieno, Salvataggio.Fermo)

@PreviewTest @AspettiInteri @Composable
fun SalvaMentreConta() = Salva(null, Salvataggio.Fermo)

@PreviewTest @AspettiInteri @Composable
fun SalvaAvanza() = Salva(Pieno, Salvataggio.InCorso(Avanzamento("41.200 di 112.480 notifiche", 0.4f)))

@PreviewTest @AspettiInteri @Composable
fun SalvaFatto() = Salva(Pieno, Salvataggio.Fatto("Filo 2025-12-12 21.14.zip", Uri.EMPTY, "Salvato e riletto: 112.480 notifiche, l'ultima del 12 dicembre 2025 alle 21:14"))

@PreviewTest @AspettiInteri @Composable
fun SalvaSenzaPosto() = Salva(Pieno, Salvataggio.NonRiuscito("Servono circa 85 MB, qui ne hai 40 MB. Scegli un altro posto."))

@Composable
private fun DaConfermare(piuNuova: Boolean) = Rimetti(
    Rimessa.DaConfermare(
        Anteprima(
            il(2025, 12, 12),
            Novita(TABELLE.associateWith { if (it.nome == NOTIFICHE) Quante(111_900, 580) else Quante(41, 3) }, 12, il(2025, 4, 14), il(2025, 12, 12)),
            ImpostazioniRimesse(listOf(Cambio("a", null, "b")), daRiaccendere = 1, tettoPiuBasso = true, sconosciute = 0),
            cEraGia = true,
            frasi = listOf(Bozza.Contenuto("faccio tardi")),
            piuNuova = piuNuova,
        ),
    ),
)

@PreviewTest @AspettiInteri @Composable
fun RimettiPrima() = DaConfermare(piuNuova = false)

@PreviewTest @AspettiInteri @Composable
fun RimettiDaUnFiloPiuRecente() = DaConfermare(piuNuova = true)

@PreviewTest @AspettiInteri @Composable
fun RimettiRifiutata() = Rimetti(Rimessa.Rifiutata(Rifiuto.ROVINATO.frase))

@PreviewTest @AspettiInteri @Composable
fun RimettiFatta() = Rimetti(Rimessa.Fatta("Aggiunte 111.900 notifiche, dal 14 aprile 2025 al 12 dicembre 2025", 1))

@PreviewTest @AspettiInteri @Composable
fun CancellaPrima() = Schermo { PaginaCancella(Pieno, copia(trovata = true), {}, {}) }

@PreviewTest @AspettiInteri @Composable
fun CancellaSenzaLaCopia() = Schermo { PaginaCancella(Pieno, copia(trovata = false), {}, {}) }

@PreviewTest @AspettiInteri @Composable
fun CancellaColPosto() = Schermo { PaginaCancella(Pieno, copia(trovata = true), {}, {}, chiaveTua = false, colPosto = true) }

@PreviewTest @AspettiInteri @Composable
fun CancellaVuoto() = Schermo { PaginaVuoto(Cancellazione.Esito(emptyList(),"Filo 2025-12-12 21.14.zip"), true, {}, {}, {}, {}, {}) }
