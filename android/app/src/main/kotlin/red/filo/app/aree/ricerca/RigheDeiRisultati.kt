package red.filo.app.aree.ricerca

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalFocusManager
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.CHIEDI_A_FILO
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.VoceDiRicerca

const val TUTTE_LE_APP = "Tutte le app"

/** Le righe sopra la barra, dal basso: prima ciò che sta fermo («Chiedi a Filo», «Tutte le app»), poi il resto, che scorre. */
@Composable
fun RigheDeiRisultati(cercatore: Cercatore, modifier: Modifier = Modifier) {
    val righe by cercatore.righe.collectAsState()
    val chiuse by cercatore.chiuse.collectAsState()
    val fuoco = LocalFocusManager.current
    val alPrimo = remember { cercatore.chiuse.value }
    LaunchedEffect(chiuse) { if (chiuse != alPrimo) fuoco.clearFocus() }
    // Con la tastiera aperta il primo «indietro» chiude lei: qui arriva il secondo.
    BackHandler { cercatore.mettiDaParte(); fuoco.clearFocus() }
    val lista = rememberLazyListState()
    // Con le chiavi la lista terrebbe ferma la riga di prima, e la migliore resterebbe nascosta in fondo.
    SideEffectAlCambio(righe.contenuto) { lista.requestScrollToItem(0) }
    val scritto = righe.contenuto.piena

    Column(modifier) {
        LazyColumn(Modifier.weight(1f, fill = false), lista, reverseLayout = true) {
            if (scritto) {
                if (righe.proponiPersone) item("persone") { CercaFraLePersone(cercatore) }
                items(righe.esito?.risultati.orEmpty(), { it.voce.id }) { r ->
                    RigaDiUnaVoce(cercatore, r.voce, accesa = r === righe.esito?.accesa, nascosta = r.nascosta)
                }
            } else {
                righe.frase?.let { frase -> item("frase") { LaFrase(cercatore, frase.testo.ifBlank { "Allegati: ${frase.allegati.size}" }) } }
                items(righe.ultime, { it.id }) { RigaDiUnaVoce(cercatore, it) }
            }
        }
        if (scritto) {
            RigaDiTesto(CHIEDI_A_FILO, icona = segno(Segno.FILO), accesa = righe.esito?.accesa == null, menu = cercatore.menuDiChiedi, alTocco = cercatore::chiedi)
        } else if (cercatore.tutteLeApp) {
            RigaDiTesto(TUTTE_LE_APP, icona = segno(Segno.GRIGLIA), alTocco = cercatore::apriTutteLeApp)
        }
    }
}

@Composable
private fun <T> SideEffectAlCambio(di: T, fai: () -> Unit) {
    val visto = remember { arrayOf<Any?>(null) }
    SideEffect {
        if (visto[0] !== di) {
            visto[0] = di
            fai()
        }
    }
}

@Composable
private fun CercaFraLePersone(cercatore: Cercatore) = RigaDiTesto(
    Permesso.PERSONE.motivo, icona = segno(Segno.PERSONA),
    menu = Menu(Permesso.PERSONE.motivo, "Per trovare le persone della tua rubrica Filo chiede il permesso ad Android. I nomi restano in questo telefono."),
    alVia = { cercatore.nonCercareFraLePersone() }, alTocco = cercatore::cercaFraLePersone,
)

@Composable
private fun LaFrase(cercatore: Cercatore, testo: String) {
    val contesto = androidx.compose.ui.platform.LocalContext.current
    RigaDiTesto(
        testo, icona = segno(Segno.MATITA),
        menu = Menu(testo, voci = listOf(VoceDiMenu("Copia") { contesto.copia(testo) }, VoceDiMenu("Togli", cercatore::togliFrase))),
        alTocco = cercatore::riprendi,
    )
}

@Composable
private fun RigaDiUnaVoce(cercatore: Cercatore, voce: VoceDiRicerca, accesa: Boolean = false, nascosta: Boolean = false) {
    val ambiente = LocalAmbiente.current
    val dove = remember { arrayOf(Rect.Zero) }
    val contesto = androidx.compose.ui.platform.LocalContext.current
    val menu = remember(voce, nascosta) {
        val altri = { titolo: Menu -> ambiente.apri(titolo, dove[0]) }
        Menu(
            voce.nome,
            voci = cercatore.voci(voce, contesto, altri) +
                if (nascosta) VoceDiMenu("Rimettila fra i risultati") { cercatore.rimetti(voce) } else VoceDiMenu("Non mostrarlo più") { cercatore.nascondi(voce) },
            cosa = CosaTrascinabile(voce.nome, voce.comeArgomento),
        )
    }
    RigaDiTesto(
        voce.nome, Modifier.onGloballyPositioned { dove[0] = it.boundsInRoot() },
        sotto = if (nascosta) listOfNotNull(voce.sottotitolo, "nascosto").joinToString(" · ") else voce.sottotitolo,
        icona = immagine(voce), accesa = accesa, menu = menu,
    ) { cercatore.apri(voce) }
}

/** Le voci del menu che dipendono da che cosa è. */
private fun Cercatore.voci(voce: VoceDiRicerca, contesto: Context, altri: (Menu) -> Unit): List<VoceDiMenu> {
    val app = voce.apri as? Apertura.App
    return when {
        voce.tipo == TipoDiVoce.PERSONA -> persona(voce)?.let { p ->
            fun con(testo: String, modo: Modo) = VoceDiMenu(testo) { apri(voce, modo) }
            val restano = p.modi - setOfNotNull(p.chiama, p.scrivi)
            listOfNotNull(
                p.chiama?.let { con("Chiama", it) }, p.scrivi?.let { con("Scrivi", it) },
                VoceDiMenu("Altri modi") { altri(Menu(voce.nome, voci = p.modi.map { con(it.nome, it) })) }.takeIf { restano.isNotEmpty() },
            )
        }.orEmpty()
        voce.tipo == TipoDiVoce.APP && app != null -> scorciatoie(app.pacchetto).take(SCORCIATOIE).map { s -> VoceDiMenu(s.nome) { apri(s) } } +
            VoceDiMenu("Informazioni") { telefono.informazioni(app) } +
            listOfNotNull(VoceDiMenu("Disinstalla") { apri(Intent(Intent.ACTION_DELETE, Uri.fromParts("package", app.pacchetto, null))) }.takeIf { telefono.siDisinstalla(app.pacchetto) })
        voce.tipo == TipoDiVoce.FILO -> listOf(
            VoceDiMenu("Copia") { contesto.copia(voce.testoIntero) },
            VoceDiMenu("Condividi") { apri(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, voce.testoIntero), null)) },
        )
        else -> emptyList()
    }
}

/** Android non ne disegna di più nemmeno nelle altre case; le altre si trovano scrivendole. */
private const val SCORCIATOIE = 5

private fun Context.copia(testo: String) = getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(testo.take(40), testo))
