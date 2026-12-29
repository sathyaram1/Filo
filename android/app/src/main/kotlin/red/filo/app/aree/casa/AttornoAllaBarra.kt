package red.filo.app.aree.casa

import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.platform.LocalWindowInfo
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.Dispatchers
import red.filo.app.comune.Bozza
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.SCRIVI_A_FILO
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.RIMETTI
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.nomeBreve

/**
 * Sopra la barra, finché nessuna area porta i risultati: la frase lasciata a metà, vicino al pollice, e «Tutte le app».
 * Scrivendo una parola si ritrovano anche le frasi più vecchie.
 */
@Composable
fun SenzaRicerca(servizi: Servizi) {
    val lasciate by servizi.bozza.lasciate.collectAsState()
    val scritto by servizi.bozza.contenuto.collectAsState()
    var tolta by remember { mutableStateOf<Bozza.Lasciata?>(null) }
    LaunchedEffect(tolta) { if (tolta != null) { delay(10_000); tolta = null } }
    val cercato = scritto.testo.trim()
    val trovate = if (cercato.isEmpty()) lasciate.take(1) else lasciate.filter { it.inUnaRiga().contains(cercato, ignoreCase = true) }.take(5)
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState(), reverseScrolling = true), Arrangement.Bottom) {
        RigaDiTesto("Tutte le app") { servizi.navigazione.apri(Navigazione.TUTTE_LE_APP) }
        trovate.asReversed().forEach { frase ->
            val menu = Menu(frase.inUnaRiga(), "L'hai lasciata a metà", listOf(VoceDiMenu("Togli") { servizi.bozza.scorda(frase); tolta = frase }))
            RigaDiTesto(frase.inUnaRiga(), sotto = "Lasciata a metà", menu = menu) { servizi.bozza.riprendi(frase) }
        }
        tolta?.let { frase -> RigaDiTesto("Frase tolta · $RIMETTI") { servizi.bozza.rimetti(frase); tolta = null } }
    }
}

private fun Bozza.Lasciata.inUnaRiga() = (listOf(contenuto.testo.trim()) + contenuto.allegati.map { it.nomeBreve }).filter { it.isNotEmpty() }.joinToString(" · ")
