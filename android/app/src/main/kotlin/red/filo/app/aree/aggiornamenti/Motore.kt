package red.filo.app.aree.aggiornamenti

import android.content.Context
import android.net.ConnectivityManager
import android.os.Build
import android.util.Log
import androidx.core.content.edit
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.RandomAccessFile
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import red.filo.app.FiloApp
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.servizi

/** A che punto è la ricerca di una versione nuova: si legge nella pagina di Filo e nella casa di riserva. */
sealed interface Passo {
    data object Fermo : Passo
    data object Controllo : Passo
    data object Ultima : Passo
    data class Scarico(val percento: Int) : Passo

    /** C'è, e coi dati mobili si scarica solo se lo dice l'utente. */
    data class SuiDatiMobili(val scheda: Scheda) : Passo

    /** Fra il tocco e la conferma di Android: il file si ricontrolla e si consegna, e dura qualche secondo. */
    data object Preparo : Passo

    /** [frase] senza «Riprova», che lo mette chi la mostra. [installando]: riprovare è installare di nuovo, non cercare. */
    data class Fallito(val frase: String, val installando: Boolean = false) : Passo
}

/**
 * Trova la versione nuova, la scarica, la controlla e la tiene pronta. Serve anche alla casa di riserva, quando il resto è
 * rotto: usa solo file suoi, e al filo scrive attraverso [racconta], che può non riuscire.
 */
class Motore(
    private val contesto: Context,
    private val da: String = INDIRIZZO,
    private val mio: Pacchetto = installato(contesto),
    private val leggi: (File) -> Pacchetto? = { leggiPacchetto(contesto, it) },
    private val spazio: () -> Long = { contesto.noBackupFilesDir.usableSpace },
    // Senza rete Android risponde «a consumo»: lì non c'è niente da pagare, c'è da riprovare.
    private val aConsumo: () -> Boolean = { contesto.getSystemService(ConnectivityManager::class.java).run { activeNetwork != null && isActiveNetworkMetered } },
    /** Se la casa di riserva è accesa la versione di adesso è rotta: non prende il posto di quella che funzionava. */
    private val funziona: () -> Boolean = { (contesto.applicationContext as? FiloApp)?.riserva?.accesa != true },
    private val attesa: Long = 2_000,
    private val adesso: () -> Long = System::currentTimeMillis,
    private val racconta: suspend (String) -> Unit,
) {
    private val file = contesto.getSharedPreferences("aggiornamenti", Context.MODE_PRIVATE)
    private val cartella get() = File(contesto.noBackupFilesDir, "aggiornamenti").apply { mkdirs() }
    private val unoAllaVolta = Mutex()

    // Da https non si scende a http, neanche se lo chiede un rimando.
    private val rete by lazy { OkHttpClient.Builder().followSslRedirects(false).build() }

    private val _passo = MutableStateFlow<Passo>(Passo.Fermo)
    val passo: StateFlow<Passo> = _passo.asStateFlow()

    private val _pronta = MutableStateFlow(ricordata())

    /** Scaricata e controllata. */
    val pronta: StateFlow<Scheda?> = _pronta.asStateFlow()

    private val _chiesta = MutableStateFlow(file.getInt(CHIESTA, 0).takeIf { it > 0 })

    /** La versione trovata cercando a mano: si propone anche a chi tiene spenti gli aggiornamenti automatici. */
    val chiesta: StateFlow<Int?> = _chiesta.asStateFlow()

    fun chiedi(versione: Int?) {
        file.edit { putInt(CHIESTA, versione ?: 0) }
        _chiesta.value = versione
    }

    /** Se la [frase] di adesso promette di installare: allora il tocco lo fa, e non cerca. */
    val toccaInstallare get() = siInstalla(passo.value, pronta.value)

    val nomeInstallata get() = mio.versioneScritta
    val controllato: Long? get() = file.getLong(CONTROLLATO, 0).takeIf { it > 0 }

    private fun apk(scheda: Scheda) = File(cartella, "nuova-${scheda.versione}.apk")

    private fun ricordata(): Scheda? =
        file.getString(PRONTA, null)?.let(Scheda::daTesto)?.takeIf { it.versione > mio.versione && apk(it).length() == it.dimensione }

    // ── Cercare ──────────────────────────────────────────────────────────────

    /**
     * Un giro intero. [aMano]: lo ha chiesto l'utente, e vale anche coi dati mobili; [pagando]: anche lo scaricamento. Se un
     * giro è già in corso non ne parte un altro. Falso: la rete è caduta a metà, conviene riprovare presto.
     */
    suspend fun cerca(aMano: Boolean, pagando: Boolean = false): Boolean {
        if (!unoAllaVolta.tryLock()) return true
        try {
            return withContext(Dispatchers.IO) { giro(aMano, pagando) }
        } catch (e: CancellationException) {
            _passo.value = Passo.Fermo
            throw e
        } catch (e: Exception) {
            Log.w("Filo", "Il giro degli aggiornamenti si è fermato", e)
            _passo.value = Passo.Fallito(NON_RIESCO)
            return true
        } finally {
            unoAllaVolta.unlock()
        }
    }

    private suspend fun giro(aMano: Boolean, pagando: Boolean): Boolean {
        if (!aMano && aConsumo()) return true
        _passo.value = Passo.Controllo
        val scheda = leggiPubblicata() ?: return fallito(NON_RIESCO)
        file.edit { putLong(CONTROLLATO, adesso()) }
        // Quella pronta non è più quella pubblicata: ritirata, o rifatta. Se ne è uscita una dopo, resta finché l'altra è pronta.
        _pronta.value?.let { if (scheda.versione < it.versione || scheda.versione == it.versione && scheda.sha256 != it.sha256) butta() }
        ricordaNovita(scheda)
        if (scheda.versione <= mio.versione) return true.also { _passo.value = Passo.Ultima }
        if (aMano) chiedi(scheda.versione)
        if (_pronta.value?.versione == scheda.versione) return true.also { _passo.value = Passo.Fermo }
        if (scheda.androidMinimo > Build.VERSION.SDK_INT) return fallito("Filo ${scheda.nome} vuole un Android più recente di quello di questo telefono")
        // Android la rifiuterebbe: scaricarla ogni giorno per buttarla costerebbe solo rete.
        if (scheda.firma !in mio.firme) return sbagliata(scheda, "Filo ${scheda.nome} non ha la stessa firma del Filo che hai. Non l'ho scaricato.")

        val aMeta = File(cartella, "nuova-${scheda.versione}-${scheda.sha256.take(12)}.parte")
        cartella.listFiles()?.filter { it.name.endsWith(".parte") && it != aMeta }?.forEach { it.delete() }
        // Il file, la copia che ne fa Android per installarlo, quella di riserva e un po' d'aria.
        val serve = scheda.dimensione - aMeta.length() + scheda.dimensione + (if (copiaDaFare()) mioApk.length() else 0) + ARIA
        val libero = spazio()
        if (libero < serve) {
            val frase = "Filo ${scheda.nome} non ci sta: servono ${inMega(serve)}, ne hai ${libero / 1_000_000}"
            dillo("spazio.${scheda.versione}", "$frase. Riprovo da solo quando c'è posto.")
            return fallito(frase)
        }
        try {
            if (!scarica(scheda, aMeta, pagando)) return false.also { fallito("Lo scaricamento si è interrotto") }
        } catch (_: DatiMobili) {
            // A chi l'ha chiesto si chiede se pagare; il giro da solo riprova quando torna il Wi-Fi.
            return aMano.also { _passo.value = Passo.SuiDatiMobili(scheda) }
        }
        if (!vero(scheda, aMeta)) {
            aMeta.delete()
            return sbagliata(scheda, "Ho scaricato Filo ${scheda.nome} ma il file non era quello giusto. L'ho buttato, non è stato installato niente.")
        }
        // Senza la copia si perde la strada indietro, ma restare senza aggiornamenti per sempre sarebbe peggio.
        runCatching { conserva() }.onFailure { Log.w("Filo", "La versione di adesso non si copia", it) }
        if (!aMeta.renameTo(apk(scheda))) throw IOException("il file non prende il suo nome")
        _pronta.value?.let { if (it.versione != scheda.versione) apk(it).delete() }
        file.edit { putString(PRONTA, scheda.inTesto()) }
        _pronta.value = scheda
        _passo.value = Passo.Fermo
        return true
    }

    private fun fallito(frase: String): Boolean = true.also { _passo.value = Passo.Fallito(frase) }

    private suspend fun sbagliata(scheda: Scheda, frase: String): Boolean {
        dillo("sbagliata.${scheda.versione}", frase)
        return fallito(frase.removeSuffix("."))
    }

    /** Una volta per versione: il giro si ripete ogni giorno, la frase no. */
    private suspend fun dillo(cosa: String, frase: String) {
        val dette = file.getStringSet(DETTE, null).orEmpty()
        if (cosa in dette || !scrive(frase)) return
        file.edit { putStringSet(DETTE, dette + cosa) }
    }

    /** Falso se il filo non si apre: nella casa di riserva può succedere, e l'aggiornamento deve andare avanti lo stesso. */
    private suspend fun scrive(frase: String): Boolean = try {
        racconta(frase)
        true
    } catch (e: Exception) {
        currentCoroutineContext().ensureActive()
        Log.w("Filo", "Il filo non prende la frase sull'aggiornamento", e)
        false
    }

    private suspend fun leggiPubblicata(): Scheda? = try {
        runInterruptible {
            rete.newCall(Request.Builder().url("$da/$SCHEDA").build()).execute().use { r ->
                if (!r.isSuccessful) return@use null
                val corpo = r.body.source()
                // Oltre questo non è una scheda, e non si legge fino in fondo.
                if (corpo.request(SCHEDA_MASSIMA)) null else Scheda.daTesto(corpo.readUtf8(), ho = mio.versione)
            }
        }
    } catch (_: IOException) {
        currentCoroutineContext().ensureActive()
        null
    }

    /** Tre tentativi, ognuno da dove si era fermato quello prima. Falso se la rete non ce la fa: ciò che è arrivato resta. */
    private suspend fun scarica(scheda: Scheda, aMeta: File, pagando: Boolean): Boolean {
        repeat(3) { volta ->
            try {
                if (volta > 0) delay(attesa)
                return runInterruptible { unTentativo(scheda, aMeta) { if (!pagando && aConsumo()) throw DatiMobili() } }
            } catch (e: IOException) {
                currentCoroutineContext().ensureActive()
                Log.i("Filo", "Lo scaricamento si è interrotto a ${aMeta.length()}", e)
            }
        }
        return false
    }

    /** Non è un guasto della rete: riprovare non serve. */
    private class DatiMobili : Exception()

    /** [siPuo] lancia se adesso ogni byte si paga: la rete può essere cambiata dal tentativo prima, o mentre si aspettava. */
    private fun unTentativo(scheda: Scheda, aMeta: File, siPuo: () -> Unit): Boolean {
        val gia = aMeta.length()
        if (gia >= scheda.dimensione) return true
        siPuo()
        val richiesta = Request.Builder().url("$da/${scheda.file}").apply { if (gia > 0) header("Range", "bytes=$gia-") }.build()
        rete.newCall(richiesta).execute().use { r ->
            siPuo()
            if (r.code == 416) aMeta.delete()
            if (!r.isSuccessful) throw IOException("risposta ${r.code}")
            RandomAccessFile(aMeta, "rw").use { a ->
                a.setLength(if (r.code == 206) gia else 0)
                a.seek(a.length())
                val pezzo = ByteArray(1 shl 16)
                val dalla = r.body.byteStream()
                // Uno di troppo basta a sapere che non è il file giusto: il resto non si scarica.
                while (a.length() <= scheda.dimensione) {
                    val letti = dalla.read(pezzo).takeIf { it >= 0 } ?: break
                    a.write(pezzo, 0, letti)
                    _passo.value = Passo.Scarico((a.length() * 100 / scheda.dimensione).toInt().coerceAtMost(100))
                }
                a.fd.sync()
            }
        }
        return true
    }

    private fun vero(scheda: Scheda, apk: File): Boolean {
        if (apk.length() != scheda.dimensione || apk.impronta() != scheda.sha256) return false
        val dentro = leggi(apk) ?: return false
        return dentro.nome == mio.nome && dentro.versione == scheda.versione.toLong() && dentro.versione > mio.versione && dentro.firme.isNotEmpty() && dentro.firme == mio.firme
    }

    /** Il file da installare, ricontrollato adesso: fra lo scaricamento e il tocco possono passare giorni. */
    suspend fun daInstallare(): File? = withContext(Dispatchers.IO) {
        val scheda = _pronta.value ?: return@withContext null
        apk(scheda).takeIf { vero(scheda, it) } ?: null.also {
            butta()
            sbagliata(scheda, "Il file di Filo ${scheda.nome} non era più quello giusto. L'ho buttato, non è stato installato niente.")
        }
    }

    private fun butta() {
        _pronta.value?.let { apk(it).delete() }
        file.edit { remove(PRONTA) }
        _pronta.value = null
    }

    /** Vero a chi arriva per primo: due tocchi non aprono due conferme. */
    fun preparo(): Boolean {
        val prima = _passo.value
        return prima != Passo.Preparo && _passo.compareAndSet(prima, Passo.Preparo)
    }

    /** La conferma è davanti all'utente, o l'ha chiusa senza dire di sì: la versione resta pronta. */
    fun consegnata() { _passo.compareAndSet(Passo.Preparo, Passo.Fermo) }

    suspend fun nonInstallata(perche: String, rovinata: Boolean = false) {
        val nome = _pronta.value?.nome ?: return consegnata()
        if (rovinata) butta()
        val frase = "Filo $nome non si è installato: $perche"
        _passo.value = Passo.Fallito(frase, installando = !rovinata)
        scrive("$frase. Resta il Filo che avevi, coi tuoi dati.")
    }

    // ── La versione di prima ─────────────────────────────────────────────────

    /** La copia della versione che andava, per la casa di riserva. */
    data class Prima(val versione: Long, val nome: String, val sha256: String, val file: File)

    private val mioApk get() = File(contesto.applicationInfo.sourceDir)

    fun prima(): Prima? = runCatching {
        val (versione, nome, sha256) = file.getString(PRIMA, null)!!.split("|")
        Prima(versione.toLong(), nome, sha256, File(cartella, "prima-$versione.apk")).takeIf { it.file.exists() }
    }.getOrNull()

    /** Quella a cui si può tornare: mentre una nuova aspetta, la copia è ancora della versione di adesso. */
    fun daRimettere(): Prima? = prima()?.takeIf { it.versione < mio.versione }

    private fun copiaDaFare() = funziona() && prima()?.versione != mio.versione

    private fun conserva() {
        // A pezzi vorrebbe dire dal Play Store: un pezzo solo non si installa.
        if (!copiaDaFare() || contesto.applicationInfo.splitSourceDirs?.isNotEmpty() == true) return
        val copia = File(cartella, "prima-${mio.versione}.apk")
        val inArrivo = File(cartella, "prima.parte")
        FileOutputStream(inArrivo).use { a -> mioApk.inputStream().use { it.copyTo(a) }; a.fd.sync() }
        val sha256 = inArrivo.impronta()
        if (!inArrivo.renameTo(copia)) throw IOException("la copia di riserva non prende il suo nome")
        val vecchia = prima()?.file
        file.edit(commit = true) { putString(PRIMA, "${mio.versione}|${mio.versioneScritta}|$sha256") }
        if (vecchia != copia) vecchia?.delete()
    }

    // ── Dopo l'aggiornamento ─────────────────────────────────────────────────

    /** Cosa cambia nella versione installata; nullo finché non si è letta la sua scheda. */
    val novitaDiAdesso: String? get() = file.getString(NOVITA, null)?.split("|", limit = 2)?.takeIf { it[0] == "${mio.versione}" }?.get(1)?.takeIf { it.isNotBlank() }

    /** La prima resta: scritta aggiornando, conta anche le versioni saltate, che la scheda letta dopo non sa più. */
    private fun ricordaNovita(scheda: Scheda) {
        if (scheda.versione.toLong() == mio.versione && novitaDiAdesso == null) file.edit { putString(NOVITA, "${scheda.versione}|${scheda.novita}") }
    }

    /** Chi ha installato il file a mano non ha mai avuto la scheda: si chiede adesso. */
    suspend fun chiediNovita(): String? = novitaDiAdesso ?: withContext(Dispatchers.IO) { leggiPubblicata()?.let(::ricordaNovita) }.let { novitaDiAdesso }

    /** Alla partenza. → se da quella di prima la versione è cambiata: vero una volta sola, quando [detto] dice che è scritto. */
    fun appenaAggiornata(): Boolean {
        file.getString(PRONTA, null)?.let(Scheda::daTesto)?.let(::ricordaNovita)
        if (_pronta.value == null && !unoAllaVolta.isLocked) {
            cartella.listFiles()?.filter { it.name.startsWith("nuova-") && it.name.endsWith(".apk") }?.forEach { it.delete() }
            file.edit { remove(PRONTA) }
        }
        val ultima = file.getLong(VISTA, 0)
        if (ultima == 0L) detto()
        return ultima in 1 until mio.versione
    }

    fun detto() = file.edit { putLong(VISTA, mio.versione) }

    // ── Il ritorno dal permesso ──────────────────────────────────────────────

    /** Dato il permesso, alcuni Android chiudono Filo: chi riparte deve sapere che c'era un'installazione a metà. */
    fun aspettaIlPermesso(si: Boolean) = file.edit(commit = true) { putLong(IN_ATTESA, if (si) adesso() else 0) }

    fun aspettavaIlPermesso() = adesso() - file.getLong(IN_ATTESA, 0) in 0..DIECI_MINUTI

    companion object {
        /** Fisso: da nessun'altra parte arriva un file da installare. Lo riempie `scripts/release-android.mjs`. */
        const val INDIRIZZO = "https://github.com/sathyaram1/Filo/releases/download/android"
        const val SCHEDA = "filo-android.json"
        const val NON_RIESCO = "Non riesco a controllare"
        private const val SCHEDA_MASSIMA = 256L * 1024
        private const val ARIA = 50_000_000L
        private const val DIECI_MINUTI = 10 * 60_000L

        // Nel file: una versione scrive e quella dopo legge, quindi non si cambiano.
        private const val PRONTA = "pronta"
        private const val PRIMA = "prima"
        private const val CONTROLLATO = "controllato"
        private const val DETTE = "dette"
        private const val VISTA = "vista"
        private const val NOVITA = "novita"
        private const val IN_ATTESA = "in_attesa"
        private const val CHIESTA = "chiesta"

        /** Le prove ne mettono uno sul loro server. */
        internal var unico: Motore? = null

        /** Uno per programma: la pagina, il giro di ogni giorno e la casa di riserva guardano lo stesso scaricamento. */
        @Synchronized
        fun di(contesto: Context): Motore {
            val app = contesto.applicationContext
            return unico?.takeIf { it.contesto === app } ?: Motore(app) { app.servizi.filo.aggiungi(CosaNelFilo.Nota(it)) }.also { unico = it }
        }
    }
}

internal fun siInstalla(passo: Passo, pronta: Scheda?) = pronta != null && (passo == Passo.Fermo || passo is Passo.Fallito && passo.installando)

/** Ciò che si legge accanto a «Controlla adesso», e nella casa di riserva. Nullo: ancora niente da dire. */
val Motore.frase get() = combine(passo, pronta, ::fraseDi)

fun fraseDi(passo: Passo, pronta: Scheda?): String? = when (passo) {
    Passo.Fermo -> pronta?.let { "Filo ${it.nome} pronto · Installa" }
    Passo.Controllo -> "Controllo…"
    Passo.Ultima -> "Hai già l'ultima"
    Passo.Preparo -> "Preparo l'installazione…"
    is Passo.Scarico -> "Scarico… ${passo.percento}%"
    is Passo.SuiDatiMobili -> "C'è Filo ${passo.scheda.nome}, ${passo.scheda.peso} · Scarica coi dati mobili"
    is Passo.Fallito -> "${passo.frase} · Riprova"
}
