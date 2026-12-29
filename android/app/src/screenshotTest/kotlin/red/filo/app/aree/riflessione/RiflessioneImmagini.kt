package red.filo.app.aree.riflessione

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.platform.LocalContext
import com.android.tools.screenshot.PreviewTest
import red.filo.app.Aspetti
import red.filo.app.AspettiInteri
import red.filo.app.Foglio
import red.filo.app.comune.archivio.RigaImparata
import red.filo.app.comune.archivio.RigaNotte
import red.filo.app.comune.archivio.Spesa
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.finti.ServiziFinti

private const val GIORNO = "2026-03-11"

private fun parola(testo: String, nome: String, cercata: String? = null, annullata: Boolean = false, pesoPrima: Int? = null) =
    RigaImparata("ricerche", if (cercata == "fratello") "persone" else "app", nome, testo, nome, GIORNO, 0, 3, pesoPrima, cercata, "La parola di tutti i giorni", annullata = annullata)

private val Notte = listOf(
    parola("bolletta", "Voltaria", "bolletta"),
    parola("fratello", "Dario Inventato", "fratello"),
    parola("turni", "Turnario", "turni", pesoPrima = 1),
    parola("spesa", "Mercato di quartiere con un nome lungo", "spesa", annullata = true),
    RigaImparata("notifiche", "", "Genitori 3B su Chat Finta", "Il gruppo Genitori 3B non suona", "Genitori 3B su Chat Finta", GIORNO, 0, 2, suona = false),
)
private val Prima = Notte.take(1) + listOf("luce", "corrente", "contatore").map { parola(it, "Voltaria") } +
    listOf("treno", "biglietto", "orari", "stazione", "binario").map { parola(it, "Rotaie") } + listOf("tempo", "pioggia").map { parola(it, "Nuvolario", annullata = true) }

/** Nelle immagini i file dell'app non si leggono: qui sta ciò che di un argomento si vede. */
private fun argomento(nome: String, titolo: String, esce: String, fonte: Fonte) = Argomento(nome, titolo, listOf(fonte), esce, "", "Non imparare più", "", "")
private val Argomenti = listOf(
    argomento("ricerche", "Parole con cui cerchi", "le parole che non hanno trovato niente, i nomi delle app, e quali app, persone o impostazioni hai aperto subito dopo", Fonte.RICERCHE),
    argomento("notifiche", "Notifiche che correggi", "le notifiche che hai corretto", Fonte.CORREZIONI),
)

@PreviewTest
@Aspetti
@Composable
fun RigaDelMattino() = Foglio {
    Column {
        MessaggioDelFilo(rigaDelMattino(GIORNO, Prima, Argomenti), alSeguito = {})
        MessaggioDelFilo(rigaDelMattino(GIORNO, Notte.map { it.copy(annullata = true) }, Argomenti), alSeguito = {})
    }
}

@PreviewTest
@AspettiInteri
@Composable
fun CoseDiUnaNotte() {
    val contesto = LocalContext.current
    val servizi = remember { ServiziFinti(contesto) }
    AmbienteFilo(servizi.bozza) { Elenco(servizi, GIORNO, Notte.insiemi()) }
}

@PreviewTest
@AspettiInteri
@Composable
fun MenuDiUnaCosaImparata() {
    val contesto = LocalContext.current
    val servizi = remember { ServiziFinti(contesto) }
    AmbienteFilo(servizi.bozza) {
        val ambiente = LocalAmbiente.current
        val voci = listOf("Annulla", "Perché", NON_FARLO_PIU).map { VoceDiMenu(it) {} }
        remember { ambiente.apri(Menu(Notte.first().frase, voci = voci), Rect(0f, 500f, 1000f, 650f)) }
        Elenco(servizi, null, (Notte + Prima.drop(1)).insiemi())
    }
}

@PreviewTest
@AspettiInteri
@Composable
fun PercheDiUnaNotte() = AmbienteFilo(remember { red.filo.app.comune.Bozza() }) { Perche(RigaNotte(GIORNO, 0, ricerche = 6, app = 1, correzioni = 2), Spesa(31_000, stimata = true)) }

@PreviewTest
@Aspetti
@Composable
fun VociDellaPagina() = Foglio {
    Column {
        RigaDiTesto("Impara di notte", sotto = "Manda ad Anthropic ${Argomenti.joinToString(", e ") { it.esce }}", intera = true, valore = "Acceso · circa 0,72 $ questo mese") {}
        Argomenti.forEach { RigaDiTesto(it.titolo, valore = "Acceso") {} }
        RigaDiTesto("Cose imparate", valore = "43") {}
    }
}
