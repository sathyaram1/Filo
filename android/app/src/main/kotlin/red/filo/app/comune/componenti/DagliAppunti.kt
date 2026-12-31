package red.filo.app.comune.componenti

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.platform.LocalWindowInfo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu

const val INCOLLA_E_CHIEDI = "Incolla e chiedi"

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
    return Menu(SCRIVI_A_FILO, voci = listOf(VoceDiMenu(INCOLLA_E_CHIEDI) { incolla(servizi, incollata, illeggibile) }))
}

/** Ciò che è copiato si legge solo qui, dopo il tocco. */
fun incolla(servizi: Servizi, incollata: () -> Unit, illeggibile: () -> Unit) {
    val appunti = servizi.contesto.getSystemService(ClipboardManager::class.java)
    servizi.ambito.launch {
        val cosa = withContext(Dispatchers.IO) { runCatching { appunti.primaryClip?.getItemAt(0)?.let { allegatoDa(servizi.contesto, it) } }.getOrNull() } ?: return@launch illeggibile()
        servizi.bozza.allega(cosa)
        withContext(Dispatchers.Main) { incollata() }
    }
}

/** Una cosa copiata, o trascinata da un'altra app. Nullo se è vuota. */
fun allegatoDa(contesto: Context, cosa: ClipData.Item): Allegato? {
    cosa.uri?.takeIf { it.scheme == "content" }?.let { return daIndirizzo(contesto, it) }
    val testo = (cosa.uri?.toString() ?: cosa.coerceToText(contesto).toString()).trim().ifEmpty { return null }
    return if (Regex("https?://\\S+").matches(testo)) Allegato.Link(testo) else Allegato.Testo(testo)
}

private fun daIndirizzo(contesto: Context, indirizzo: Uri): Allegato {
    val tipo = contesto.contentResolver.getType(indirizzo) ?: "application/octet-stream"
    if (tipo.startsWith("image/")) return Allegato.Immagine(indirizzo.toString(), tipo)
    val scheda = contesto.contentResolver.query(indirizzo, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use {
        if (it.moveToFirst()) it.getString(0) to (if (it.isNull(1)) null else it.getLong(1)) else null
    }
    return Allegato.File(indirizzo.toString(), scheda?.first ?: "File copiato", tipo, scheda?.second)
}
