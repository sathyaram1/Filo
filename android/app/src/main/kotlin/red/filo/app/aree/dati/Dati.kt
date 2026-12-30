package red.filo.app.aree.dati

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.AlarmClock
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.CreateDocument
import androidx.activity.result.contract.ActivityResultContracts.OpenDocument
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.net.toUri
import androidx.lifecycle.compose.LifecycleResumeEffect
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.launch
import org.json.JSONObject
import red.filo.app.AttivitaPrincipale.Companion.DA_UN_AVVISO
import red.filo.app.comune.Area
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.VoceDiPagina.Posto
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CopiaDeiDati
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAnnulla
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca

internal const val SCHERMATA_SALVA = "dati.salva"
internal const val SCHERMATA_RIMETTI = "dati.rimetti"
internal const val SCHERMATA_CANCELLA = "dati.cancella"
internal const val SCHERMATA_VUOTO = "dati.vuoto"

/** Resta scritto nel filo: non si cambia più. */
internal const val RIMETTI_DATI = "rimetti_dati"

/** L'argomento di chi salva per poi cancellare: finita la copia si torna di là. */
private const val POI_CANCELLA = "poi_cancella"

/** Una delle tre cose, come si chiede: dalla pagina, dalla barra o a parole. Tutte aprono la schermata e basta. */
private enum class Cosa(val schermata: String, val posto: Posto, val azione: String, val testo: String, val spiegazione: String, vararg val parole: String) {
    SALVA(
        SCHERMATA_SALVA, Posto.COPIA_DEI_DATI, "salva_dati", "Salva i dati in un file",
        "I dati di Filo stanno solo su questo telefono. Qui li metti in un file: serve se cambi telefono, se si rompe, o per leggerli sul computer.",
        "salva i dati", "copia dei dati", "cambio telefono", "telefono nuovo", "esporta", "backup",
    ),
    RIMETTI(
        SCHERMATA_RIMETTI, Posto.COPIA_DEI_DATI, RIMETTI_DATI, "Rimetti i dati da un file",
        "Aggiunge ciò che c'è in una copia salvata prima. Vedi cosa entra prima di dire sì, e quello che c'è già resta.",
        "rimetti i dati", "recupera i dati", "ripristina", "importa",
    ),
    CANCELLA(
        SCHERMATA_CANCELLA, Posto.CANCELLA_TUTTO, "cancella_tutto", "Cancella tutto",
        "Toglie da questo telefono tutto ciò che Filo ha raccolto, anche la tua chiave e il tuo posto. Sveglie, eventi e messaggi già mandati restano.",
        "cancella i dati", "svuota filo", "azzera filo", "do via il telefono",
    ),
}

/** Le tre voci della pagina di Filo sui dati: salvarli in un file, rimetterli, cancellare tutto (6.11, 6.21). */
object Dati : Area {
    override val nome = "dati"

    override fun vociDiPagina(servizi: Servizi) = Cosa.entries.map { cosa ->
        val valore = servizi.lavoriSuiDati.ultima.onStart { servizi.lavoriSuiDati.guardaLaCopia() }.map { copia ->
            if (cosa != Cosa.SALVA) null
            else "Ultima copia: ${copia?.let { giorno(it.quando) + it.seNonSiTrova() } ?: "mai"}. Se disinstalli Filo, i dati spariscono"
        }
        VoceDiPagina(cosa.posto, cosa.testo, cosa.spiegazione, valore) { servizi.navigazione.apri(cosa.schermata) }
    }

    override fun fonti(servizi: Servizi): List<FonteDiRicerca> = listOf(object : FonteDiRicerca {
        override val nome = "dati"
        override suspend fun aggiorna(tabella: TabellaDiRicerca) = tabella.scrivi(
            nome,
            Cosa.entries.map { cosa ->
                val parole = listOf(cosa.testo, *cosa.parole).map { Parola(it, Origine.NOME) }
                VoceDiRicerca(nome, cosa.azione, TipoDiVoce.IMPOSTAZIONE, cosa.testo, parole = parole, apri = Apertura.Schermata(cosa.schermata))
            },
        )
    })

    override fun azioni(servizi: Servizi): List<Azione> = Cosa.entries.map { cosa ->
        object : Azione {
            override val nome = cosa.azione
            override val descrizione = "Apre la schermata «${cosa.testo}». ${cosa.spiegazione} Lo fa e lo conferma chi usa il telefono, da lì."
            override val costo = Costo.IN_CHAT
            override val senzaRete = true
            override fun cosaSuccede(argomenti: JSONObject) = "Aprire «${cosa.testo}»"
            override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
                servizi.navigazione.apri(cosa.schermata)
                return EsitoAzione.Fatta("Aperta «${cosa.testo}»")
            }
            override suspend fun annulla(ricevuta: String) = cosa == Cosa.RIMETTI && servizi.lavoriSuiDati.annullaRimessa(ricevuta)
        }
    }

    override fun schermate(servizi: Servizi) = listOf(
        Schermata(SCHERMATA_SALVA) { Salva(servizi, poiCancella = it == POI_CANCELLA, daUnAvviso = it == DA_UN_AVVISO) },
        Schermata(SCHERMATA_RIMETTI) { Rimetti(servizi, daUnAvviso = it == DA_UN_AVVISO) },
        Schermata(SCHERMATA_CANCELLA) { Cancella(servizi) },
        Schermata(SCHERMATA_VUOTO) { Vuoto(servizi) },
    )

    override fun copiaDeiDati(servizi: Servizi) = object : CopiaDeiDati {
        override val ultima = servizi.lavoriSuiDati.ultima.map { it?.quando }
        override fun apri() = servizi.navigazione.apri(SCHERMATA_SALVA)
    }

    override fun avvia(servizi: Servizi) {
        servizi.lavoriSuiDati.ripulisci()
        if (Cancellazione.esito != null) servizi.navigazione.apri(SCHERMATA_VUOTO)
    }
}

/** Un'altra app, se il telefono ce l'ha. */
private fun Context.vai(dove: Intent): Boolean = runCatching { startActivity(dove.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess

/** Uscendo dalla schermata, non quando gira il telefono: allora si rifà subito, con lo stesso esito. */
@Composable
private fun LasciaUscendo(servizi: Servizi, schermata: String) = DisposableEffect(Unit) {
    onDispose { if (servizi.navigazione.pila.value.none { it.schermata == schermata }) servizi.lavoriSuiDati.lascia(schermata) }
}

@Composable
private fun Salva(servizi: Servizi, poiCancella: Boolean, daUnAvviso: Boolean) {
    val lavori = remember { servizi.lavoriSuiDati.apply { entra(SCHERMATA_SALVA, daUnAvviso) } }
    val contesto = LocalContext.current
    val contenuto by lavori.contenuto.collectAsState()
    val stato by lavori.salvataggio.collectAsState()
    val chiaveTua by remember { servizi.chiaveTua }.collectAsState(false)
    val scelta = rememberLauncherForActivityResult(CreateDocument("application/zip")) { dove -> dove?.let(lavori::salva) }
    LaunchedEffect(Unit) { lavori.conta() }
    LasciaUscendo(servizi, SCHERMATA_SALVA)
    LaunchedEffect(stato) { if (poiCancella && stato is Salvataggio.Fatto) servizi.navigazione.indietro() }
    val fatto = stato as? Salvataggio.Fatto
    fun conIlFile(azione: String, dove: Uri): Intent {
        val intento = Intent(azione).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        if (azione != Intent.ACTION_SEND) return intento.setDataAndType(dove, "application/zip")
        // Il permesso di leggere il file passa solo da qui, non dall'allegato.
        intento.clipData = ClipData.newRawUri(null, dove)
        return intento.setType("application/zip").putExtra(Intent.EXTRA_STREAM, dove)
    }
    // Se nessuna app sa aprirlo la riga smette di sembrare toccabile.
    var siApre by remember(fatto) { mutableStateOf(true) }
    PaginaSalva(
        contenuto, stato,
        scegli = { scelta.launch(lavori.nomeProposto()) },
        ferma = lavori::fermaSalvataggio,
        apri = fatto?.takeIf { siApre }?.let { { siApre = contesto.vai(conIlFile(Intent.ACTION_VIEW, it.dove)) } },
        condividi = { fatto?.let { contesto.vai(Intent.createChooser(conIlFile(Intent.ACTION_SEND, it.dove), null)) } },
        copiaNome = { fatto?.let { contesto.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(it.nome, it.nome)) } },
        chiaveTua = chiaveTua,
    )
}

@Composable
private fun Rimetti(servizi: Servizi, daUnAvviso: Boolean) {
    val lavori = remember { servizi.lavoriSuiDati.apply { entra(SCHERMATA_RIMETTI, daUnAvviso) } }
    val ambito = rememberCoroutineScope()
    val stato by lavori.rimessa.collectAsState()
    var chiesto by rememberSaveable { mutableStateOf(false) }
    val scelta = rememberLauncherForActivityResult(OpenDocument()) { dove ->
        if (dove != null) lavori.leggi(dove) else if (lavori.rimessa.value is Rimessa.Ferma) servizi.navigazione.indietro()
    }
    // Ogni tipo: molte app danno a uno zip un nome loro, e un file che c'è e non si può toccare sembra perso.
    fun scegli() = scelta.launch(arrayOf("*/*"))
    LaunchedEffect(Unit) { if (!daUnAvviso && !chiesto && stato is Rimessa.Ferma) { chiesto = true; scegli() } }
    LasciaUscendo(servizi, SCHERMATA_RIMETTI)
    var nonAnnullata by remember(stato) { mutableStateOf(false) }
    PaginaRimetti(
        stato, ::scegli, lavori::aggiungi, lavori::fermaRimessa, nonAnnullata,
        annulla = {
            (stato as? Rimessa.Fatta)?.evento?.let { evento ->
                ambito.launch {
                    val esito = runCatching { servizi.filo.annulla(evento) }.getOrDefault(EsitoAnnulla.NON_RIUSCITA)
                    if (esito == EsitoAnnulla.NON_RIUSCITA) nonAnnullata = true else servizi.navigazione.indietro()
                }
            }
        },
    )
}

@Composable
private fun Cancella(servizi: Servizi) {
    val lavori = servizi.lavoriSuiDati
    val ambito = rememberCoroutineScope()
    val contenuto by lavori.contenuto.collectAsState()
    val ultima by lavori.ultima.collectAsState()
    // Anche tornando da un'altra app: è lì che la copia si toglie o si sposta.
    LifecycleResumeEffect(Unit) {
        lavori.conta()
        onPauseOrDispose {}
    }
    val chiaveTua by remember { servizi.chiaveTua }.collectAsState(false)
    val posto by remember { servizi.aree.accesso?.stato ?: MutableStateFlow(StatoDelPosto.NonServe) }.collectAsState()
    PaginaCancella(
        contenuto, ultima,
        salva = { servizi.navigazione.apri(SCHERMATA_SALVA, POI_CANCELLA) },
        cancella = { ambito.launch { lavori.cancellaTutto() } },
        chiaveTua = chiaveTua,
        colPosto = posto is StatoDelPosto.Dentro || posto is StatoDelPosto.Finito || posto is StatoDelPosto.InLista,
    )
}

private val Servizi.chiaveTua get() = aree.domande?.chiaveTua ?: flowOf(false)

@Composable
private fun Vuoto(servizi: Servizi) {
    val contesto = LocalContext.current
    val ambito = rememberCoroutineScope()
    val esito = remember { Cancellazione.esito }
    if (esito == null) {
        // Una pila ricordata da prima può riportare qui senza che sia appena successo niente.
        LaunchedEffect(Unit) { servizi.navigazione.allaBase() }
        return
    }
    // Quello della casa resta apposta: senza, il telefono avrebbe il tasto casa di un altro.
    val permessi = remember { Permesso.entries.any { it != Permesso.CASA && servizi.permessi.stato(it) in listOf(StatoPermesso.DATO, StatoPermesso.IN_PARTE) } }
    DisposableEffect(Unit) { onDispose { if (servizi.navigazione.pila.value.none { it.schermata == SCHERMATA_VUOTO }) Cancellazione.esito = null } }
    PaginaVuoto(
        esito, permessi,
        orologio = { contesto.vai(Intent(AlarmClock.ACTION_SHOW_ALARMS)) },
        calendario = { contesto.vai(Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_CALENDAR)) },
        permessiDiAndroid = { contesto.vai(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:${contesto.packageName}".toUri())) },
        riprova = { ambito.launch { servizi.lavoriSuiDati.cancellaTutto() } },
        avanti = { servizi.navigazione.allaBase() },
    )
}
