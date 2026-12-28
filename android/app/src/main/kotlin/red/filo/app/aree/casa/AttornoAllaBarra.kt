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

/** «Incolla e chiedi», finché c'è qualcosa di copiato. [incollata]: da qui si scrive; [illeggibile]: ciò che è copiato non si apre. */
@Composable
fun menuDellaBarra(servizi: Servizi, volte: Int, incollata: () -> Unit, illeggibile: () -> Unit): Menu? {
    if (LocalInspectionMode.current) return null
    val appunti = remember { servizi.contesto.getSystemService(ClipboardManager::class.java) }
    // Android lascia guardare gli appunti solo a chi è davanti: si riguarda ogni volta che la finestra torna attiva.
    val davanti = LocalWindowInfo.current.isWindowFocused
    var copiato by remember { mutableStateOf(false) }
    DisposableEffect(davanti, volte) {
        val ascolto = ClipboardManager.OnPrimaryClipChangedListener { copiato = appunti.hasPrimaryClip() }
        copiato = appunti.hasPrimaryClip()
        appunti.addPrimaryClipChangedListener(ascolto)
        onDispose { appunti.removePrimaryClipChangedListener(ascolto) }
    }
    if (!copiato) return null
    return Menu(SCRIVI_A_FILO, voci = listOf(VoceDiMenu("Incolla e chiedi") {
        servizi.ambito.launch {
            val cosa = withContext(Dispatchers.IO) { copiato(servizi.contesto, appunti) } ?: return@launch illeggibile()
            servizi.bozza.allega(cosa)
            withContext(Dispatchers.Main) { incollata() }
        }
    }))
}

private fun copiato(contesto: Context, appunti: ClipboardManager): Allegato? = runCatching {
    val cosa = appunti.primaryClip?.getItemAt(0) ?: return null
    cosa.uri?.takeIf { it.scheme == "content" }?.let { return daIndirizzo(contesto, it) }
    val testo = (cosa.uri?.toString() ?: cosa.coerceToText(contesto).toString()).trim().ifEmpty { return null }
    if (Regex("https?://\\S+").matches(testo)) Allegato.Link(testo) else Allegato.Testo(testo)
}.getOrNull()

private fun daIndirizzo(contesto: Context, indirizzo: Uri): Allegato {
    val tipo = contesto.contentResolver.getType(indirizzo) ?: "application/octet-stream"
    if (tipo.startsWith("image/")) return Allegato.Immagine(indirizzo.toString(), tipo)
    val scheda = contesto.contentResolver.query(indirizzo, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use {
        if (it.moveToFirst()) it.getString(0) to (if (it.isNull(1)) null else it.getLong(1)) else null
    }
    return Allegato.File(indirizzo.toString(), scheda?.first ?: "File copiato", tipo, scheda?.second)
}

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
