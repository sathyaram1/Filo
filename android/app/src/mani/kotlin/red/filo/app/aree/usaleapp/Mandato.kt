package red.filo.app.aree.usaleapp

import android.content.ClipData
import android.content.ClipboardManager
import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import red.filo.app.comune.Servizi
import red.filo.app.comune.apreBusta
import red.filo.app.comune.chiudeBusta
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.Consumo
import red.filo.app.comune.contratti.Foto
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.dollari

internal const val SCHERMATA_MANDATO = "usaleapp_mandato"

/** Una domanda ad Anthropic: [testo] è ciò che c'era di nuovo rispetto a quella prima. [costo]: microdollari. */
internal class Invio(val app: String, val testo: String, val foto: List<Foto>, val modello: String, val costo: Long)

/**
 * Tutto ciò che è uscito dal telefono negli ultimi compiti. Sta solo in memoria: ha dentro le schermate delle altre app.
 * [codice]: quello con cui Filo chiude in busta ciò che ha scritto un'app.
 */
internal class Mandati(private val codice: () -> String) {
    /** [riga]: quella che dice com'è finito. */
    private class DiUnCompito(val evento: Long, val riga: Long?, val invii: List<Invio>)

    private val tutti = MutableStateFlow(emptyList<DiUnCompito>())

    fun segna(evento: Long, app: String, nuovi: List<Messaggio>, consumo: Consumo) {
        val esiti = nuovi.filterIsInstance<Messaggio.EsitoDiAzione>()
        // Le righe della busta le ha messe Filo: una uguale scritta da un'app non può esserci, il codice non lo conosce.
        val busta = codice().let { setOf(apreBusta(it).trim(), chiudeBusta(it).trim()) }
        val testo = nuovi.mapNotNull { if (it is Messaggio.DellUtente) it.testo else (it as? Messaggio.EsitoDiAzione)?.testo }.joinToString("\n").lines().filterNot { it in busta }.joinToString("\n")
        val invio = Invio(app, testo, esiti.mapNotNull { it.foto }, consumo.modello, consumo.microdollari)
        tutti.update { t ->
            val era = t.find { it.evento == evento }
            (t - setOfNotNull(era) + DiUnCompito(evento, era?.riga, era?.invii.orEmpty() + invio)).takeLast(QUANTI)
        }
    }

    fun finito(evento: Long, riga: Long) = tutti.update { t -> t.map { if (it.evento == evento) DiUnCompito(evento, riga, it.invii) else it } }
    fun finiti(): List<Pair<Long, Long>> = tutti.value.mapNotNull { c -> c.riga?.let { c.evento to it } }
    fun togli(evento: Long) = tutti.update { t -> t.filter { it.evento != evento } }

    fun leggi(evento: Long?): List<Invio>? = tutti.value.find { it.evento == evento }?.invii

    @Composable
    fun di(evento: Long?): List<Invio>? {
        val adesso by tutti.collectAsState()
        return remember(adesso, evento) { leggi(evento) }
    }

    private companion object {
        const val QUANTI = 10
    }
}

@Composable
internal fun SchermataMandato(servizi: Servizi, mandati: Mandati, quale: String?) = PaginaMandato(mandati.di(quale?.toLongOrNull())) { testo ->
    servizi.contesto.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Filo", testo))
}

@Composable
internal fun PaginaMandato(invii: List<Invio>?, copia: (String) -> Unit) = LazyColumn(Modifier.fillMaxSize().padding(8.dp)) {
    if (invii == null) {
        item { RigaDiTesto("Non lo so più", sotto = "Ciò che mando lo tengo finché Filo è aperto, e solo per gli ultimi compiti", intera = true, alTocco = null) }
        return@LazyColumn
    }
    val costo = invii.sumOf { it.costo }
    item { RigaDiTesto("Tutto questo è andato ad Anthropic" + if (costo > 0) ", per ${dollari(costo)}" else "", sotto = "Ogni volta Filo rimanda anche ciò che sta sopra", intera = true, alTocco = null) }
    invii.forEachIndexed { i, invio ->
        item {
            RigaDiTesto(
                invio.testo, sotto = listOfNotNull("${i + 1}", invio.app, invio.modello, invio.costo.takeIf { it > 0 }?.let(::dollari)).joinToString(" · "), intera = true,
                menu = Menu("${invio.app}, invio ${i + 1}", null, listOf(VoceDiMenu("Copia") { copia(invio.testo) })),
            ) { copia(invio.testo) }
        }
        for (foto in invio.foto) item {
            val immagine = remember(foto) { BitmapFactory.decodeByteArray(foto.byte, 0, foto.byte.size)?.asImageBitmap() }
            if (immagine != null) Image(immagine, contentDescription = "L'immagine mandata di ${invio.app}", Modifier.fillMaxWidth().padding(16.dp), contentScale = ContentScale.FillWidth)
        }
    }
}
