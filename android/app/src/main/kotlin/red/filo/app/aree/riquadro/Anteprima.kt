package red.filo.app.aree.riquadro

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.json.JSONObject
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.BarreDiAndroid
import red.filo.app.comune.componenti.LocalSfondoScuro
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.sfondoDelTelefonoScuro
import red.filo.app.comune.contratti.Permesso

/** Il riquadro prima di metterlo in casa, sullo sfondo del telefono: si guarda, si cambia con una frase, si mette. */
@Composable
internal fun AnteprimaDelRiquadro(riquadri: Riquadri, argomento: String?) {
    val ambito = rememberCoroutineScope()
    val servizi = riquadri.servizi
    val bozza = remember { Bozza() }
    var json by rememberSaveable(argomento) { mutableStateOf(argomento) }
    var avviso by rememberSaveable(argomento) { mutableStateOf(argomento?.let { runCatching { JSONObject(it).optString("nota") }.getOrNull() }?.ifEmpty { null }) }
    var lavora by remember { mutableStateOf(false) }
    val d = remember(json) { json?.let { runCatching { leggiDescrizione(it) }.getOrNull() } }

    fun cambia() {
        val frase = bozza.contenuto.value.testo.trim()
        if (frase.isEmpty() || lavora) return
        lavora = true
        ambito.launch {
            try {
                val c = riquadri.componi.componi(frase, d)
                riquadri.segnaMancanti(c.manca)
                c.descrizione?.let { json = it.inJson().toString() }
                avviso = listOfNotNull(c.manca.takeIf { it.isNotEmpty() }?.let { "Non so ancora mostrare: ${it.joinToString(", ")}" }, c.nota).joinToString(". ").ifEmpty { null }
                bozza.scrivi("")
            } catch (no: Rifiuto) {
                // La frase resta nella barra: si corregge, o si rimanda com'è.
                avviso = no.message
            } finally {
                lavora = false
            }
        }
    }

    val scuro = sfondoDelTelefonoScuro()
    BarreDiAndroid(scuro)
    CompositionLocalProvider(LocalSfondoScuro provides scuro) {
        Vista(d, d?.let { istante(riquadri, it) }, avviso ?: if (json != null && d == null) "Questo riquadro non si legge più" else null, lavora, eQuello = d != null && riquadri.attuale == d,
            alCalendario = { servizi.ambito.launch { servizi.permessi.chiedi(Permesso.CALENDARIO) } },
            alMetti = { d?.let { servizi.ambito.launch { riquadri.metti(it) }; servizi.navigazione.allaBase() } },
        ) { Barra(bozza, ::cambia, Modifier.padding(horizontal = 12.dp).padding(top = 4.dp, bottom = 8.dp), invito = if (d == null) "Cosa vuoi vedere in casa?" else "Cosa cambio?") }
    }
}

@Composable
internal fun Vista(d: Descrizione?, i: Istante?, avviso: String?, lavora: Boolean, eQuello: Boolean, alCalendario: () -> Unit = {}, alMetti: () -> Unit = {}, barra: @Composable () -> Unit) {
    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.Bottom) {
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.BottomStart) {
            if (d != null && i != null) DisegnoRiquadro(d, i, Modifier.fillMaxWidth(), tocca = if (i.calendario) null else { cosa, _ -> if (cosa is Cosa.Impegno) alCalendario() })
        }
        if (avviso != null && !lavora) RigaDiTesto(avviso, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, intera = true, alTocco = null)
        if (lavora) RigaDiTesto(if (d == null) "Lo preparo…" else "Lo cambio…", Modifier.semantics { liveRegion = LiveRegionMode.Polite }, alTocco = null)
        else if (d != null && !eQuello) RigaDiTesto("Mettilo in casa", comando = true, alTocco = alMetti)
        barra()
    }
}
