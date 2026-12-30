package red.filo.app.aree.browser

import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.ComponentCallbacks2
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.PersistableBundle
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.WebStorage
import android.widget.Toast
import androidx.webkit.ProfileStore
import androidx.webkit.WebStorageCompat
import androidx.webkit.WebViewFeature
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.getAndUpdate
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import red.filo.app.comune.Copertura
import red.filo.app.comune.Servizi

/** Le pagine aperte: chi le apre, chi le richiude quando nessuno le guarda, e chi le ritrova. Sta sul filo principale. */
class Pagine(val servizi: Servizi, private val adesso: () -> Long = System::currentTimeMillis) {
    val contesto: Context = servizi.contesto
    internal val ambito = CoroutineScope(servizi.ambito.coroutineContext + Dispatchers.Main.immediate)

    private val _aperte = MutableStateFlow<Map<String, Pagina>>(emptyMap())
    val aperte: StateFlow<Map<String, Pagina>> = _aperte
    val siti = Siti(contesto)
    internal val copertura by lazy { Copertura.da(contesto) }
    internal val scarichi = Scarichi(this)
    internal val allegati = AllegatiAlSito(this)
    internal val immagini = Immagini(this)
    val ricordo = Ricordo(servizi, ambito, { "$it" in _aperte.value }, { id -> _aperte.value["$id"]?.takeIf { !it.davanti }?.let(::scorda) }, adesso)
    internal val blocco = Blocco(File(contesto.filesDir, "liste_da_fermare"), aConsumo = { contesto.getSystemService(ConnectivityManager::class.java)?.isActiveNetworkMetered != false })

    private var ultimoId = 0L

    /** Cresce col tempo e non si ripete: la stessa pagina ha un numero solo prima e dopo essere salvata. */
    internal fun nuovoId(): Long = maxOf(adesso() * 1000, ultimoId + 1).also { ultimoId = it }

    // --- Aprire ---

    /** Se è già aperta torna quella, senza farne una seconda. */
    fun apri(indirizzo: String, incognito: Boolean = false): Pagina {
        val pagina = _aperte.value.values.find { it.incognito == incognito && it.indirizzo == indirizzo && it.come.value.errore == null } ?: nuova(indirizzo, incognito).also { if (indirizzo.isNotEmpty()) it.vai(indirizzo) }
        servizi.navigazione.apri(Browser.PAGINA, pagina.chiave)
        return pagina
    }

    /** Appena tolta dal filo: «Rimetti» si legge dove si è, sopra la barra della pagina o della casa. */
    internal val tolta = MutableStateFlow<Ricordo.Tolta?>(null)

    internal fun tolta(cosa: Ricordo.Tolta) {
        // Le righe sopra la barra la mostrerebbero ancora.
        servizi.aree.risultati?.let { if (it.aperti.value) it.fuoco(true) }
        tolta.value = cosa
        ambito.launch { delay(10_000); tolta.compareAndSet(cosa, null) }
    }

    internal fun rimetti() { tolta.getAndUpdate { null }?.let(ricordo::rimetti) }

    internal fun figlia(madre: Pagina): Pagina = nuova("", madre.incognito).also { it.apertaDa(madre); servizi.navigazione.apri(Browser.PAGINA, it.chiave) }

    private fun nuova(indirizzo: String, incognito: Boolean, id: Long = nuovoId()): Pagina =
        Pagina(this, id, indirizzo, if (incognito) null else ricordo).also { p -> _aperte.update { it + (p.chiave to p) } }

    /** Quella di un argomento della schermata, riaperta se si era richiusa. Nullo se non c'è più: tolta, o in incognito. */
    suspend fun ritrova(chiave: String): Pagina? {
        _aperte.value[chiave]?.let { return it }
        val id = chiave.toLongOrNull() ?: return null
        val (riga, campi) = ricordo.leggi(id) ?: return null
        return _aperte.value[chiave] ?: nuova(riga.indirizzo, false, id).also { it.riprendi(riga, campi) }
    }

    // --- Chiudere ---

    /** Dimenticata dalla memoria e non dal filo: si ritrova allo stesso punto. */
    internal fun scorda(pagina: Pagina) {
        attese.remove(pagina.chiave)?.cancel()
        _aperte.update { it - pagina.chiave }
        pagina.distruggi()
        if (pagina.incognito && _aperte.value.values.none { it.incognito }) { fuoriDallIncognito.value = false; inIncognito.clear(); scarichi.chiusoLIncognito(); buttaIlProfilo() }
    }

    /** La pagina che la schermata mostra, o sta per mostrare. */
    internal fun inCima(): Pagina? = servizi.navigazione.pila.value.last().let { if (it.schermata == Browser.PAGINA) _aperte.value[it.argomento] else null }

    /** Si chiude, e se è quella davanti si torna da dove si veniva. */
    internal fun esci(pagina: Pagina) {
        if (inCima() == pagina) servizi.navigazione.indietro()
        pagina.ricorda()
        scorda(pagina)
    }

    private val attese = mutableMapOf<String, Job>()

    internal fun davanti(pagina: Pagina) {
        attese.remove(pagina.chiave)?.cancel()
    }

    internal fun dietro(pagina: Pagina) {
        if (pagina.incognito) return
        attese.remove(pagina.chiave)?.cancel()
        attese[pagina.chiave] = ambito.launch {
            delay(servizi.impostazioni.leggi(Browser.RICHIUDI).millis ?: return@launch)
            while (!richiudi(pagina)) delay(RIPROVA)
        }
    }

    private suspend fun richiudi(pagina: Pagina): Boolean {
        if (!pagina.siPuoRichiudere()) return false
        // Chi ha chiamato è l'attesa di questa pagina: annullata qui si fermerebbe a metà.
        attese.remove(pagina.chiave)
        scorda(pagina)
        return true
    }

    /** Al telefono manca memoria: meglio che le richiuda Filo, che sa cosa è a metà, di Android che chiude tutto. */
    internal fun mancaMemoria() {
        // Quella in cima è la pagina in cui si torna: richiusa mentre si prende un codice altrove, l'accesso ricomincerebbe.
        ambito.launch { _aperte.value.values.filter { !it.davanti && !it.incognito && it != inCima() }.forEach { richiudi(it) } }
    }

    fun avvia() {
        contesto.registerComponentCallbacks(object : ComponentCallbacks2 {
            override fun onConfigurationChanged(nuova: Configuration) = Unit

            @Deprecated("Vuole esserci")
            override fun onLowMemory() = mancaMemoria()
            override fun onTrimMemory(quanto: Int) {
                @Suppress("DEPRECATION")
                val manca = quanto >= ComponentCallbacks2.TRIM_MEMORY_BACKGROUND || quanto in ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW until ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN
                if (manca) mancaMemoria()
            }
        })
        ricordo.togliICampiVecchi()
        // Se Android ha chiuso Filo con l'incognito aperto, ciò che i siti avevano lasciato va via adesso.
        if (servizi.contesto.getSharedPreferences(MEMORIA, Context.MODE_PRIVATE).getBoolean(PROFILO, false)) ambito.launch { buttaIlProfilo() }
    }

    // --- La pubblicità e la rete ---

    internal fun blocca() {
        if (servizi.impostazioni.leggi(Browser.BLOCCA)) ambito.launch { blocco.prepara() }
    }

    /** Le scelte fatte in incognito: la pubblicità passa, o si ferma, finché resta aperto. */
    private val inIncognito = mutableMapOf<String, Boolean>()

    fun lasciaPassare(ospite: String, incognito: Boolean = false): Boolean {
        if (!servizi.impostazioni.leggi(Browser.BLOCCA)) return true
        val suoi = suffissi(ospite)
        return suoi.takeIf { incognito }?.firstNotNullOfOrNull(inIncognito::get) ?: suoi.any { it in siti.conPubblicita() }
    }

    internal fun lasciaPassare(ospite: String, incognito: Boolean, si: Boolean) { if (incognito) inIncognito[ospite] = si else siti.lasciaPassare(ospite, si) }

    private val senzaRete = mutableSetOf<Pagina>()
    private var guardaLaRete: ConnectivityManager.NetworkCallback? = null

    internal fun quandoTornaLaRete(pagina: Pagina) {
        senzaRete += pagina
        if (guardaLaRete != null) return
        val reti = contesto.getSystemService(ConnectivityManager::class.java) ?: return
        guardaLaRete = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(rete: Network) {
                ambito.launch {
                    val tutte = senzaRete.toList()
                    senzaRete.clear()
                    tutte.filter { it.chiave in _aperte.value && it.come.value.errore is Errore.SenzaRete }.forEach { it.ricarica() }
                }
            }
        }.also(reti::registerDefaultNetworkCallback)
    }

    // --- L'incognito ---

    /** Uscendo senza chiuderlo, per rientrare serve lo sblocco del telefono. */
    val fuoriDallIncognito = MutableStateFlow(false)

    /** Accessi e dati dei siti separati da quelli normali: senza, l'incognito sarebbe una promessa falsa, e non si offre. */
    val incognitoSiPuo: Boolean by lazy { runCatching { WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE) }.getOrDefault(false) }

    internal fun profilo(): String {
        contesto.getSharedPreferences(MEMORIA, Context.MODE_PRIVATE).edit().putBoolean(PROFILO, true).commit()
        ProfileStore.getInstance().getOrCreateProfile(PROFILO)
        return PROFILO
    }

    internal fun biscotti(incognito: Boolean): CookieManager? =
        runCatching { if (incognito) ProfileStore.getInstance().getProfile(PROFILO)?.cookieManager else CookieManager.getInstance() }.getOrNull()

    /** Una sua pagina non si vede più. Passare a un'altra, o scegliere un file per il sito, non è uscire. */
    internal fun lasciato(pagina: Pagina, ancoraInFilo: Boolean) {
        val nellaStessaStanza = ancoraInFilo && inCima()?.incognito == true
        if (pagina.chiave in _aperte.value && !nellaStessaStanza && !allegati.aspetta) fuoriDallIncognito.value = true
    }

    fun chiudiLIncognito() {
        val aperte = _aperte.value.values.filter { it.incognito }
        while (servizi.navigazione.pila.value.last().let { p -> p.schermata == Browser.PAGINA && aperte.any { it.chiave == p.argomento } }) servizi.navigazione.indietro()
        aperte.forEach(::scorda)
    }

    /** Un profilo ancora in uso Android non lo toglie: allora si svuota, e si toglie alla prossima apertura di Filo. */
    private fun buttaIlProfilo() {
        if (!incognitoSiPuo) return
        ambito.launch {
            val profili = ProfileStore.getInstance()
            profili.getProfile(PROFILO)?.run {
                cookieManager.removeAllCookies(null)
                webStorage.deleteAllData()
                geolocationPermissions.clearAll()
            }
            if (_aperte.value.values.any { it.incognito }) return@launch
            if (runCatching { profili.deleteProfile(PROFILO) }.isSuccess) contesto.getSharedPreferences(MEMORIA, Context.MODE_PRIVATE).edit().remove(PROFILO).apply()
        }
    }

    // --- Un sito dimenticato ---

    /** Accessi, dati e permessi. Le pagine viste restano nel filo: quelle si tolgono da lì. */
    suspend fun dimentica(indirizzo: String) {
        val ospite = ospiteDi(indirizzo)
        siti.dimentica(origineDi(indirizzo))
        GeolocationPermissions.getInstance().clear(origineDi(indirizzo))
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DELETE_BROWSING_DATA)) {
            WebStorageCompat.deleteBrowsingDataForSite(WebStorage.getInstance(), ospite) {}
            return
        }
        WebStorage.getInstance().deleteOrigin(origineDi(indirizzo).removeSuffix(":443").removeSuffix(":80"))
        val biscotti = CookieManager.getInstance()
        val nomi = biscotti.getCookie(indirizzo).orEmpty().split(';').map { it.substringBefore('=').trim() }.filter { it.isNotEmpty() }
        for (nome in nomi) for (dominio in listOf("") + suffissi(ospite).filter { '.' in it }.map { "; Domain=$it" }) biscotti.setCookie(indirizzo, "$nome=; Max-Age=0; Path=/$dominio")
        biscotti.flush()
    }

    // --- Piccole cose ---

    fun copia(testo: String, segreto: Boolean = false) {
        val ritaglio = ClipData.newPlainText("", testo)
        if (segreto) ritaglio.description.extras = PersistableBundle().apply { putBoolean(if (Build.VERSION.SDK_INT >= 33) ClipDescription.EXTRA_IS_SENSITIVE else "android.content.extra.IS_SENSITIVE", true) }
        contesto.getSystemService(ClipboardManager::class.java).setPrimaryClip(ritaglio)
        // Da Android 13 lo dice il telefono.
        if (Build.VERSION.SDK_INT < 33) dici("Copiato")
    }

    fun condividi(testo: String) {
        val manda = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, testo)
        contesto.startActivity(Intent.createChooser(manda, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    fun dici(frase: String) = Toast.makeText(contesto, frase, Toast.LENGTH_LONG).show()

    private companion object {
        const val RIPROVA = 5 * 60_000L
        const val MEMORIA = "browser"
        const val PROFILO = "incognito"
    }
}
