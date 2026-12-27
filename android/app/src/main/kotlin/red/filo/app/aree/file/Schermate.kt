package red.filo.app.aree.file

import android.app.Activity
import android.provider.MediaStore
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts.StartIntentSenderForResult
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import red.filo.app.comune.Bozza
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiRicerca

/** Tutti i file che rispondono a una frase, dal migliore: le stesse righe dei risultati, senza il tetto. */
@Composable
internal fun FileTrovati(servizi: Servizi, trovafile: Trovafile, frase: String) {
    val cambi by trovafile.cambi.collectAsState()
    val avviso by trovafile.avviso.collectAsState()
    val ambito = rememberCoroutineScope()
    val trovati by produceState<Pair<Frase, Cercati>?>(null, frase, cambi) { value = withContext(Dispatchers.Default) { trovafile.tutti(frase) } }

    // «Chiedi a Filo» mette il file nella barra, che sta nella casa.
    val gia = remember { servizi.bozza.contenuto.value.allegati.size }
    LaunchedEffect(Unit) {
        servizi.bozza.contenuto.first { it.allegati.size > gia }
        servizi.navigazione.allaBase()
    }

    val (letta, cercati) = trovati ?: return
    val quanti = Trovafile.conIPunti(cercati.file.size)
    val titolo = trovafile.senza(letta, cercati.cadute) ?: letta.descritta().replaceFirstChar { it.uppercase() }
    Column(Modifier.fillMaxSize()) {
        MessaggioDelFilo(CosaNelFilo.Nota(if (cercati.file.isEmpty()) trovafile.nonTrovo(letta) else "$titolo · $quanti"))
        avviso?.takeIf { it.frase == frase }?.riga?.let { riga -> RigaDiTesto(riga.testo, sotto = riga.dettaglio, icona = riga.icona?.invoke()) { ambito.launch { riga.alTocco?.invoke() } } }
        LazyColumn(Modifier.weight(1f)) {
            items(cercati.file, key = { it.file.chiave }) { trovato ->
                val voce = remember(trovato) { trovafile.voce(trovato) }
                RigaDiUnFile(voce, trovafile.icona(voce), remember(voce) { trovafile.menu(voce, frase) }) { if (trovafile.apri(voce, frase)) trovafile.haScelto(trovato.file, frase) }
            }
        }
    }
}

@Composable
internal fun RigaDiUnFile(voce: VoceDiRicerca, icona: Painter, menu: Menu? = null, alTocco: () -> Unit) =
    RigaDiTesto(voce.nome, sotto = voce.sottotitolo, icona = icona, menu = menu, nomeDiFile = true, alTocco = alTocco)

/** Il nome di adesso è già scritto, senza l'estensione: quella si legge nella riga e non si cambia. */
@Composable
internal fun SchermataRinomina(servizi: Servizi, trovafile: Trovafile, argomento: String) {
    val dati = remember(argomento) { runCatching { JSONObject(argomento) }.getOrNull() }
    val file = remember(argomento) { dati?.optString("file")?.let(trovafile::file) } ?: return LaunchedEffect(argomento) { servizi.navigazione.indietro() }
    val frase = dati?.optString("frase").orEmpty()
    val ambito = rememberCoroutineScope()
    var scritto by rememberSaveable { mutableStateOf(Rinomina.senzaEstensione(file.nome)) }
    val bozza = remember { Bozza(Bozza.Contenuto(scritto)).also { it.apriLaTastiera() } }
    LaunchedEffect(bozza) { bozza.contenuto.collect { scritto = it.testo } }
    var no by remember { mutableStateOf<String?>(null) }
    var inCorso by remember { mutableStateOf(false) }

    suspend fun prova(): Rinomina.Esito = trovafile.rinomina(file, bozza.contenuto.value.testo).also { esito ->
        when (esito) {
            is Rinomina.Esito.Fatto -> {
                if (esito.nome != file.nome) {
                    val evento = servizi.filo.aggiungi(CosaNelFilo.Azione(Rinomina.detto(file, esito.nome), Disfa(RINOMINA_FILE, Rinomina.ricevuta(file, esito.nome))))
                    trovafile.haRinominato(frase, esito.nome, evento.id)
                }
                servizi.navigazione.indietro()
            }
            is Rinomina.Esito.No -> no = esito.perche
            Rinomina.Esito.Sparito -> {
                trovafile.sparito()
                servizi.navigazione.indietro()
            }
            Rinomina.Esito.ServeUnSi -> Unit
        }
    }

    // Un no alla domanda di Android lascia tutto com'era, qui compreso: il nome resta scritto.
    val conferma = rememberLauncherForActivityResult(StartIntentSenderForResult()) { risposta ->
        if (risposta.resultCode == Activity.RESULT_OK) ambito.launch { if (prova() == Rinomina.Esito.ServeUnSi) no = NON_LASCIA }
    }

    fun rinomina() {
        if (inCorso) return
        inCorso = true
        no = null
        ambito.launch {
            try {
                if (prova() != Rinomina.Esito.ServeUnSi) return@launch
                val domanda = if (Rinomina.siPuo) MediaStore.createWriteRequest(servizi.contesto.contentResolver, listOf(file.indirizzo)) else null
                if (domanda == null) no = NON_LASCIA else conferma.launch(IntentSenderRequest.Builder(domanda.intentSender).build())
            } finally {
                inCorso = false
            }
        }
    }

    PaginaRinomina(file.nome, Miniature.di(file), bozza, no, ::rinomina)
}

@Composable
internal fun PaginaRinomina(nome: String, icona: Painter, bozza: Bozza, no: String?, alInvio: () -> Unit) = Column(Modifier.fillMaxSize()) {
    Spacer(Modifier.weight(1f))
    RigaDiTesto(nome, icona = icona, nomeDiFile = true, alTocco = null)
    no?.let { BasicText(it, Modifier.padding(horizontal = Tema.margine, vertical = 8.dp), style = Tema.testoTenue.copy(color = Tema.accento)) }
    Barra(bozza, alInvio, Modifier.padding(Tema.margine), invito = "Nome nuovo")
}

private const val NON_LASCIA = "Android non mi lascia cambiare questo nome"
