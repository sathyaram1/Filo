package red.filo.app.aree.browser

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.MutableContextWrapper
import android.media.AudioManager
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.webkit.WebViewCompat
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.job
import kotlinx.coroutines.launch
import kotlinx.coroutines.plus
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import red.filo.app.comune.Bozza
import red.filo.app.comune.archivio.RigaPagina
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.VoceDiMenu

/** Ciò che di una pagina si vede attorno. [quanto]: il caricamento da 0 a 1, nullo se è finito. */
data class Come(
    val indirizzo: String,
    val titolo: String = "",
    val quanto: Float? = 0f,
    val errore: Errore? = null,
    val sicura: Boolean = true,
    val avanti: Boolean = false,
    val password: Boolean = false,
    val trovati: Trovati? = null,
    /** Il sito ha già mostrato qualcosa: prima si vedono il titolo e il nome del sito, e non un foglio bianco. */
    val disegnata: Boolean = false,
    /** Il sito che ha aperto questa finestra, finché lei non ha un indirizzo suo. */
    val di: String = "",
)

/** Di chi è ciò che si vede: il sito, o chi ha aperto la finestra che non ne ha uno. Vuoto solo se non c'è ancora niente. */
internal val Come.diChiE: String
    get() = sitoDi(indirizzo).ifEmpty { if (di.isNotEmpty()) FINESTRA_DI + di else if (indirizzo.isNotEmpty()) SENZA_INDIRIZZO else "" }

internal const val FINESTRA_DI = "Finestra aperta da "
internal const val SENZA_INDIRIZZO = "Non so di chi è questa pagina"

/** «Cerca nella pagina»: [quale] conta da zero. */
data class Trovati(val parole: String, val quale: Int = 0, val quanti: Int = 0)

/** Un video che ha preso tutto lo schermo. */
class SchermoIntero(val vista: View, val esci: WebChromeClient.CustomViewCallback)

/**
 * Una pagina aperta, davanti o no. Tutto qui sta sul filo principale di Android, che è dove vuole stare una `WebView`.
 * [ricordo] nullo: è in incognito, e non ha niente con cui scrivere nell'archivio.
 */
class Pagina internal constructor(internal val pagine: Pagine, val id: Long, indirizzo: String, internal val ricordo: Ricordo?) {
    val incognito = ricordo == null

    /** L'argomento della schermata. */
    val chiave = if (incognito) "i $id" else "$id"
    internal val ambito: CoroutineScope = pagine.ambito + SupervisorJob(pagine.ambito.coroutineContext.job)

    private val _come = MutableStateFlow(Come(indirizzo, sicura = !indirizzo.startsWith("http:")))
    val come: StateFlow<Come> = _come
    private val _vista = MutableStateFlow<Vista?>(null)
    val vista: StateFlow<Vista?> = _vista
    private val _avvisi = MutableStateFlow<List<Avviso>>(emptyList())
    val avvisi: StateFlow<List<Avviso>> = _avvisi
    private val _schermoIntero = MutableStateFlow<SchermoIntero?>(null)
    val schermoIntero: StateFlow<SchermoIntero?> = _schermoIntero

    /** Ciò che si scrive nella barra: in incognito è solo suo, e se ne va con lei. */
    internal val bozza: Bozza = if (incognito) Bozza() else pagine.servizi.bozza

    /** Chi disegna la pagina, quando è davanti. */
    var schermo: Schermo? = null

    /** Ciò che si è chiesto su di lei, e la risposta: si legge sopra la barra. */
    internal val risposta = MutableStateFlow<Qui?>(null)
    internal var seguo: Job? = null

    /** Solo in incognito: fuori di lì la conversazione è il filo. */
    internal var conversazione = emptyList<Messaggio>()

    internal fun chiudiLaRisposta() {
        seguo?.cancel()
        risposta.value = null
    }
    var davanti = false
        private set
    var stato = Stato()
        private set
    private var scrittoNelRiquadro = false

    /** Le sue parole, lette a caricamento finito: ciò che si cerca. */
    private var testo = ""
    private var letteLe = 0
    private var riga: RigaPagina? = null
    private var arrivata: String? = null
    private var campiScritti: String? = null
    private var precedenti = emptyList<String>()
    private var scordaIlSeguito = false

    /**
     * Da rimettere appena la pagina c'è: finché aspetta, il punto e i campi salvati non si riscrivono. Vale solo per il sito
     * [di] da cui viene: ciò che si è scritto in uno non lo legge un altro.
     */
    private class Rimessa(val di: String, val punto: Punto?, val campi: String?) {
        fun vaBeneA(indirizzo: String) = eWeb(indirizzo) && origineDi(indirizzo) == origineDi(di)
    }

    private var rimessa: Rimessa? = null

    /** Dove sono stati letti [stato] e [campiScritti]: non è l'indirizzo chiesto, finché quello non arriva. */
    private val dovEra get() = arrivata ?: riga?.indirizzo ?: indirizzo
    private fun daRimettere() = Rimessa(dovEra, stato.punto, campiScritti)
    private var rimettendo: Job? = null
    private var sguardo: Job? = null
    private var ultimaRottura = Long.MIN_VALUE / 2
    internal var chiusaDaBloccata = false

    /** Il sì a mandare il testo di una pagina delicata: vale finché resta aperta, e solo per lei. */
    var siPuoMandare = false

    /** I siti aperti lo stesso, per questa visita. Il sì a un certificato scaduto non è un sì a una truffa. */
    internal val certificatiAccettati = mutableSetOf<String>()
    internal val truffeAccettate = mutableSetOf<String>()

    /** Lo legge il blocco, da un altro filo: di chi è la pagina che sta chiedendo. */
    @Volatile
    internal var sito = ospiteDi(indirizzo)

    @Volatile
    internal var passaLaPubblicita = false

    val aMeta get() = stato.aMeta || scrittoNelRiquadro
    val indirizzo get() = come.value.indirizzo
    val nome get() = come.value.titolo.ifBlank { sitoDi(indirizzo) }

    /** L'indirizzo chiesto non è ancora arrivato: chi parla è il sito di prima, sotto il nome di quello nuovo. */
    internal val staCambiando get() = arrivata != null && arrivata != indirizzo
    val eDelicata get() = delicata(if (eWeb(indirizzo)) indirizzo else "https://${come.value.di}")

    /** Di una pagina delicata, o con una password, si tengono solo il titolo e l'indirizzo. */
    private val soloIlNome get() = eDelicata != null || stato.password

    /** Una che suona non si richiude. Dentro i riquadri di altri siti Filo non vede: lì basta che il telefono stia suonando. */
    val suona get() = stato.suona || stato.riquadri && pagine.contesto.getSystemService(AudioManager::class.java).isMusicActive

    /** Filo ci sta lavorando da sé: chi avvisare se l'utente ci mette le mani. */
    private var guida: (() -> Unit)? = null

    /** → ciò che la lascia andare. Finché è presa resta viva anche dietro. */
    internal fun prendi(alTocco: () -> Unit): () -> Unit {
        guida = alTocco
        prepara().onResume()
        return {
            if (guida === alTocco) {
                guida = null
                togli(GUIDA)
                if (!davanti && !suona) _vista.value?.onPause()
            }
        }
    }

    internal fun toccata() { guida?.invoke() }

    private val dita = object : Dita {
        override fun toccata() = this@Pagina.toccata()
        override fun tira(quanto: Float) { schermo?.tira(quanto) }
        override fun ricarica() = this@Pagina.ricarica()
        override fun qualcosaECambiato() {
            if (stato.scriveInUnRiquadro) scrittoNelRiquadro = true
            guardaFraPoco()
        }
        override fun premutoALungo(cosa: SottoIlDito, x: Float, y: Float) { schermo?.premutoALungo(cosa, x, y) }
        override fun trascina(x: Float, y: Float) { schermo?.trascina(x, y) }
        override fun lascia(riuscito: Boolean) { schermo?.lascia(riuscito) }
        override fun chiediDelTesto(testo: String) { schermo?.chiediDelTesto(testo) }
    }

    // --- Dove si va ---

    /** Finché non ha un indirizzo suo la riempie chi l'ha aperta, e ne ha la protezione. */
    internal fun apertaDa(madre: Pagina) {
        val com = madre.come.value
        _come.update { it.copy(di = sitoDi(com.indirizzo).ifEmpty { com.di }, sicura = com.sicura) }
    }

    /** La vista c'è appena serve: quella di una finestra aperta da un sito la riempie lui. */
    internal fun prepara(): Vista = _vista.value ?: nuova().also { _vista.value = it }

    fun vai(indirizzo: String) = vai(indirizzo, null)

    private fun vai(indirizzo: String, nuova: Rimessa?) {
        riparti(indirizzo, nuova)
        prepara().loadUrl(indirizzo)
    }

    /** Riaperta da dopo che si era richiusa: lo stesso punto, e ciò che si era scritto. */
    internal fun riprendi(riga: RigaPagina, campi: String?) {
        this.riga = riga
        testo = riga.testo
        campiScritti = campi
        precedenti = Ricordo.indirizzi(riga.storia)
        vai(riga.indirizzo, Rimessa(riga.indirizzo, Punto.daTesto(riga.punto), campi))
        _come.update { it.copy(titolo = riga.titolo) }
    }

    fun ricarica() {
        val com = come.value
        // Il testo scritto torna: è la stessa strada di una pagina che si era richiusa.
        val nuova = if (aMeta || campiScritti != null) daRimettere() else rimessa
        val vista = _vista.value
        if (vista == null || com.errore != null || vista.url == null) vai(com.indirizzo, nuova) else { riparti(com.indirizzo, nuova); vista.reload() }
    }

    /** → falso se prima di questa non c'è niente. */
    fun indietro(): Boolean {
        val vista = _vista.value
        // Un sito non sicuro non è mai arrivato: sotto l'errore c'è ancora la pagina da cui si veniva.
        val sotto = vista?.url
        if (come.value.errore is Errore.NonSicuro && sotto != null && sotto == arrivata) {
            riparti(sotto)
            carica(100)
            return true
        }
        if (vista?.canGoBack() == true) {
            riparti(null)
            vista.goBack()
            return true
        }
        val prima = precedenti.lastOrNull() ?: return false
        precedenti = precedenti.dropLast(1)
        scordaIlSeguito = true
        vai(prima)
        return true
    }

    fun avanti() {
        riparti(null)
        _vista.value?.goForward()
    }

    /** [nuova]: ciò che va rimesso dove si arriva. Di solito niente: si va altrove, e ciò che aspettava si butta. */
    private fun riparti(indirizzo: String?, nuova: Rimessa? = null) {
        // Vuota aspetta ancora: finché non si arriva la pagina è quella d'errore, e guardarla cancellerebbe i campi salvati.
        rimessa = nuova ?: rimessa?.let { Rimessa("", null, null) }
        indirizzo?.let { sito = ospiteDi(it) }
        aggiornaIlBlocco()
        _vista.value?.scordaIlTocco()
        _come.update { c ->
            val dove = indirizzo ?: c.indirizzo
            // Il titolo di un altro sito, letto mentre questo carica, ingannerebbe.
            c.copy(indirizzo = dove, titolo = if (dove == c.indirizzo) c.titolo else "", quanto = 0f, errore = null, sicura = if (eWeb(dove)) eProtetto(dove) else c.sicura, trovati = null, di = if (eWeb(dove)) "" else c.di)
        }
        pagine.blocca()
    }

    private fun eProtetto(indirizzo: String) = !indirizzo.startsWith("http:") && ospiteDi(indirizzo).let { it !in certificatiAccettati && it !in truffeAccettate }

    internal fun aggiornaIlBlocco() {
        passaLaPubblicita = pagine.lasciaPassare(sito, incognito)
    }

    // --- Cosa dice la pagina ---

    internal fun carica(quanto: Int) = _come.update { it.copy(quanto = if (quanto >= 100) null else quanto / 100f) }

    internal fun siChiama(titolo: String) = _come.update { it.copy(titolo = titolo.trim().take(300)) }

    /** Il sito è arrivato a un indirizzo, anche da sé: quella che c'era prima resta fra le pagine viste. */
    internal fun arrivata(nuovo: String, ricaricata: Boolean) {
        // Una finestra appena aperta e ancora vuota. Dopo, su una pagina vuota può aver scritto chiunque: il sito di prima no.
        if (!eWeb(nuovo) && arrivata == null) return
        // Dove si era davvero: l'indirizzo che si legge è già quello chiesto.
        val prima = dovEra
        arrivata = nuovo
        if (rimessa?.vaBeneA(nuovo) == false) rimessa = null
        if (origineDi(nuovo) != origineDi(prima)) rimettendo?.cancel()
        val altra = nuovo.substringBefore('#') != prima.substringBefore('#')
        if (altra || !ricaricata) sito = ospiteDi(nuovo)
        aggiornaIlBlocco()
        if (altra) {
            val vecchia = riga
            if (vecchia != null && vecchia.indirizzo.substringBefore('#') != nuovo.substringBefore('#')) {
                // Toccato un tasto e non un link: il modulo è partito, e non è più a metà.
                val toccata = _vista.value?.tocco
                val inviato = toccata != null && toccata.link == null && SystemClock.elapsedRealtime() - toccata.quando < INVIO
                ricordo?.lascia(vecchia, pagine.nuovoId(), conICampi = !inviato)
                riga = null
                testo = ""
            } else if (campiScritti != null) ricordo?.campi(id, null)
            campiScritti = null
            stato = Stato()
            scrittoNelRiquadro = false
            siPuoMandare = false
            chiudiLaRisposta()
            letteLe = 0
            fermate = 0
            ultimaFermata = null
            togli(FINESTRE, ALTRA_APP, RIMESSO, SCRITTE)
        }
        if (scordaIlSeguito) { scordaIlSeguito = false; _vista.value?.clearHistory() }
        _come.update {
            // Una pagina vuota non manda un titolo suo: resterebbe quello del sito di prima.
            it.copy(indirizzo = nuovo, titolo = if (eWeb(nuovo)) it.titolo else "", sicura = eProtetto(nuovo), avanti = _vista.value?.canGoForward() == true, password = if (altra) false else it.password, di = "")
        }
        if (GOOGLE_NON_FA_ENTRARE.containsMatchIn(nuovo)) mostra(Avviso(ALTRO_BROWSER, Avviso.Ordine.AVVISO, "Google non fa entrare da qui · Apri in un altro browser") { inUnAltro() })
    }

    internal fun siVede() {
        _come.update { it.copy(disegnata = true) }
        _vista.value?.evaluateJavascript(Sonda.ASCOLTA, null)
        guardaFraPoco()
    }

    internal fun finita(quale: String) {
        carica(100)
        if (come.value.errore != null) return
        if (quale.toHttpUrlOrNull() == indirizzo.toHttpUrlOrNull()) restaDovEra()
        _vista.value?.evaluateJavascript(Sonda.ASCOLTA, null)
        val r = rimessa
        rimessa = null
        if (r == null || !r.vaBeneA(quale)) return guardaFraPoco()
        rimettendo = ambito.launch { rimetti(r) }.also { it.invokeOnCompletion { rimettendo = null } }
    }

    /** L'indirizzo chiesto era un file, o non ha dato niente: si vede ancora la pagina di prima, e la barra dice il suo. */
    internal fun restaDovEra() {
        val vero = arrivata ?: return
        if (vero == indirizzo) return
        sito = ospiteDi(vero)
        aggiornaIlBlocco()
        _come.update { it.copy(indirizzo = vero, titolo = _vista.value?.title?.takeUnless(::eWeb).orEmpty(), sicura = eProtetto(vero)) }
    }

    internal fun sbaglia(errore: Errore) {
        _come.update {
            if (errore is Errore.NonSicuro) it.copy(indirizzo = errore.indirizzo, titolo = "", errore = errore, quanto = null, sicura = false)
            else it.copy(errore = errore, quanto = null)
        }
        if (errore is Errore.SenzaRete) {
            pagine.quandoTornaLaRete(this)
            ambito.launch {
                val vecchia = ricordo?.conIndirizzo(indirizzo)?.takeIf { it.testo.isNotBlank() } ?: return@launch
                _come.update { if (it.errore is Errore.SenzaRete) it.copy(errore = Errore.SenzaRete(vecchia.testo, vecchia.quando)) else it }
            }
        }
    }

    private suspend fun rimetti(r: Rimessa) {
        if (r.campi != null) {
            val (quanti, file) = Ricordo.quantiCampi(r.campi)
            val fatti = chiedi(Sonda.rimetti(r.campi, r.di))?.toIntOrNull() ?: 0
            when {
                quanti > 0 && fatti < quanti -> {
                    val scritto = Ricordo.testiDeiCampi(r.campi)
                    mostra(Avviso(RIMESSO, Avviso.Ordine.AVVISO, "La pagina è cambiata: non ho potuto rimettere ciò che avevi scritto · Copialo", menu = Menu("Ciò che avevi scritto", scritto)) { pagine.copia(scritto); togli(RIMESSO) })
                }
                quanti > 0 -> mostra(Avviso(RIMESSO, Avviso.Ordine.AVVISO, "Ho rimesso il testo" + if (file > 0) ". La foto va allegata di nuovo" else ""))
                file > 0 -> mostra(Avviso(RIMESSO, Avviso.Ordine.AVVISO, "La foto va allegata di nuovo"))
            }
        }
        val punto = r.punto ?: return
        if (punto.y == 0) return
        repeat(TENTATIVI) {
            // Le pagine si riempiono un pezzo alla volta. Se intanto si è già toccata, si sta leggendo altro.
            if (_vista.value?.tocco != null || chiedi(Sonda.vaiA(punto, r.di)) == "si") return
            delay(300)
        }
        if (punto.frase.isNotEmpty()) mostra(Avviso(RIMESSO, Avviso.Ordine.AVVISO, "La pagina è cambiata: riparti dall'alto"))
    }

    /** Lo script di Filo e la sua risposta. Nullo se la pagina è bloccata, o non c'è più. */
    internal suspend fun chiedi(script: String): String? = crudo(script)?.let(::testoDa)

    private suspend fun crudo(script: String): String? {
        val vista = _vista.value ?: return null
        val risposta = CompletableDeferred<String?>()
        vista.evaluateJavascript(script) { risposta.complete(it) }
        return withTimeoutOrNull(RISPOSTA) { risposta.await() }
    }

    private fun guardaFraPoco() {
        sguardo?.cancel()
        sguardo = ambito.launch {
            delay(PAUSA)
            guarda()
            ricorda()
        }
    }

    /** → falso se la pagina non risponde. */
    private suspend fun guarda(): Boolean {
        rimettendo?.join()
        if (rimessa != null || come.value.errore != null) return true
        val dove = arrivata
        val nuovo = Stato.da(crudo(Sonda.STATO)) ?: return false
        // Mentre rispondeva si è andati altrove: ciò che ha letto non è della pagina di adesso.
        if (arrivata != dove) return true
        stato = nuovo
        _come.update { it.copy(password = nuovo.password) }
        if (nuovo.lettere > 0 && (letteLe == 0 || kotlin.math.abs(nuovo.lettere - letteLe) > letteLe / 10)) {
            letteLe = nuovo.lettere
            val letto = if (soloIlNome) "" else chiedi(Sonda.TESTO).orEmpty().take(TESTO_MASSIMO)
            if (arrivata != dove) return true
            testo = letto
        }
        salvaICampi(nuovo)
        return true
    }

    private fun salvaICampi(stato: Stato) {
        val scritti = if (stato.aMeta) campiInTesto(stato.campi, stato.file) else null
        if (scritti == campiScritti) return
        // Ciò che non si è potuto rimettere resta salvato finché non si scrive altro.
        if (scritti == null && avvisi.value.any { it.chi == RIMESSO }) return
        campiScritti = scritti
        // Di una pagina delicata resta solo in memoria, finché è aperta.
        ricordo?.campi(id, scritti.takeIf { eDelicata == null })
    }

    /** Una pagina di cui si è letto qualcosa entra fra le viste, e ci resta aggiornata. */
    internal fun ricorda() {
        val ricordo = ricordo ?: return
        // Finché quella chiesta non arriva, ciò che si è letto è della pagina di prima.
        if (rimessa != null || rimettendo != null || come.value.errore != null || !eWeb(indirizzo) || indirizzo != arrivata) return
        val punto = if (soloIlNome) Punto(stato.punto.y) else stato.punto
        val nuova = ricordo.riga(id, indirizzo, come.value.titolo, if (soloIlNome) "" else testo, punto, storia(), eDelicata != null || stato.password)
        if (nuova.copy(quando = 0) == riga?.copy(quando = 0)) return
        riga = nuova
        ricordo.metti(nuova)
    }

    private fun storia(): List<String> {
        val lista = _vista.value?.copyBackForwardList() ?: return precedenti
        return (precedenti + (0 until lista.currentIndex).mapNotNull { lista.getItemAtIndex(it)?.url }.filter(::eWeb)).takeLast(20)
    }

    /** Guardato adesso: un modulo di accesso può essere comparso dopo l'ultima volta. */
    internal suspend fun haUnaPassword(): Boolean {
        Stato.da(crudo(Sonda.STATO))?.password?.let { c -> stato = stato.copy(password = c); _come.update { it.copy(password = c) } }
        return come.value.password
    }

    /** Il testo intero di adesso, per una domanda. */
    suspend fun testoDiAdesso(): String? = chiedi(Sonda.TESTO)

    // --- Le finestre e le altre app ---

    private var fermate = 0
    private var ultimaFermata: String? = null

    /** Il sito vuole aprire una finestra. Un tocco ne apre una sola, e senza tocco nessuna. */
    internal fun finestra(gesto: Boolean): WebView? {
        val tocco = _vista.value?.tocco
        if (gesto && tocco != null && tocco.finestre == 0) {
            tocco.finestre++
            return pagine.figlia(this).prepara()
        }
        fermate++
        riferisciFermate()
        // Di quelle fermate si guarda solo dove volevano andare: oltre tre sarebbe lavoro per niente.
        return if (fermate <= 3) SoloIndirizzo.vista(pagine.contesto) { ultimaFermata = it; riferisciFermate() } else null
    }

    private fun riferisciFermate() {
        val dove = ultimaFermata
        val quante = if (fermate == 1) "Fermata una finestra" else "Fermate $fermate finestre"
        val invito = if (dove == null) "" else if (fermate == 1) " · Aprila" else " · Apri l'ultima"
        mostra(Avviso(FINESTRE, Avviso.Ordine.AVVISO, quante + invito, menu = dove?.let { Menu(quante, "L'ultima portava a ${it.take(500)}") }, alTocco = dove?.let { { togli(FINESTRE); pagine.apri(it, incognito) } }))
    }

    /** Un indirizzo che non è una pagina: lo apre un'altra app, e solo se il dito ha appena toccato proprio quel link. */
    internal fun altraApp(indirizzo: String, gesto: Boolean) {
        if (fattoDalSito(indirizzo)) {
            // Dopo: chiudere la finestra mentre la sua vista sta ancora chiedendo la romperebbe.
            pagine.ambito.launch(Dispatchers.Main) { chiLoDice()?.soloAltrove("Questo documento si apre solo da un altro browser") }
            return
        }
        val intento = versoUnAltraApp(indirizzo, pagine.contesto.packageName) ?: return
        val tocco = _vista.value?.tocco
        if (gesto && tocco != null && !tocco.speso && stessoLink(tocco.link, indirizzo)) {
            tocco.speso = true
            return esci(intento)
        }
        mostra(Avviso(ALTRA_APP, Avviso.Ordine.AVVISO, "Il sito voleva aprire un'altra app · Apri", menu = Menu("Il sito voleva aprire un'altra app", indirizzo.take(500))) { togli(ALTRA_APP); esci(intento) })
    }

    private fun esci(intento: Intent) {
        // Una pagina del web resta qui: uscendo e rientrando, dall'incognito finirebbe fra quelle di sempre.
        paginaDi(intento)?.let { if (aMeta) pagine.apri(it, incognito) else prepara().loadUrl(it); return }
        if (pagine.contesto.esce(intento)) return
        val altrove = ripiegoDi(intento)
        // Lo sceglie il sito: come un link, sulla barra ci va quando arriva.
        if (altrove != null) prepara().loadUrl(altrove) else mostra(Avviso(ALTRA_APP, Avviso.Ordine.AVVISO, "Nel telefono manca l'app per questo link"))
    }

    /** «Apri» dalla pressione lunga: l'ha scelto l'utente, qualunque cosa sia. */
    internal fun apri(link: String) {
        if (eWeb(link)) { pagine.apri(link, incognito); return }
        if (fattoDalSito(link)) return altraApp(link, true)
        val intento = versoUnAltraApp(link, pagine.contesto.packageName) ?: return
        paginaDi(intento)?.let { pagine.apri(it, incognito) } ?: esci(intento)
    }

    /** «Apri lo stesso»: per questa visita, e la barra continua a dire che non è sicura. */
    internal fun accetta() {
        val errore = come.value.errore as? Errore.NonSicuro ?: return
        (if (errore.truffa) truffeAccettate else certificatiAccettati) += ospiteDi(errore.indirizzo)
        ricarica()
    }

    internal fun soloAltrove(cosa: String) = mostra(Avviso(ALTRO_BROWSER, Avviso.Ordine.AVVISO, "$cosa · Apri") { inUnAltro() })

    /** Una finestra aperta solo per un file resterebbe bianca: si chiude, e lo dice chi l'aveva aperta. */
    internal fun chiLoDice(): Pagina? {
        if (indirizzo.isNotEmpty()) return this
        pagine.esci(this)
        return pagine.inCima()
    }

    internal fun inUnAltro() {
        togli(ALTRO_BROWSER)
        if (!pagine.contesto.inUnAltroBrowser(indirizzo)) mostra(Avviso(ALTRO_BROWSER, Avviso.Ordine.AVVISO, "Nel telefono non c'è un altro browser"))
    }

    // --- Avvisi, domande, video ---

    /** Ciò che dice Filo mentre ci lavora sta sotto le domande del sito: finché non hanno risposta il sito è fermo. */
    internal fun mostra(avviso: Avviso) = _avvisi.update { tutti -> (tutti.filter { it.chi != avviso.chi } + avviso).sortedWith(compareBy({ it.ordine }, { it.chi == GUIDA })) }

    fun togli(vararg chi: String) = _avvisi.update { tutti -> tutti.filter { it.chi !in chi } }

    /** Una domanda del sito: si vede finché non si risponde. Se la pagina se ne va vale no. */
    internal suspend fun domanda(chi: String, testo: String, scelte: List<String>, menu: Menu? = null): Int? {
        val risposta = CompletableDeferred<Int?>()
        val avviso = Avviso(
            chi, Avviso.Ordine.DOMANDA, testo, di = come.value.diChiE, menu = menu, alVia = { risposta.complete(null) },
            risposte = scelte.mapIndexed { i, s -> VoceDiMenu(s) { risposta.complete(i) } },
        )
        mostra(avviso)
        return try { risposta.await() } finally { _avvisi.update { it - avviso } }
    }

    internal fun allarga(intero: SchermoIntero?) {
        val prima = _schermoIntero.value
        _schermoIntero.value = intero
        if (intero == null) prima?.esci?.onCustomViewHidden()
    }

    // --- Cerca nella pagina ---

    fun cerca(parole: String?) {
        val vista = _vista.value ?: return
        _come.update { it.copy(trovati = parole?.let(::Trovati)) }
        if (parole.isNullOrBlank()) return vista.clearMatches()
        vista.setFindListener { quale, quanti, finito -> if (finito) _come.update { c -> c.copy(trovati = c.trovati?.copy(quale = quale, quanti = quanti)) } }
        vista.findAllAsync(parole)
    }

    fun cercaAncora(avanti: Boolean) { _vista.value?.findNext(avanti) }

    /** Porta al passaggio della pagina, e lo lascia evidenziato. */
    fun evidenzia(passaggio: String) {
        _vista.value?.run { setFindListener(null); findAllAsync(passaggio) }
    }

    // --- Davanti, dietro, richiusa ---

    fun vieneDavanti(contesto: Context) {
        davanti = true
        // Android l'aveva fermata mentre non la si guardava.
        if (_vista.value == null && eWeb(indirizzo)) vai(indirizzo, rimessa)
        prepara().run { sta(contesto); onResume() }
        pagine.davanti(this)
    }

    fun vaDietro() {
        davanti = false
        schermo = null
        guardaFraPoco()
        _vista.value?.run {
            sta(pagine.contesto)
            // Il suono continua; tutto il resto, se nessuno guarda, è batteria.
            if (!suona) ambito.launch { delay(PAUSA + RISPOSTA); if (!davanti && !this@Pagina.suona && guida == null) onPause() }
        }
        pagine.dietro(this)
    }

    /** → vero se si è potuta chiudere: niente a metà, niente che suona, e una pagina che non risponde non si sa. */
    internal suspend fun siPuoRichiudere(): Boolean {
        if (davanti || guida != null) return false
        _vista.value?.onResume()
        val risponde = guarda()
        if (davanti || !risponde || aMeta || suona) { if (!davanti && !suona) _vista.value?.onPause(); return false }
        ricorda()
        return true
    }

    internal fun siFerma(uccisa: Boolean) {
        val vecchia = _vista.value
        _vista.value = null
        vecchia?.butta()
        _come.update { it.copy(disegnata = false) }
        if (chiusaDaBloccata) return pagine.esci(this)
        if (!davanti) {
            // Ciò che si è scritto qui non sta nell'archivio: chiudendola andrebbe perso.
            if (campiScritti == null || ricordo != null && eDelicata == null) return pagine.scorda(this)
            rimessa = daRimettere()
            return
        }
        val adesso = SystemClock.elapsedRealtime()
        val ancora = !uccisa && adesso - ultimaRottura < ANCORA
        ultimaRottura = adesso
        rimessa = daRimettere()
        if (ancora) return sbaglia(Errore.SiERotta)
        vai(indirizzo, rimessa)
        mostra(Avviso(ROTTA, Avviso.Ordine.AVVISO, "La pagina si era fermata: l'ho riaperta"))
    }

    internal fun distruggi() {
        allarga(null)
        _vista.value?.butta()
        _vista.value = null
        ambito.cancel()
    }

    private fun Vista.butta() {
        (parent as? ViewGroup)?.removeView(this)
        if (certificatiAccettati.isNotEmpty()) clearSslPreferences()
        stopLoading()
        destroy()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun nuova(): Vista = Vista(MutableContextWrapper(pagine.contesto), incognito).also { v ->
        if (incognito) WebViewCompat.setProfile(v, pagine.profilo())
        v.settings.run {
            javaScriptEnabled = true
            domStorageEnabled = true
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = true
            displayZoomControls = false
            // Un sito non legge i file del telefono né le parti delle app, nemmeno le nostre.
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            // Le finestre passano da [finestra], che decide lei.
            setSupportMultipleWindows(true)
            javaScriptCanOpenWindowsAutomatically = true
        }
        v.isVerticalScrollBarEnabled = true
        v.dita = dita
        v.webViewClient = Cliente(this)
        v.webChromeClient = Attorno(this)
        if (Build.VERSION.SDK_INT >= 29) v.setWebViewRenderProcessClient(Bloccata(this))
        v.setDownloadListener { url, agente, disposizione, tipo, quanto -> pagine.scarichi.arriva(this, url, agente, disposizione, tipo, quanto) }
    }

    companion object {
        internal const val FINESTRE = "finestre"
        internal const val ALTRA_APP = "altra_app"
        internal const val ALTRO_BROWSER = "altro_browser"
        internal const val RIMESSO = "rimesso"
        internal const val ROTTA = "rotta"
        internal const val BLOCCATA = "bloccata"
        internal const val SCRITTE = "scritte"
        internal const val GUIDA = "guida"

        private const val PAUSA = 1_000L
        private const val RISPOSTA = 3_000L
        private const val INVIO = 10_000L
        private const val ANCORA = 60_000L
        private const val TENTATIVI = 10
        private val GOOGLE_NON_FA_ENTRARE = Regex("^https://accounts\\.google\\.[a-z.]+/.*(disallowed_useragent|/signin/rejected|/v3/signin/rejected)")
    }
}

/**
 * Se il dito ha toccato proprio quel link. Di un numero, di una mail o di un punto sulla mappa la vista dà ciò che viene dopo
 * lo schema: la mail con o senza il suo oggetto, il punto senza le coordinate vuote davanti.
 */
internal fun stessoLink(toccato: String?, aperto: String): Boolean {
    if (toccato.isNullOrBlank()) return false
    if (toccato == aperto) return true
    if (eWeb(aperto)) return false
    fun letto(testo: String) = runCatching { java.net.URLDecoder.decode(testo.replace("+", "%2B"), "UTF-8") }.getOrDefault(testo)
    val dentro = aperto.substringAfter(':')
    return letto(toccato) in listOf(dentro, dentro.substringBefore('?'), dentro.removePrefix("0,0?q=")).map(::letto)
}
