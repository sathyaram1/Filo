package red.filo.app.aree.browser

import android.app.Activity
import android.app.KeyguardManager
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.InterceptPlatformTextInput
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.PlatformTextInputMethodRequest
import androidx.compose.ui.platform.UriHandler
import kotlinx.coroutines.launch
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Mossa
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.piena

/**
 * Attorno a una pagina in incognito: una barra sua, che nessun altro legge, e niente nelle app recenti. Chi rientra da
 * fuori passa prima dallo sblocco del telefono.
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
internal fun InIncognito(pagine: Pagine, pagina: Pagina, contenuto: @Composable () -> Unit) {
    val attivita = LocalActivity.current
    DisposableEffect(attivita) {
        attivita?.window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        onDispose { attivita?.window?.clearFlags(WindowManager.LayoutParams.FLAG_SECURE) }
    }
    val fuori by pagine.fuoriDallIncognito.collectAsState()
    if (fuori) return Cancello(pagine)
    // Aperta apposta e ancora vuota: si comincia a scrivere.
    val vuota = remember(pagina) { pagina.indirizzo.isEmpty() && pagina.vista.value == null }
    LaunchedEffect(pagina) { if (vuota) pagina.bozza.apriLaTastiera() }
    val link = remember(pagina) { object : UriHandler { override fun openUri(uri: String) = pagina.apri(uri) } }
    InterceptPlatformTextInput({ richiesta, poi ->
        poi.startInputMethod(PlatformTextInputMethodRequest { info -> richiesta.createInputConnection(info).also { info.imeOptions = info.imeOptions or EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING } })
    }) {
        CompositionLocalProvider(LocalUriHandler provides link) { AmbienteFilo(pagina.bozza, contenuto = contenuto) }
    }
}

@Composable
private fun Cancello(pagine: Pagine) {
    val guardia = remember { pagine.contesto.getSystemService(KeyguardManager::class.java) }
    val esito = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { if (it.resultCode == Activity.RESULT_OK) pagine.fuoriDallIncognito.value = false }
    fun chiedi() {
        @Suppress("DEPRECATION")
        val sblocco = guardia.createConfirmDeviceCredentialIntent("Incognito", "Sblocca per rientrare")
        // Un telefono senza blocco non ha niente da chiedere.
        if (sblocco == null) pagine.fuoriDallIncognito.value = false else esito.launch(sblocco)
    }
    var chiesto by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(Unit) { if (!chiesto) { chiesto = true; chiedi() } }
    Column(Modifier.fillMaxSize().safeDrawingPadding(), Arrangement.Bottom) {
        RigaDiTesto("Chiudi l'incognito", comando = true) { pagine.chiudiLIncognito() }
        RigaDiTesto("Incognito aperto · Sblocca per rientrare", accesa = true) { chiedi() }
    }
}

/** Ciò che si legge sopra la sua barra. Non viene dalla ricerca di tutti: niente resta fra le abitudini. */
internal class RigheInIncognito(private val pagina: Pagina, private val mosse: Mosse, private val chiedi: () -> Unit) {
    private val bozza get() = pagina.bozza

    private fun righe(c: Bozza.Contenuto): List<Mossa> =
        if (c.allegati.isNotEmpty() || c.testo.isBlank()) emptyList() else mosse.scrivendo(c.testo.trim(), pagina) { pagina.vai(it) }

    private fun accesa(righe: List<Mossa>) = righe.find { it.accesa == Mossa.Accesa.SEMPRE } ?: righe.find { it.accesa == Mossa.Accesa.SE_NIENT_ALTRO }

    private fun fai(mossa: Mossa) {
        bozza.prendiTutto()
        pagina.ambito.launch { mossa.riga.alTocco?.invoke() }
    }

    fun invio() {
        val righe = righe(bozza.contenuto.value)
        val quale = accesa(righe) ?: if (pagina.indirizzo.isEmpty()) righe.firstOrNull() else null
        if (quale != null) fai(quale) else if (pagina.indirizzo.isNotEmpty()) chiedi()
    }

    @Composable
    fun Disegno(alFatto: () -> Unit) {
        val scritto by bozza.contenuto.collectAsState()
        val come by pagina.come.collectAsState()
        val righe = remember(scritto, come) { righe(scritto) }
        val accesa = accesa(righe) ?: righe.firstOrNull().takeIf { come.indirizzo.isEmpty() }
        Column {
            LazyColumn(Modifier.weight(1f, fill = false), reverseLayout = true) {
                items(righe) { m -> RigaDiTesto(m.riga.testo, sotto = m.riga.dettaglio, icona = m.riga.icona?.invoke(), accesa = m === accesa, menu = m.riga.menu) { alFatto(); fai(m) } }
                if (scritto.vuoto && come.indirizzo.isNotEmpty()) item {
                    val menu = Menu(come.indirizzo, voci = listOf(VoceDiMenu("Copia") { pagina.pagine.copia(come.indirizzo, segreto = true) }))
                    RigaDiTesto(come.indirizzo, sotto = "L'indirizzo di questa pagina", icona = segno(Segno.GLOBO), menu = menu) { bozza.scrivi(come.indirizzo) }
                }
            }
            if (scritto.piena && come.indirizzo.isNotEmpty()) RigaDiTesto("Chiedi su questa pagina", icona = segno(Segno.FILO), accesa = accesa == null) { alFatto(); chiedi() }
        }
    }
}
