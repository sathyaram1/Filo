package red.filo.app.aree.browser

import android.Manifest
import android.app.Activity
import android.app.Application
import android.app.DownloadManager
import android.content.Intent
import android.net.Uri
import android.net.http.SslCertificate
import android.net.http.SslError
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.KeyEvent
import android.view.MotionEvent
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.SafeBrowsingResponse
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.Duration
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import org.robolectric.annotation.RealObject
import org.robolectric.shadow.api.Shadow
import org.robolectric.shadows.ShadowWebView
import red.filo.app.aree.chiedi.Banco
import red.filo.app.aree.chiedi.conBanco
import red.filo.app.comune.archivio.RigaCampi
import red.filo.app.comune.archivio.RigaPagina
import red.filo.app.comune.contratti.CosaNelFilo

/** Ciò che dice ogni pagina inventata, ciò che si è scritto nel suo modulo, e quali hanno una password. */
private val Testi = mutableMapOf<String, String>()
private val Campi = mutableMapOf<String, String>()
private val ConPassword = mutableSetOf<String>()
/** Un indirizzo che il sito manda altrove. */
private val Rimandi = mutableMapOf<String, String>()
/** Ogni script che Filo ha lanciato, e su quale pagina. */
private val Lanciati = mutableListOf<Pair<String, String>>()

/** Va dove le si dice, da Filo o da un sito, e risponde agli script di Filo. Un indirizzo che non è fra i [Testi] non arriva mai. */
@Implements(WebView::class)
class VistaCheVa : ShadowWebView() {
    @RealObject private lateinit var vera: WebView
    private val storia = mutableListOf<String>()

    @Implementation
    override fun loadUrl(url: String) {
        super.loadUrl(url)
        val dove = Rimandi[url] ?: url
        if (dove in Testi) vai(dove)
    }

    @Implementation override fun reload() = arriva(storia.last())
    @Implementation override fun getUrl(): String? = storia.lastOrNull()
    @Implementation override fun canGoBack() = storia.size > 1
    @Implementation override fun goBack() { storia.removeAt(storia.lastIndex); arriva(storia.last()) }
    @Implementation fun onCheckIsTextEditor() = true
    @Implementation override fun getHitTestResult(): WebView.HitTestResult = Shadow.newInstanceOf(WebView.HitTestResult::class.java)

    /** Come un link, o come un altro sito che cambia dove sta questa finestra. */
    fun vai(url: String) { storia += url; arriva(url) }

    private fun arriva(url: String) {
        Handler(Looper.getMainLooper()).post {
            if (wasDestroyCalled()) return@post
            vera.webViewClient.doUpdateVisitedHistory(vera, url, false)
            vera.webViewClient.onPageCommitVisible(vera, url)
            vera.webViewClient.onPageFinished(vera, url)
        }
    }

    @Implementation
    override fun evaluateJavascript(script: String, poi: ValueCallback<String>?) {
        val dove = storia.lastOrNull().orEmpty()
        val testo = Testi[dove]
        Lanciati += dove to script
        val risposta = when {
            testo == null -> null
            script == Sonda.STATO -> JSONObject.quote(
                JSONObject().put("password", dove in ConPassword).put("y", 0).put("frase", "").put("lettere", testo.length)
                    .put("campi", JSONArray(listOfNotNull(Campi[dove]).map { JSONObject().put("k", "INPUT|text|nome||0").put("v", it) })).toString(),
            )
            script == Sonda.TESTO -> JSONObject.quote(testo)
            "dati.forEach" in script -> "\"1\""
            else -> null
        }
        Handler(Looper.getMainLooper()).post { poi?.onReceiveValue(risposta ?: "null") }
    }
}

/** La richiesta di fotocamera di un sito. [dati]: cosa ne ha avuto, nullo finché non si risponde. */
private class Chiesta(private val da: String) : PermissionRequest() {
    var dati: List<String>? = null
    override fun getOrigin(): Uri = Uri.parse(da)
    override fun getResources() = arrayOf(RESOURCE_VIDEO_CAPTURE)
    override fun grant(cosa: Array<String>) { dati = cosa.toList() }
    override fun deny() { dati = emptyList() }
}

/** La richiesta di una pagina intera. */
private class AllaPagina(private val indirizzo: String) : WebResourceRequest {
    override fun getUrl(): Uri = Uri.parse(indirizzo)
    override fun isForMainFrame() = true
    override fun isRedirect() = false
    override fun hasGesture() = false
    override fun getMethod() = "GET"
    override fun getRequestHeaders() = emptyMap<String, String>()
}

/** «Allega» su un sito che vuole un documento. */
private object UnPdf : WebChromeClient.FileChooserParams() {
    override fun getMode() = MODE_OPEN
    override fun getAcceptTypes() = arrayOf("application/pdf")
    override fun isCaptureEnabled() = false
    override fun getTitle(): CharSequence? = null
    override fun getFilenameHint(): String? = null
    override fun createIntent() = Intent(Intent.ACTION_GET_CONTENT).setType("application/pdf")
}

/** Di chi è una pagina, cosa parte da lei verso il modello, e cosa un sito non può avere senza un sì. */
@RunWith(AndroidJUnit4::class)
@Config(shadows = [VistaCheVa::class])
class PaginaApertaTest {
    @Before
    fun prepara() {
        listOf(Testi, Campi, Rimandi).forEach { it.clear() }
        ConPassword.clear()
        Lanciati.clear()
    }

    private fun conPagine(prova: suspend Banco.(Browser.Pezzi) -> Unit) = conBanco {
        contesto.getSharedPreferences("browser_siti", 0).edit().clear().commit()
        spegni()
        inPiu = listOf(Browser)
        accendi()
        // Le liste vere stanno in rete.
        servizi.impostazioni.scrivi(Browser.BLOCCA, false)
        prova(Browser.di(servizi))
    }

    private suspend fun Banco.apri(p: Browser.Pezzi, indirizzo: String, testo: String): Pagina {
        Testi[indirizzo] = testo
        val pagina = p.pagine.apri(indirizzo)
        aspetta("$indirizzo aperta") { pagina.come.value.disegnata && pagina.come.value.quanto == null }
        return pagina
    }

    private fun finta(pagina: Pagina) = Shadow.extract<VistaCheVa>(pagina.vista.value!!)
    private fun Pagina.sullaBarra() = invito(come.value, incognito, 80)

    /** Passano due secondi, e ciò che Filo stava aspettando succede. */
    private suspend fun passa() = repeat(40) { shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50)); delay(10) }

    private suspend fun Banco.rispondi(pagina: Pagina, con: String): String {
        aspetta("la domanda con «$con»") { pagina.avvisi.value.any { a -> a.risposte.any { it.testo == con } } }
        val avviso = pagina.avvisi.value.first { a -> a.risposte.any { it.testo == con } }
        avviso.risposte.first { it.testo == con }.alTocco()
        return avviso.di.orEmpty()
    }

    @Test
    fun `la barra non dice mai il sito di prima su ciò che ha scritto un altro`() = conPagine { p ->
        // Un sito apre la finestra della banca, e poi la porta su una pagina vuota che riempie lui.
        val pagina = apri(p, "https://www.intesasanpaolo.com/", "La banca vera")
        finta(pagina).vai("about:blank")
        passa()
        assertEquals(SENZA_INDIRIZZO, pagina.sullaBarra())

        val truffa = apri(p, "https://truffa.ru/", "Accedi alla tua banca")
        val finestra = p.pagine.figlia(truffa)
        assertEquals("Finestra aperta da truffa.ru", finestra.sullaBarra())
        Testi["https://a.it/"] = "Una pagina"
        finestra.prepara().loadUrl("https://a.it/")
        passa()
        assertEquals("a.it", finestra.sullaBarra())

        // Un indirizzo che dà un file non porta via da dove si era.
        finestra.vai("https://www.intesasanpaolo.com/foglio.pdf")
        p.pagine.scarichi.arriva(finestra, "https://www.intesasanpaolo.com/foglio.pdf", null, null, "application/pdf", 0)
        assertEquals("a.it", finestra.sullaBarra())
    }

    @Test
    fun `un modulo a metà si ritrova dopo «Indietro» e dopo aver ricaricato, e di una pagina delicata non si salva`() = conPagine { p ->
        val modulo = "https://scuola.it/mensa"
        val pagina = apri(p, "https://scuola.it/", "La scuola")
        Testi[modulo] = "Iscrizione mensa"
        Campi[modulo] = "Emma"
        finta(pagina).vai(modulo)
        passa()
        suspend fun aMeta() = servizi.archivio.pagine().aMeta().first().map { it.indirizzo }
        assertEquals("salvato mentre si scrive", listOf(modulo), aMeta())
        val ora = SystemClock.uptimeMillis()
        for (azione in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) pagina.vista.value!!.onTouchEvent(MotionEvent.obtain(ora, ora, azione, 50f, 50f, 0))
        assertTrue(pagina.indietro())
        passa()
        assertEquals("https://scuola.it/", pagina.indirizzo)
        assertEquals("ciò che si era scritto si ritrova", listOf(modulo), aMeta())

        val posta = "https://mail.google.com/scrivi"
        Campi[posta] = "Cara Rosa"
        val lettera = apri(p, posta, "Una lettera")
        passa()
        assertNull("nell'archivio non ci va", servizi.archivio.pagine().campi(lettera.id))
        lettera.ricarica()
        passa()
        assertTrue("ricaricata, torna", Lanciati.any { (_, script) -> "Cara Rosa" in script })
    }

    @Test
    fun `ciò che si è scritto in un sito non arriva mai a un altro`() = conPagine { p ->
        val modulo = "https://scuola.it/mensa"
        val truffa = "https://truffa.ru/"
        Testi[modulo] = "Iscrizione mensa"
        Campi[modulo] = "Emma Rossi"
        fun aChi() = Lanciati.filter { (_, script) -> "Emma Rossi" in script }.map { it.first }.distinct()
        suspend fun cadeLaRete(pagina: Pagina) { pagina.sbaglia(Errore.SenzaRete()); passa() }

        // Ricaricato senza rete, si torna al sito da cui si veniva.
        val indietro = apri(p, truffa, "Un premio per te")
        finta(indietro).vai(modulo)
        passa()
        indietro.ricarica()
        cadeLaRete(indietro)
        assertTrue(indietro.indietro())
        passa()
        assertEquals(truffa, indietro.indirizzo)
        assertEquals("con «Indietro»", emptyList<String>(), aChi())

        // Dopo lo stesso errore si scrive un altro indirizzo, che arriva subito o solo riprovando.
        for (riprovando in listOf(false, true)) {
            val altrove = apri(p, modulo, "Iscrizione mensa")
            passa()
            altrove.ricarica()
            cadeLaRete(altrove)
            if (riprovando) Testi -= truffa
            altrove.vai(truffa)
            if (riprovando) { cadeLaRete(altrove); Testi[truffa] = "Un premio per te"; altrove.ricarica() }
            passa()
            assertEquals(truffa, altrove.indirizzo)
            assertEquals("riprovando: $riprovando", emptyList<String>(), aChi())
        }

        // Richiuso, e riaperto quando il suo indirizzo porta a un altro sito.
        servizi.archivio.pagine().metti(RigaPagina(900, ora, "2026-12-14", "https://scuola.it/gita", "scuola.it", "Gita", "Iscrizione alla gita"))
        servizi.archivio.pagine().mettiCampi(RigaCampi(900, ora, campiInTesto(listOf(Campo("INPUT|text|nome||0", "Emma Rossi")), 0)))
        Rimandi["https://scuola.it/gita"] = truffa
        p.pagine.ambito.launch { p.pagine.ritrova("900") }
        aspetta("riaperta") { "900" in p.pagine.aperte.value }
        passa()
        assertEquals(truffa, p.pagine.aperte.value.getValue("900").indirizzo)
        assertEquals("rimandata altrove", emptyList<String>(), aChi())
        assertTrue("il testo non si perde", servizi.archivio.pagine().aMeta().first().any { it.indirizzo == "https://scuola.it/gita" })
    }

    @Test
    fun `un modulo mandato con Invio non resta a metà, anche se il tocco è di prima`() = conPagine { p ->
        val modulo = "https://scuola.it/visita"
        Campi[modulo] = "Emma"
        val pagina = apri(p, modulo, "Prenota una visita")
        val vista = pagina.vista.value!!
        val ora = SystemClock.uptimeMillis()
        for (azione in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) vista.onTouchEvent(MotionEvent.obtain(ora, ora, azione, 50f, 50f, 0))
        passa()
        assertEquals("mentre si scrive", 1, servizi.archivio.pagine().aMeta().first().size)
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(11))
        Testi["https://scuola.it/grazie"] = "Ti aspettiamo"
        vista.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ENTER))
        finta(pagina).vai("https://scuola.it/grazie")
        passa()
        assertEquals(emptyList<String>(), servizi.archivio.pagine().aMeta().first().map { it.indirizzo })
    }

    @Test
    fun `se manca memoria si richiudono le altre, e quella in cui si torna no`() = conPagine { p ->
        apri(p, "https://a.it/", "Una pagina")
        val codice = apri(p, "https://banca.it/codice", "Scrivi il codice")
        passa()
        p.pagine.mancaMemoria()
        passa()
        assertEquals(listOf(codice), p.pagine.aperte.value.values.toList())
    }

    @Test
    fun `il secondo file che scende si legge al posto del primo già arrivato`() = conPagine { p ->
        val pagina = apri(p, "https://scuola.it/", "La scuola")
        val gestore = shadowOf(contesto.getSystemService(DownloadManager::class.java))
        suspend fun scarica(nome: String) {
            p.pagine.scarichi.arriva(pagina, "https://scuola.it/$nome", null, null, "application/pdf", 0)
            rispondi(pagina, "Scarica")
            aspetta(nome) { p.pagine.scarichi.avvisi(false).value.firstOrNull()?.testo?.startsWith(nome) == true }
        }
        scarica("manuale.pdf")
        shadowOf(gestore.getRequest(gestore.requestCount - 1L)).setStatus(DownloadManager.STATUS_SUCCESSFUL)
        passa()
        assertEquals("manuale.pdf · Apri", p.pagine.scarichi.avvisi(false).value.first().testo)
        scarica("bolletta.pdf")
        passa()
        assertTrue(p.pagine.scarichi.avvisi(false).value.first().testo.startsWith("bolletta.pdf"))
    }

    @Test
    fun `un documento fatto dalla pagina non si apre, e lo si legge dove si era`() = conPagine { p ->
        val pagina = apri(p, "https://negozio.it/ordini", "I tuoi ordini")
        fun detto() = pagina.avvisi.value.any { "solo da un altro browser" in it.testo }
        pagina.altraApp("blob:https://negozio.it/42", true)
        aspetta("nella stessa pagina") { detto() }
        pagina.togli(Pagina.ALTRO_BROWSER)
        p.pagine.figlia(pagina).altraApp("blob:https://negozio.it/42", true)
        aspetta("in una finestra nuova") { detto() }
        assertEquals("la finestra vuota non resta", listOf(pagina), p.pagine.aperte.value.values.toList())
    }

    @Test
    fun `un link per le app che porta a una pagina resta nella pagina`() = conPagine { p ->
        val pagina = apri(p, "https://negozio.it/", "Un negozio")
        Testi["https://a.it/regalo"] = "Il regalo"
        pagina.altraApp("intent://a.it/regalo#Intent;scheme=https;end", false)
        pagina.avvisi.value.single { it.chi == Pagina.ALTRA_APP }.alTocco!!()
        passa()
        assertEquals("https://a.it/regalo", pagina.indirizzo)
        assertNull("fuori da Filo", shadowOf(contesto as Application).nextStartedActivity)
    }

    @Test
    fun `a un sito non arriva mai un file di Filo, nemmeno se lo nomina un'altra app`() = conPagine { p ->
        val allegati = p.pagine.allegati
        suspend fun allega(scelto: String): List<Uri>? {
            var chiesto = false
            var risposta: List<Uri>? = null
            allegati.lancia = { chiesto = true }
            allegati.chiedi(UnPdf) { risposta = it?.toList() }
            aspetta("la scelta del telefono") { chiesto }
            allegati.arrivati(Activity.RESULT_OK, Intent().setData(Uri.parse(scelto)))
            return risposta
        }
        val nostro = contesto.packageName
        for (no in listOf("content://$nostro.argomenti/x", "content://$nostro/x", "content://0@$nostro.argomenti/x", "file:///data/data/$nostro/databases/filo")) assertNull(no, allega(no))
        assertEquals(listOf(Uri.parse("content://altra.app/modulo.pdf")), allega("content://altra.app/modulo.pdf"))
    }

    @Test
    fun `chiedendo di pagine già viste parte ciò che dicono, e di una delicata solo il nome`() = conPagine { p ->
        val annunci = (1..4).map { n -> RigaPagina(n.toLong(), n.toLong(), "2026-12-14", "https://affitti.it/$n", "affitti.it", "Annuncio $n", "Bilocale, canone mensile ${600 + n} euro. Carta 4111 1111 1111 1111 12/28") }
        val banca = RigaPagina(5, 5, "2026-12-14", "https://www.intesasanpaolo.com/conto", "intesasanpaolo.com", "Il mio conto", "", delicata = true)
        (annunci + banca).forEach { servizi.archivio.pagine().metti(it) }
        fun allegati() = (annunci + banca).map { p.mosse.menuDi(it.id, it.titolo, it.indirizzo).cosa!!.allegato }.toTypedArray()
        suspend fun mandato(domanda: String): String { chiediEAspetta(domanda, *allegati()); return server.richieste.last().getJSONArray("messages").toString() }

        val tutto = mandato("quale costa meno al mese?")
        assertTrue(tutto, (1..4).all { "canone mensile ${600 + it} euro" in tutto })
        assertFalse(tutto, "4111" in tutto)
        assertTrue(tutto, "Il mio conto" in tutto && "Di questa pagina Filo non tiene il testo" in tutto)
        assertTrue("lo dice prima", "solo il titolo" in p.mosse.menuDi(5, banca.titolo, banca.indirizzo, delicata = true).spiegazione.orEmpty())

        servizi.filo.flusso(50).first().forEach { servizi.filo.togli(it.id) }
        servizi.impostazioni.scrivi(Browser.LIVELLO, Livello.SEMPRE)
        aspetta("il livello") { servizi.impostazioni.leggi(Browser.LIVELLO) == Livello.SEMPRE }
        val conIlSi = mandato("e adesso?")
        assertFalse(conIlSi, "canone mensile" in conIlSi)
        assertTrue(conIlSi, "Annuncio 1" in conIlSi)
    }

    @Test
    fun `il sì a mandare una banca vale per quella domanda, e una password comparsa adesso lo chiede`() = conPagine { p ->
        val pagina = apri(p, "https://www.intesasanpaolo.com/conto", "Saldo 1234 euro")
        servizi.bozza.scrivi("quanto ho?")
        p.sullaPagina.chiedi(pagina, servizi.bozza)
        rispondi(pagina, "Manda")
        aspetta("la prima domanda") { server.richieste.size == 1 && cose().any { it is CosaNelFilo.Risposta } }
        fermo()
        assertTrue("la prima ce l'ha", "Saldo 1234" in server.richieste[0].toString())
        p.pagine.scorda(pagina)
        chiediEAspetta("che tempo fa domani?")
        assertEquals(2, server.richieste.size)
        assertFalse("il saldo è ripartito", "Saldo 1234" in server.richieste[1].toString())
        assertTrue("di lei resta il nome", "intesasanpaolo.com" in server.richieste[1].toString())

        val negozio = apri(p, "https://negozio.it/", "I tuoi ordini")
        passa()
        ConPassword += "https://negozio.it/"
        servizi.bozza.scrivi("quanti ordini ho?")
        p.sullaPagina.chiedi(negozio, servizi.bozza)
        rispondi(negozio, "No")
        passa()
        assertEquals("niente è partito", 2, server.richieste.size)
    }

    @Test
    fun `la fotocamera e la posizione vanno a un sito solo dopo il sì, e il no si ricorda per il sito nominato`() = conPagine { p ->
        shadowOf(contesto as Application).grantPermissions(Manifest.permission.CAMERA, Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
        val pagina = apri(p, "https://incontri.it/stanza", "La stanza")
        pagina.vieneDavanti(contesto)
        val attorno = Attorno(pagina)
        val sua = origineDi(pagina.indirizzo)
        fun chiede(da: String) = Chiesta(da).also(attorno::onPermissionRequest)

        val prima = chiede("https://incontri.it/")
        passa()
        assertNull("senza un sì non parte niente", prima.dati)
        assertEquals("incontri.it", rispondi(pagina, "Solo questa volta"))
        aspetta("consentita") { prima.dati?.size == 1 }
        assertNull("valeva per una volta", p.pagine.siti.puo(sua, DelSito.FOTOCAMERA))

        // La chiede un riquadro di un altro sito: la scelta è di chi si è nominato.
        val delRiquadro = chiede("https://video.altrove.com/")
        assertEquals("incontri.it", rispondi(pagina, "No"))
        aspetta("negata") { delRiquadro.dati?.isEmpty() == true }
        assertEquals("si legge fra i permessi di questo sito", false, p.pagine.siti.puo(sua, DelSito.FOTOCAMERA))
        val ancora = chiede("https://incontri.it/")
        aspetta("il no si ricorda, senza chiedere di nuovo") { ancora.dati?.isEmpty() == true }

        var dove: Boolean? = null
        attorno.onGeolocationPermissionsShowPrompt("https://incontri.it/", GeolocationPermissions.Callback { _, si, _ -> dove = si })
        passa()
        assertNull(dove)
        rispondi(pagina, "Sempre")
        aspetta("la posizione") { dove == true }
        assertEquals(true, p.pagine.siti.puo(sua, DelSito.POSIZIONE))

        // Mentre arriva un altro indirizzo parla ancora il sito di prima.
        pagina.vai("https://www.intesasanpaolo.com/")
        assertEquals("sotto il nome di un altro", emptyList<String>(), chiede("https://incontri.it/").dati)
        // Dietro, nessuna domanda e nessun sì.
        Testi["https://incontri.it/"] = "Incontri"
        val dietro = apri(p, "https://incontri.it/", "Incontri").also { it.vaDietro() }
        assertEquals("a pagina non guardata", emptyList<String>(), Chiesta("https://incontri.it/").also(Attorno(dietro)::onPermissionRequest).dati)
    }

    /** In incognito qui una vista vera non c'è: la pagina è davanti solo per chi chiede. */
    @Test
    fun `in incognito un sì non si salva, e le righe dei file se ne vanno con lui`() = conPagine { p ->
        shadowOf(contesto as Application).grantPermissions(Manifest.permission.CAMERA)
        val pagina = Pagina(p.pagine, 7, "https://incontri.it/", null)
        Pagina::class.java.getDeclaredField("davanti").apply { isAccessible = true }.setBoolean(pagina, true)
        for (scelta in listOf("Sempre", "No")) {
            val chiesta = Chiesta("https://incontri.it/").also(Attorno(pagina)::onPermissionRequest)
            rispondi(pagina, scelta)
            aspetta(scelta) { chiesta.dati != null }
            assertEquals(scelta == "Sempre", chiesta.dati!!.isNotEmpty())
            assertNull(p.pagine.siti.puo("https://incontri.it:443", DelSito.FOTOCAMERA))
        }

        val scarichi = p.pagine.scarichi
        scarichi.arriva(pagina, "https://incontri.it/regalo.pdf", null, null, "application/pdf", 0)
        rispondi(pagina, "Scarica")
        aspetta("la riga dice che il file resta") { scarichi.avvisi(true).value.any { "regalo.pdf" in it.testo && "Resta nel telefono" in it.testo } }
        assertEquals("sulle altre pagine non c'è", 0, scarichi.avvisi(false).value.size)
        scarichi.chiusoLIncognito()
        passa()
        assertEquals("chiuso l'incognito non torna", 0, scarichi.avvisi(true).value.size)
    }

    @Test
    fun `un sito col certificato che non garantisce si apre solo dopo «Apri lo stesso», e vale solo per lui`() = conPagine { p ->
        val pagina = apri(p, "https://scaduto.it/", "Un negozio")
        val cliente = Cliente(pagina)
        val vista = pagina.vista.value!!
        /** Nullo se non si è risposto, se no se si è andati avanti. */
        fun prova(indirizzo: String): Boolean? {
            val risposta = Shadow.newInstanceOf(SslErrorHandler::class.java)
            @Suppress("DEPRECATION")
            cliente.onReceivedSslError(vista, risposta, SslError(SslError.SSL_UNTRUSTED, SslCertificate("CN=a", "CN=b", "", ""), indirizzo))
            return shadowOf(risposta).run { if (wasProceedCalled()) true else if (wasCancelCalled()) false else null }
        }
        assertEquals("fermo", false, prova("https://scaduto.it/"))
        assertEquals("lo si legge", Errore.NonSicuro("https://scaduto.it/", truffa = false), pagina.come.value.errore)
        pagina.accetta()
        passa()
        assertEquals("dopo il sì", true, prova("https://scaduto.it/"))
        assertEquals("la barra continua a dirlo", "Non sicura · scaduto.it", pagina.sullaBarra())
        assertEquals("un altro sito no", false, prova("https://www.intesasanpaolo.com/"))
        val altra = apri(p, "https://a.it/", "Un'altra pagina")
        assertTrue("né un'altra pagina", altra.certificatiAccettati.isEmpty())

        // Lo stesso sito, segnalato come truffa: è un altro avviso, e vuole un altro sì.
        fun segnalato(): Boolean {
            var avanti = false
            cliente.onSafeBrowsingHit(vista, AllaPagina("https://scaduto.it/"), WebViewClient.SAFE_BROWSING_THREAT_PHISHING, object : SafeBrowsingResponse() {
                override fun showInterstitial(riferisci: Boolean) {}
                override fun proceed(riferisci: Boolean) { avanti = true }
                override fun backToSafety(riferisci: Boolean) {}
            })
            return avanti
        }
        assertFalse("il sì al certificato non vale per la truffa", segnalato())
        assertEquals(Errore.NonSicuro("https://scaduto.it/", truffa = true), pagina.come.value.errore)
        pagina.accetta()
        passa()
        assertTrue("dopo il suo sì", segnalato())
    }
}
