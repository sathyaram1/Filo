package red.filo.app.aree.browser

import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.database.Cursor
import android.os.Build
import android.os.Environment
import android.os.SystemClock
import android.provider.MediaStore
import android.util.Base64
import android.webkit.MimeTypeMap
import android.webkit.URLUtil
import androidx.core.content.edit
import androidx.core.net.toUri
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.pesoInFrase
import red.filo.app.comune.pulito

/** I file che scendono dai siti. Li scarica Android, che riprende da dove era quando torna la rete o dopo un riavvio. */
internal class Scarichi(private val pagine: Pagine) {
    private val contesto = pagine.contesto
    private val gestore by lazy { contesto.getSystemService(DownloadManager::class.java) }
    private val memoria by lazy { contesto.getSharedPreferences("browser_scarichi", Context.MODE_PRIVATE) }
    private val seguiti = ConcurrentHashMap<Long, Job>()

    /** Per chiave, se sono di una pagina in incognito: sulle altre il loro nome sarebbe una traccia. */
    private val righe = mapOf(false to MutableStateFlow<List<Avviso>>(emptyList()), true to MutableStateFlow(emptyList()))

    /** Restano anche andando su un'altra pagina. */
    fun avvisi(incognito: Boolean): StateFlow<List<Avviso>> = righe.getValue(incognito)

    /** Le righe se ne vanno con l'incognito; i file no, e continuano a scendere. */
    fun chiusoLIncognito() {
        righe.getValue(true).value = emptyList()
        inIncognito.forEach { seguiti.remove(it)?.cancel() }
        inIncognito.clear()
    }

    private val inIncognito: MutableSet<Long> = ConcurrentHashMap.newKeySet()

    /** Ciò che serve a farlo ripartire. In incognito non si salva. */
    private class Cosa(val indirizzo: String, val agente: String?, val tipo: String?, val nome: String, val sito: String, val incognito: Boolean) {
        fun inTesto(): String = JSONObject().put("i", indirizzo).put("a", agente).put("t", tipo).put("n", nome).put("s", sito).toString()
        companion object {
            fun da(testo: String): Cosa? = runCatching { JSONObject(testo).run { Cosa(getString("i"), optString("a").ifEmpty { null }, optString("t").ifEmpty { null }, getString("n"), getString("s"), false) } }.getOrNull()
        }
    }

    fun avvia() {
        for ((id, testo) in memoria.all) Cosa.da(testo as? String ?: continue)?.let { segui(id.toLongOrNull() ?: return@let, it) }
    }

    fun arriva(pagina: Pagina, indirizzo: String, agente: String?, disposizione: String?, tipo: String?, quanto: Long) {
        pagina.restaDovEra()
        // Una finestra aperta solo per scaricare resterebbe bianca.
        val vuota = pagina.indirizzo.isEmpty()
        if (!eWeb(indirizzo)) {
            val salva = indirizzo.startsWith("data:")
            if (salva) pagine.ambito.launch { salvaDati(indirizzo, disposizione, pagina) }
            else pagina.mostra(Avviso(Pagina.ALTRO_BROWSER, Avviso.Ordine.AVVISO, "Questo file scende solo da un altro browser · Apri") { pagina.inUnAltro() })
            return
        }
        val nome = nomeDi(indirizzo, disposizione, tipo)
        val cosa = Cosa(indirizzo, agente, tipo?.substringBefore(';')?.trim()?.ifEmpty { null }, nome, sitoDi(pagina.indirizzo.ifEmpty { indirizzo }), pagina.incognito)
        val toccato = vuota || pagina.vista.value?.tocco?.let { SystemClock.elapsedRealtime() - it.quando < TOCCO } == true
        val app = nome.substringAfterLast('.', "").lowercase() in setOf("apk", "apks", "xapk", "apkm") || cosa.tipo == "application/vnd.android.package-archive"
        val peso = if (quanto > 0) ", ${pesoInFrase(quanto)}" else ""
        if (vuota) pagine.esci(pagina)
        if (toccato && !app) return parti(cosa)
        // Chi l'aveva aperta è di nuovo davanti, e la domanda si legge lì.
        val chiLoDice = if (vuota) pagine.inCima() ?: return else pagina
        chiLoDice.ambito.launch {
            val domanda = if (app) "Vuole installare un'app: $nome$peso. Scaricala solo se ti fidi di questo sito" else "Vuole scaricare $nome$peso"
            if (chiLoDice.domanda("scarico", domanda + if (cosa.incognito) ". $RESTA" else "", listOf("Scarica", "No")) == 0) parti(cosa)
        }
    }

    /** «Salva» su un'immagine della pagina. */
    fun immagine(pagina: Pagina, indirizzo: String) {
        if (!eWeb(indirizzo)) return arriva(pagina, indirizzo, null, null, null, 0)
        val agente = pagina.vista.value?.settings?.userAgentString
        val nome = nomeDi(indirizzo, null, null).let { if (it.endsWith(".bin")) it.removeSuffix(".bin") + ".jpg" else it }
        val sito = sitoDi(pagina.indirizzo)
        // Chi scarica per conto di Android manda gli stessi biscotti a ogni rinvio: gli si dà l'indirizzo d'arrivo.
        pagine.ambito.launch { parti(Cosa(pagine.immagini.arrivo(indirizzo, agente, pagina.incognito), agente, null, nome, sito, pagina.incognito)) }
    }

    private fun parti(cosa: Cosa) {
        val richiesta = DownloadManager.Request(cosa.indirizzo.toUri()).setTitle(cosa.nome)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
        if (!cosa.incognito) richiesta.setDescription(cosa.sito)
        cosa.tipo?.let(richiesta::setMimeType)
        cosa.agente?.let { richiesta.addRequestHeader("User-Agent", it) }
        pagine.biscotti(cosa.incognito)?.getCookie(cosa.indirizzo)?.let { richiesta.addRequestHeader("Cookie", it) }
        // Fino ad Android 9 la cartella di tutti vuole un permesso sui file: lì il file sta nella cartella di Filo, e si apre da qui.
        if (Build.VERSION.SDK_INT >= 29) richiesta.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, cosa.nome)
        else richiesta.setDestinationInExternalFilesDir(contesto, Environment.DIRECTORY_DOWNLOADS, cosa.nome)
        val id = try {
            gestore.enqueue(richiesta)
        } catch (_: RuntimeException) {
            // L'app «Download» del telefono è spenta, o la cartella non c'è.
            val via = { togli(cosa.incognito, "scarico ${cosa.indirizzo}") }
            return mostra(cosa.incognito, Avviso("scarico ${cosa.indirizzo}", Avviso.Ordine.SCARICO, "Non riesco a scaricare ${cosa.nome} · Riprova", alVia = via) { via(); parti(cosa) })
        }
        if (cosa.incognito) inIncognito += id else memoria.edit { putString("$id", cosa.inTesto()) }
        segui(id, cosa)
    }

    private fun segui(id: Long, cosa: Cosa) {
        seguiti[id] = pagine.ambito.launch {
            while (true) {
                val stato = withContext(Dispatchers.IO) { leggi(id) }
                if (stato == null || stato.finito) { seguiti.remove(id); memoria.edit { remove("$id") } }
                if (stato == null) return@launch togli(cosa.incognito, chi(id))
                mostra(id, cosa, stato)
                if (stato.finito) {
                    if (stato.riuscito && !cosa.incognito) scriviNelFilo(id, cosa)
                    return@launch
                }
                delay(500)
            }
        }
    }

    private class Stato(val finito: Boolean, val riuscito: Boolean, val fermo: Boolean, val letti: Long, val tutti: Long)

    private fun leggi(id: Long): Stato? = gestore.query(DownloadManager.Query().setFilterById(id))?.use { c ->
        if (!c.moveToFirst()) return null
        val stato = c.numero(DownloadManager.COLUMN_STATUS).toInt()
        Stato(
            stato == DownloadManager.STATUS_SUCCESSFUL || stato == DownloadManager.STATUS_FAILED, stato == DownloadManager.STATUS_SUCCESSFUL, stato == DownloadManager.STATUS_PAUSED,
            c.numero(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR), c.numero(DownloadManager.COLUMN_TOTAL_SIZE_BYTES),
        )
    }

    private fun Cursor.numero(colonna: String) = getLong(getColumnIndexOrThrow(colonna))

    private fun mostra(id: Long, cosa: Cosa, stato: Stato) {
        val via = { togli(cosa.incognito, chi(id)) }
        val resta = if (cosa.incognito) " · $RESTA" else ""
        val link = VoceDiMenu("Copia link") { pagine.copia(cosa.indirizzo) }
        val annulla = VoceDiMenu("Annulla") { seguiti.remove(id)?.cancel(); gestore.remove(id); memoria.edit { remove("$id") }; via() }
        mostra(
            cosa.incognito,
            when {
                stato.riuscito -> Avviso(
                    chi(id), Avviso.Ordine.SCARICO, "${cosa.nome}$resta · Apri", alVia = via,
                    menu = Menu(cosa.nome, null, listOf(VoceDiMenu("Condividi") { condividi(id) }, link)),
                ) { via(); if (!apri(id)) pagine.dici(NON_SI_APRE) }
                stato.finito -> Avviso(chi(id), Avviso.Ordine.SCARICO, "${cosa.nome} non è arrivato · Riprova", alVia = via, menu = Menu(cosa.nome, voci = listOf(link))) { via(); gestore.remove(id); parti(cosa) }
                else -> {
                    val quanto = if (stato.tutti > 0) "${pesoInFrase(stato.letti)} di ${pesoInFrase(stato.tutti)}" else pesoInFrase(stato.letti)
                    Avviso(
                        chi(id), Avviso.Ordine.SCARICO, "${cosa.nome} · " + (if (stato.fermo) "riprende appena torna la rete" else quanto) + resta,
                        quanto = if (stato.tutti > 0) (stato.letti.toFloat() / stato.tutti).coerceIn(0f, 1f) else null, alVia = via, menu = Menu(cosa.nome, voci = listOf(annulla, link)),
                    )
                }
            },
            stato.finito,
            // Mandata via a metà non ricompare a ogni mezzo secondo: torna quando il file è arrivato.
            soloSeCe =!stato.finito && stato.letti > 0,
        )
    }

    /** Si legge solo la prima: ci va chi è appena partito o [finito], e chi sta scendendo non toglie il posto a un altro. */
    private fun mostra(incognito: Boolean, avviso: Avviso, finito: Boolean = true, soloSeCe: Boolean = false) = righe.getValue(incognito).update { tutti ->
        val ce = tutti.any { it.chi == avviso.chi }
        if (ce && !finito) tutti.map { if (it.chi == avviso.chi) avviso else it } else if (!ce && soloSeCe) tutti else listOf(avviso) + tutti.filter { it.chi != avviso.chi }
    }

    private fun togli(incognito: Boolean, chi: String) = righe.getValue(incognito).update { tutti -> tutti.filter { it.chi != chi } }

    private suspend fun scriviNelFilo(id: Long, cosa: Cosa) {
        val riapre = Seguito("Apri", ApriScaricato.NOME, JSONObject().put(ApriScaricato.QUALE, "$id").toString(), resta = true)
        pagine.servizi.filo.aggiungi(CosaNelFilo.Azione("Scaricato ${cosa.nome} da ${cosa.sito}", tocco = riapre, haLetto = true))
    }

    /** → falso se il file non c'è più, o nessuna app lo apre. */
    fun apri(id: Long): Boolean = manda(id) { uri, tipo -> Intent(Intent.ACTION_VIEW).setDataAndType(uri, tipo) }

    private fun condividi(id: Long) = manda(id) { uri, tipo -> Intent.createChooser(Intent(Intent.ACTION_SEND).setType(tipo).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null) }

    private fun manda(id: Long, come: (android.net.Uri, String) -> Intent): Boolean {
        val uri = gestore.getUriForDownloadedFile(id) ?: return false
        val tipo = gestore.getMimeTypeForDownloadedFile(id)?.takeIf { it != "application/octet-stream" }
            ?: MimeTypeMap.getSingleton().getMimeTypeFromExtension(MimeTypeMap.getFileExtensionFromUrl(uri.toString())) ?: "*/*"
        return try {
            contesto.startActivity(come(uri, tipo).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION))
            true
        } catch (_: ActivityNotFoundException) {
            false
        }
    }

    /** Un'immagine scritta dentro la pagina invece che in un file del sito. */
    private suspend fun salvaDati(dati: String, disposizione: String?, pagina: Pagina) {
        val tipo = dati.substringAfter("data:").substringBefore(',').substringBefore(';').ifEmpty { "text/plain" }
        val nome = nomeDi("https://${ospiteDi(pagina.indirizzo).ifEmpty { "sito" }}/${sitoDi(pagina.indirizzo).ifEmpty { "file" }}", disposizione, tipo)
        val salvato = Build.VERSION.SDK_INT >= 29 && withContext(Dispatchers.IO) {
            runCatching {
                val corpo = dati.substringAfter(',')
                val byte = if (";base64" in dati.substringBefore(',')) Base64.decode(corpo, Base64.DEFAULT) else android.net.Uri.decode(corpo).toByteArray()
                val valori = ContentValues().apply { put(MediaStore.MediaColumns.DISPLAY_NAME, nome); put(MediaStore.MediaColumns.MIME_TYPE, tipo); put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS) }
                val dove = contesto.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, valori) ?: throw IOException()
                contesto.contentResolver.openOutputStream(dove)!!.use { it.write(byte) }
            }.isSuccess
        }
        pagina.mostra(
            if (salvato) Avviso("salvato", Avviso.Ordine.SCARICO, "$nome è fra i file scaricati" + if (pagina.incognito) " · $RESTA" else "")
            else Avviso(Pagina.ALTRO_BROWSER, Avviso.Ordine.AVVISO, "Questo file scende solo da un altro browser · Apri") { pagina.inUnAltro() },
        )
    }

    private fun chi(id: Long) = "scarico $id"

    companion object {
        private const val TOCCO = 10_000L
        private const val RESTA = "Resta nel telefono anche dopo l'incognito"
        const val NON_SI_APRE = "Il file non c'è più, o nel telefono manca l'app per aprirlo"
        private val SCOMODI = Regex("[\\\\/:*?\"<>|\\p{Cntrl}]+")

        /** Il nome lo sceglie il sito: qui perde ciò che porterebbe in un'altra cartella o nasconderebbe che cos'è. */
        fun nomeDi(indirizzo: String, disposizione: String?, tipo: String?): String {
            val nome = URLUtil.guessFileName(indirizzo, disposizione, tipo).pulito().replace(SCOMODI, "_").trimStart('.').ifBlank { "file" }
            return if (nome.length <= 120) nome else nome.take(100) + "." + nome.substringAfterLast('.', "bin").take(10)
        }
    }
}

/** Il tocco su «Scaricato …» nel filo, anche giorni dopo. */
internal class ApriScaricato(private val pagine: () -> Pagine) : Azione {
    override val nome = NOME
    override val descrizione = "Riapre un file scaricato da un sito, dal numero scritto nel filo"
    override val parametri = listOf(Parametro(QUALE, "Il numero del file scaricato"))
    override val costo = Costo.IN_CHAT
    override val senzaRete = true
    override val soloSubito = true

    override fun cosaSuccede(argomenti: JSONObject): String = "Apro il file scaricato numero ${argomenti.optString(QUALE)}"

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val aperto = argomenti.optString(QUALE).toLongOrNull()?.let { withContext(Dispatchers.Main) { pagine().scarichi.apri(it) } } == true
        return if (aperto) EsitoAzione.Fatta("Aperto") else EsitoAzione.NonRiuscita(Scarichi.NON_SI_APRE)
    }

    companion object {
        const val NOME = "apri_scaricato"
        const val QUALE = "quale"
    }
}
