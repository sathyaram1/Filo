package red.filo.app.aree.diventarecasa

import android.content.ComponentName
import android.graphics.drawable.ColorDrawable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.android.tools.screenshot.PreviewTest
import red.filo.app.Aspetti
import red.filo.app.AspettiInteri
import red.filo.app.Foglio
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.IconaColNome
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.VoceDiMenu

private val Nude = listOf("Telefono", "Messaggi", "Agenda finta", "Bussola", "Calcolatrice scientifica con un nome lungo", "Mappe finte", "Meteo", "Musica", "Orologio", "Posta", "Scuola", "Torcia")
    .mapIndexed { i, nome -> AppNuda(nome, ComponentName("prova", nome), if (i % 4 == 3) null else ColorDrawable(listOf(0xFF3B7DD8, 0xFF2E9E5B, 0xFFB8503C)[i % 3].toInt())) }

@PreviewTest
@AspettiInteri
@Composable
fun CasaDiRiserva() = AndroidView({ ElencoDiRiserva(it, {}) { Nude }.apply { mostra(Nude) } }, Modifier.fillMaxSize())

/** Le voci dell'area coi valori scritti qui, e quelle delle altre com'è probabile che siano. */
@Composable
private fun Voci(casa: String) = Column {
    RigaDiTesto("Filo è la casa", valore = casa) {}
    RigaDiTesto("Questa settimana", valore = "Usato il 62% · riparte lunedì") {}
    RigaDiTesto("Modello", valore = "Opus 5.6") {}
    RigaDiTesto("Usa una chiave tua") {}
    RigaDiTesto("Vede quali app usi", valore = "Acceso") {}
    RigaDiTesto("Legge le notifiche", valore = "Spento") {}
    RigaDiTesto("Cerca fra le persone", valore = "Spento") {}
    RigaDiTesto("Filo si è chiuso martedì alle 7:40") {}
}

@PreviewTest
@Aspetti
@Composable
fun LaPaginaDiFilo() = Foglio { Voci("Spento, ora è Nova") }

@PreviewTest
@AspettiInteri
@Composable
fun LaPaginaSpiegaPrimaDiUscire() = AmbienteFilo(remember { Bozza() }) {
    val ambiente = LocalAmbiente.current
    remember { ambiente.apri(Menu("Legge le notifiche", Permesso.NOTIFICHE.guida, listOf(VoceDiMenu("Apri") {})), Rect(0f, 500f, 1000f, 650f)) }
    Voci("Acceso")
}

@PreviewTest
@Aspetti
@Composable
fun UltimaChiusura() = Foglio {
    MessaggioDelFilo(CosaNelFilo.Nota("Filo si è chiuso martedì alle 7:40. I tuoi dati sono rimasti com'erano.\n\nQui sotto c'è ciò che serve a chi costruisce Filo per capire il perché:\n\nFilo 0.1, Android 15, Motorola Prova\njava.lang.IllegalStateException\n  red.filo.app.Prova.fai(Prova.kt:12)"))
}

/** Ogni frase che la riga può dire, com'è scritta davvero, sulle righe che le dà la casa. */
@Composable
private fun Righe(vararg testi: String) = Foglio { Column(verticalArrangement = Arrangement.spacedBy(4.dp)) { testi.forEach { RigaDiTesto(it, righe = 8) {} } } }

@PreviewTest
@Aspetti
@Composable
fun LaRigaDelPrimoAvvio() = Righe(
    "Incolla la chiave di Filo", Permesso.USO_DELLE_APP.motivo, "${Permesso.USO_DELLE_APP.guida} · Apri", "Fatto: ora vedo quali app usi", Permesso.NOTIFICHE.motivo,
    "Forse Android tiene bloccata questa voce · Sblocca", "Tocca i tre puntini in alto a destra, poi «Consenti impostazioni con restrizioni» · Apri", Permesso.CASA.motivo,
)

@PreviewTest
@Aspetti
@Composable
fun LaRigaDeiProblemi() = Righe(
    "Fatto: il tasto casa ora porta qui", "Non vedo più le notifiche · Riattiva", "Il telefono mi ha chiuso lunedì dalle 23:10 circa alle 7:00 · Evita",
    "Cerca «Gestione app in background» e togli il limite a Filo · Apri", "Alle 7:40 mi ero bloccato, ora funziono · Cosa è successo",
)

/** Un passo al suo posto: la casa funziona già, e la riga le sta sopra. */
@PreviewTest
@AspettiInteri
@Composable
fun UnPassoNellaCasa() {
    val bozza = remember { Bozza() }
    AmbienteFilo(bozza) {
        Column(Modifier.fillMaxSize().padding(16.dp), Arrangement.spacedBy(8.dp, androidx.compose.ui.Alignment.Bottom)) {
            RigaDiTesto(Permesso.NOTIFICHE.motivo, righe = 8) {}
            Row(Modifier.fillMaxWidth()) { listOf("Telefono", "Messaggi", "Fotocamera", "Browser").forEach { IconaColNome(it, null, Modifier.weight(1f)) {} } }
            Barra(bozza, {})
        }
    }
}
