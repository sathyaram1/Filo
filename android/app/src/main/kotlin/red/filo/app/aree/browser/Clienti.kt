package red.filo.app.aree.browser

import android.content.Context
import android.graphics.Bitmap
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.net.http.SslError
import android.os.Message
import android.view.View
import android.webkit.GeolocationPermissions
import android.webkit.HttpAuthHandler
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.SafeBrowsingResponse
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebViewRenderProcess
import android.webkit.WebViewRenderProcessClient
import androidx.annotation.RequiresApi
import java.io.ByteArrayInputStream
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.StatoPermesso

// Ciò che una `WebView` chiede a chi la tiene. Le decisioni stanno in Pagina: qui si traduce.

internal class Cliente(private val pagina: Pagina) : WebViewClient() {
    /** L'indirizzo della pagina intera che sta arrivando: un errore di un suo pezzo non è un errore suo. */
    @Volatile
    private var inArrivo: String? = null

    override fun shouldOverrideUrlLoading(vista: WebView, richiesta: WebResourceRequest): Boolean {
        val indirizzo = richiesta.url.toString()
        if (!eWeb(indirizzo)) {
            // Un riquadro scritto dal sito è un pezzo della sua pagina.
            if (indirizzo.startsWith("about:") || !richiesta.isForMainFrame && fattoDalSito(indirizzo)) return false
            pagina.altraApp(indirizzo, richiesta.hasGesture())
            return true
        }
        // Un link toccato non porta via un modulo a metà: si apre accanto, e «Indietro» lo ritrova pieno.
        if (richiesta.isForMainFrame && richiesta.hasGesture() && !richiesta.isRedirect && pagina.aMeta && stessoLink(pagina.vista.value?.tocco?.link, indirizzo)) {
            pagina.pagine.apri(indirizzo, pagina.incognito)
            return true
        }
        return false
    }

    override fun shouldInterceptRequest(vista: WebView, richiesta: WebResourceRequest): WebResourceResponse? {
        val ospite = richiesta.url.host?.lowercase()?.removePrefix("www.").orEmpty()
        if (richiesta.isForMainFrame) {
            inArrivo = richiesta.url.toString()
            pagina.sito = ospite
            return null
        }
        if (pagina.passaLaPubblicita || !pagina.pagine.blocco.ferma(ospite, pagina.sito)) return null
        return WebResourceResponse("text/plain", "utf-8", ByteArrayInputStream(ByteArray(0)))
    }

    override fun doUpdateVisitedHistory(vista: WebView, indirizzo: String, ricaricata: Boolean) = pagina.arrivata(indirizzo, ricaricata)

    override fun onPageStarted(vista: WebView, indirizzo: String, icona: Bitmap?) { if (pagina.come.value.errore == null) pagina.carica(5) }

    override fun onPageCommitVisible(vista: WebView, indirizzo: String) = pagina.siVede()

    override fun onPageFinished(vista: WebView, indirizzo: String) = pagina.finita(indirizzo)

    override fun onReceivedError(vista: WebView, richiesta: WebResourceRequest, errore: WebResourceError) {
        if (!richiesta.isForMainFrame) return
        pagina.sbaglia(
            when {
                !pagina.pagine.contesto.ceRete() -> Errore.SenzaRete()
                errore.errorCode == ERROR_HOST_LOOKUP -> Errore.NonEsiste(richiesta.url.toString())
                else -> Errore.NonRisponde
            },
        )
    }

    override fun onReceivedSslError(vista: WebView, risposta: SslErrorHandler, errore: SslError) {
        val ospite = ospiteDi(errore.url)
        if (ospite in pagina.certificatiAccettati) return risposta.proceed()
        risposta.cancel()
        val pagine = inArrivo ?: pagina.indirizzo
        if (ospite == ospiteDi(pagine)) pagina.sbaglia(Errore.NonSicuro(errore.url, truffa = false))
    }

    @RequiresApi(27)
    override fun onSafeBrowsingHit(vista: WebView, richiesta: WebResourceRequest, minaccia: Int, risposta: SafeBrowsingResponse) {
        val indirizzo = richiesta.url.toString()
        if (ospiteDi(indirizzo) in pagina.truffeAccettate) return risposta.proceed(false)
        risposta.backToSafety(false)
        if (richiesta.isForMainFrame) pagina.sbaglia(Errore.NonSicuro(indirizzo, truffa = true))
    }

    override fun onRenderProcessGone(vista: WebView, come: RenderProcessGoneDetail): Boolean {
        // Senza questo sì Android chiuderebbe Filo intero.
        if (vista === pagina.vista.value) pagina.siFerma(uccisa = !come.didCrash()) else vista.destroy()
        return true
    }

    /** Ricaricare rimanderebbe un modulo già inviato: un ordine, un pagamento. */
    override fun onFormResubmission(vista: WebView, no: Message, si: Message) {
        pagina.ambito.launch {
            val scelta = pagina.domanda("rimanda", "Per ricaricare va rimandato il modulo che hai già inviato", listOf("Rimandalo", "No"))
            (if (scelta == 0) si else no).sendToTarget()
        }
    }

    override fun onReceivedHttpAuthRequest(vista: WebView, risposta: HttpAuthHandler, ospite: String, regno: String) {
        risposta.cancel()
        pagina.mostra(Avviso(Pagina.ALTRO_BROWSER, Avviso.Ordine.AVVISO, "Questo sito chiede un accesso che qui non funziona · Apri in un altro browser") { pagina.inUnAltro() })
    }
}

internal class Attorno(private val pagina: Pagina) : WebChromeClient() {
    private var scritte = 0
    private var zitto = false
    private var dove = ""
    private var chiesti: Job? = null

    override fun onProgressChanged(vista: WebView, quanto: Int) { if (pagina.come.value.errore == null) pagina.carica(quanto) }

    override fun onReceivedTitle(vista: WebView, titolo: String?) { if (!titolo.isNullOrBlank() && pagina.come.value.errore == null && !eWeb(titolo)) pagina.siChiama(titolo) }

    override fun onCreateWindow(vista: WebView, dialogo: Boolean, gesto: Boolean, risposta: Message): Boolean {
        val nuova = pagina.finestra(gesto) ?: return false
        (risposta.obj as WebView.WebViewTransport).webView = nuova
        risposta.sendToTarget()
        return true
    }

    override fun onCloseWindow(vista: WebView) = pagina.pagine.esci(pagina)

    override fun onShowCustomView(vista: View, esci: CustomViewCallback) = pagina.allarga(SchermoIntero(vista, esci))
    override fun onHideCustomView() = pagina.allarga(null)

    override fun onShowFileChooser(vista: WebView, risposta: ValueCallback<Array<Uri>>, cosa: FileChooserParams): Boolean {
        pagina.pagine.allegati.chiedi(cosa, risposta)
        return true
    }

    // --- Le scritte del sito: «alert» e simili, che finché non si risponde tengono ferma la pagina ---

    override fun onJsAlert(vista: WebView, indirizzo: String, testo: String, risposta: JsResult): Boolean = scritta(testo, risposta, listOf("Va bene"))
    override fun onJsConfirm(vista: WebView, indirizzo: String, testo: String, risposta: JsResult): Boolean = scritta(testo, risposta, listOf("Sì", "No"))

    /** Una scritta con una risposta da scrivere la mostra Android: è rara, e la barra qui è di Filo. */
    override fun onJsPrompt(vista: WebView, indirizzo: String, testo: String, partenza: String?, risposta: JsPromptResult): Boolean {
        if (pagina.davanti && !zitto) return false
        risposta.cancel()
        return true
    }

    override fun onJsBeforeUnload(vista: WebView, indirizzo: String, testo: String, risposta: JsResult): Boolean {
        // Senza niente a metà non c'è niente da perdere: molti siti lo chiedono sempre.
        if (!pagina.aMeta || !pagina.davanti) { risposta.confirm(); return true }
        pagina.ambito.launch {
            if (pagina.domanda(Pagina.SCRITTE, "Se vai via si perde ciò che hai scritto", listOf("Resta", "Vai via")) == 1) risposta.confirm() else { risposta.cancel(); pagina.carica(100) }
        }
        return true
    }

    private fun scritta(testo: String, risposta: JsResult, scelte: List<String>): Boolean {
        if (dove != pagina.indirizzo) { dove = pagina.indirizzo; scritte = 0; zitto = false }
        if (zitto || !pagina.davanti) { risposta.cancel(); return true }
        scritte++
        val tutte = if (scritte > 1) scelte + BASTA else scelte
        pagina.ambito.launch {
            val scelta = pagina.domanda(Pagina.SCRITTE, testo.trim().take(2_000).ifEmpty { "Il sito vuole una risposta" }, tutte)
            if (scelta == scelte.size) zitto = true
            if (scelta == 0) risposta.confirm() else risposta.cancel()
        }.invokeOnCompletion { if (it != null) risposta.cancel() }
        return true
    }

    // --- Fotocamera, microfono, posizione: uno alla volta, e il sì di Android arriva dopo quello al sito ---

    override fun onPermissionRequest(richiesta: PermissionRequest) {
        val voluti = richiesta.resources.mapNotNull { r ->
            when (r) {
                PermissionRequest.RESOURCE_VIDEO_CAPTURE -> DelSito.FOTOCAMERA to r
                PermissionRequest.RESOURCE_AUDIO_CAPTURE -> DelSito.MICROFONO to r
                else -> null
            }
        }
        val origine = diChi(richiesta.origin.toString())
        if (voluti.isEmpty() || !pagina.davanti || pagina.staCambiando || origine.isEmpty()) return richiesta.deny()
        inFila {
            val dati = voluti.filter { (cosa, _) -> consente(origine, cosa) }.map { it.second }
            if (dati.isEmpty()) richiesta.deny() else richiesta.grant(dati.toTypedArray())
        }
    }

    override fun onPermissionRequestCanceled(richiesta: PermissionRequest) { chiesti?.cancel() }

    override fun onGeolocationPermissionsShowPrompt(origine: String, risposta: GeolocationPermissions.Callback) {
        val sua = diChi(origine)
        if (!pagina.davanti || pagina.staCambiando || sua.isEmpty()) return risposta.invoke(origine, false, false)
        inFila { risposta.invoke(origine, consente(sua, DelSito.POSIZIONE), false) }
    }

    /**
     * Il sì vale per il sito della pagina, che è quello nominato nella domanda e in «Permessi di questo sito»: a un riquadro di
     * un altro sito l'ha passato lei. Una finestra senza indirizzo ha solo l'origine di chi chiede.
     */
    private fun diChi(origine: String) = origineDi(pagina.indirizzo).ifEmpty { origineDi(origine) }

    override fun onGeolocationPermissionsHidePrompt() { chiesti?.cancel() }

    private fun inFila(fai: suspend () -> Unit) {
        val prima = chiesti
        chiesti = pagina.ambito.launch { prima?.join(); fai() }
    }

    private suspend fun consente(origine: String, cosa: DelSito): Boolean {
        val siti = pagina.pagine.siti
        val gia = if (pagina.incognito) null else siti.puo(origine, cosa)
        val si = gia ?: when (pagina.domanda("permesso", "Vuole ${cosa.vuole}", listOf("Solo questa volta", "Sempre", "No"), Menu(cosa.nome, cosa.serve))) {
            0 -> true
            1 -> { if (!pagina.incognito) siti.scrivi(origine, cosa, true); true }
            2 -> { if (!pagina.incognito) siti.scrivi(origine, cosa, false); false }
            else -> false
        }
        return si && cosa.permessi.all { pagina.pagine.servizi.permessi.chiedi(it) == StatoPermesso.DATO }
    }

    private companion object {
        const val BASTA = "Non farglielo più fare"
    }
}

/** La pagina non risponde da qualche secondo. Aspettare va bene: chiuderla ferma solo lei e non la casa. */
@RequiresApi(29)
internal class Bloccata(private val pagina: Pagina) : WebViewRenderProcessClient() {
    override fun onRenderProcessUnresponsive(vista: WebView, processo: WebViewRenderProcess?) {
        if (!pagina.davanti || pagina.avvisi.value.any { it.chi == Pagina.BLOCCATA }) return
        pagina.ambito.launch {
            if (pagina.domanda(Pagina.BLOCCATA, "La pagina è bloccata", listOf("Aspetta", "Chiudi")) != 1) return@launch
            pagina.chiusaDaBloccata = true
            // Se il programma della pagina non si lascia fermare la si toglie lo stesso.
            if (processo?.terminate() != true) pagina.pagine.esci(pagina)
        }
    }

    override fun onRenderProcessResponsive(vista: WebView, processo: WebViewRenderProcess?) = pagina.togli(Pagina.BLOCCATA)
}

/** Una finestra fermata: non si vede e non carica niente. Serve a sapere dove voleva andare, per chi la vuole lo stesso. */
internal object SoloIndirizzo {
    fun vista(contesto: Context, dove: (String) -> Unit): WebView = WebView(contesto).apply {
        fun fatto(indirizzo: String?) {
            if (eWeb(indirizzo)) dove(indirizzo!!)
            post { stopLoading(); destroy() }
        }
        settings.run { javaScriptEnabled = false; allowFileAccess = false; allowContentAccess = false; blockNetworkLoads = true }
        webViewClient = object : WebViewClient() {
            private var gia = false
            override fun shouldOverrideUrlLoading(vista: WebView, richiesta: WebResourceRequest): Boolean { uno(richiesta.url.toString()); return true }
            override fun onPageStarted(vista: WebView, indirizzo: String, icona: Bitmap?) = uno(indirizzo)
            override fun onRenderProcessGone(vista: WebView, come: RenderProcessGoneDetail) = true
            private fun uno(indirizzo: String) { if (!gia && indirizzo != "about:blank") { gia = true; fatto(indirizzo) } }
        }
    }
}

internal fun Context.ceRete(): Boolean {
    val reti = getSystemService(ConnectivityManager::class.java) ?: return true
    return reti.getNetworkCapabilities(reti.activeNetwork)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
}
