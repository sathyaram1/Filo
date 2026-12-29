package red.filo.app.aree.chiedi

import android.content.Context
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import java.io.File
import java.io.IOException
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.job
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import org.junit.Assert.fail
import org.robolectric.Shadows.shadowOf
import red.filo.app.ServiziVeri
import red.filo.app.aree.condividere.ArgomentiVeri
import red.filo.app.aree.condividere.FotoPronta
import red.filo.app.aree.condividere.IMPOSTAZIONI_DEGLI_ARGOMENTI
import red.filo.app.aree.condividere.Officina
import red.filo.app.comune.Area
import red.filo.app.comune.Cifra
import red.filo.app.comune.Intesa
import red.filo.app.comune.Servizi
import red.filo.app.comune.Telefono
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.LimitiDelModello
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.comune.contratti.chi
import red.filo.app.finti.AccessoFinto

/** Tiene il conto di quante volte è stata fatta davvero. [muore]: Android chiude l'app mentre la fa, e nessuno sa com'è finita. */
internal class AzioneContata(
    override val nome: String, override val costo: Costo, private val quando: Long? = null, override val soloSubito: Boolean = false, private val muore: Boolean = false,
) : Azione {
    val fatte = CopyOnWriteArrayList<JSONObject>()
    override val descrizione = "Fa $nome"
    override val parametri = listOf(Parametro("a", "A chi"), Parametro("testo", "Il testo", obbligatorio = false))
    override fun momento(argomenti: JSONObject) = quando
    override fun cosaSuccede(argomenti: JSONObject) = "$nome per ${argomenti.optString("a")}?" + argomenti.optString("testo").let { if (it.isEmpty()) "" else "\nIl testo: $it" }
    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        fatte += argomenti
        if (muore) throw CancellationException("l'app si è chiusa")
        return EsitoAzione.Fatta("Fatto: $nome", ricevuta = "1")
    }
}

/** Sul computer le foto e i PDF non si aprono: le pagine sono quelle scritte dopo «%PDF-», e una foto è sempre rovinata. */
private object OfficinaDelBanco : Officina {
    override fun foto(da: File, a: File, limiti: LimitiDelModello): FotoPronta = throw IOException("rovinata")
    override fun aPezzi(foto: File, limiti: LimitiDelModello, dove: (IntRange) -> File) = listOf(foto)
    override fun pagine(pdf: File) = pdf.readText().removePrefix("%PDF-").substringBefore(' ').toIntOrNull() ?: throw IOException("rovinato")
    override fun ridisegna(da: File, pagine: IntRange?, a: File, fatte: (Int) -> Unit) = a.writeText("%PDF- solo $pagine")
}

private object ArgomentiDelBanco : Area {
    override val nome = "condividere"
    override val impostazioni = IMPOSTAZIONI_DEGLI_ARGOMENTI
    override fun argomenti(servizi: Servizi) = ArgomentiVeri(servizi, OfficinaDelBanco)
    override fun avvia(servizi: Servizi) = (servizi.argomenti as ArgomentiVeri).avvia()
}

/** Un telefono di prova: i servizi e l'archivio sono quelli veri, e si spegne e si riaccende senza perdere i dati. */
internal class Banco(vararg val azioni: Azione) : AutoCloseable {
    val contesto: Context = ApplicationProvider.getApplicationContext()
    val server = ServerFinto()

    @Volatile var ora: Long = LocalDateTime.of(2026, 12, 14, 10, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
    val davanti = MutableStateFlow(true)
    val rete = MutableSharedFlow<Unit>()
    val avvisi = CopyOnWriteArrayList<Pair<Long, String>>()
    val detti = CopyOnWriteArrayList<String>()
    val pagine = CopyOnWriteArrayList<String>()
    val cercate = CopyOnWriteArrayList<String>()
    val dormite = CopyOnWriteArrayList<Long>()
    @Volatile var copiato: String? = null
    @Volatile var sveglie = 0

    /** Le frasi che si capiscono senza modello. */
    val capite = mutableMapOf<String, Intesa>()
    lateinit var servizi: ServiziVeri
        private set

    /** Le aree che servono solo a qualche prova: valgono dalla prossima [accendi]. */
    var inPiu = emptyList<Area>()

    private val attrezzi: (Servizi) -> Attrezzi = {
        Attrezzi(
            anthropic = server.anthropic,
            openRouter = server.openRouter,
            cifra = object : Cifra {
                override fun chiudi(testo: String) = "chiusa:" + testo.reversed()
                override fun apri(chiuso: String) = chiuso.takeIf { it.startsWith("chiusa:") }?.removePrefix("chiusa:")?.reversed()
            },
            tornaLaRete = rete,
            sveglia = { sveglie++ },
            avvisi = object : Avvisi {
                override fun risposta(evento: Long, testo: String) { avvisi += evento to testo }
                override fun togliTutti() = avvisi.clear()
            },
            davanti = davanti,
            telefono = object : Telefono {
                override suspend fun copiato() = this@Banco.copiato
                override fun apriPagina(indirizzo: String) { pagine += indirizzo }
                override fun cercaSulWeb(parole: String) { cercate += parole }
                override suspend fun dici(testo: String) { detti += testo }
            },
            adesso = { ora },
            dormi = { dormite += it },
        )
    }

    init {
        // Un caso può aprire più banchi di fila: ognuno è un telefono nuovo.
        contesto.deleteDatabase("filo.db")
        for (file in listOf("impostazioni", "bozza")) contesto.getSharedPreferences(file, Context.MODE_PRIVATE).edit().clear().commit()
        accendi()
        servizi.impostazioni.scrivi(CHIAVE, "chiusa:" + ServerFinto.BUONA.reversed())
    }

    fun accendi() {
        val altra = object : Area {
            override val nome = "azioni"
            override fun azioni(servizi: Servizi) = this@Banco.azioni.toList()
            override suspend fun capisci(servizi: Servizi, frase: String) = capite[frase]
        }
        servizi = ServiziVeri(contesto, listOf(AreaChiedi(attrezzi), altra, ArgomentiDelBanco) + inPiu).also { it.aree.avvia() }
    }

    /** Un amico: nessuna chiave sua, e il posto com'è in [stato]. */
    fun colPosto(stato: StatoDelPosto): AccessoFinto {
        val posto = AccessoFinto(stato, ServerFinto.DEL_POSTO)
        servizi.impostazioni.azzera(CHIAVE)
        inPiu = inPiu + object : Area {
            override val nome = "ingresso"
            override fun accesso(servizi: Servizi) = posto
        }
        spegni()
        accendi()
        return posto
    }

    /** Come quando Android chiude l'app: ciò che era a metà si ferma dov'è. */
    fun spegni() = runBlocking {
        servizi.ambito.coroutineContext.job.cancel()
        girando { servizi.ambito.coroutineContext.job.children.forEach { it.join() } }
        servizi.archivio.close()
    }

    override fun close() {
        spegni()
        server.close()
    }

    /** Internet torna, senza che nessuno tocchi niente. */
    suspend fun tornaLaRete() {
        server.rete = true
        aspetta("che Filo ascolti la rete") { rete.subscriptionCount.value > 0 }
        rete.emit(Unit)
    }

    val domande get() = servizi.domandeAFilo
    suspend fun filo() = servizi.filo.flusso(500).first()
    suspend fun cose() = filo().map { it.cosa }
    suspend fun risposta() = cose().filterIsInstance<CosaNelFilo.Risposta>().lastOrNull()?.testo
    suspend fun aperte() = servizi.archivio.frasi().tutte().first()

    /** Ciò che si legge sotto l'ultimo messaggio che ha qualcosa sotto. */
    suspend fun sotto(): SottoIlMessaggio? = domande.stati.first().toSortedMap().values.lastOrNull()
    suspend fun speso() = domande.cassa.speso().first().micro
    suspend fun proposte() = domande.proposte.proposte.first()

    fun chiedi(testo: String, vararg allegati: Allegato) {
        servizi.bozza.scrivi(testo)
        allegati.forEach(servizi.bozza::allega)
        if (allegati.any { it is Allegato.File || it is Allegato.Immagine }) runBlocking {
            aspetta("la copia nella barra") { servizi.bozza.contenuto.value.allegati.all { it is Allegato.Testo || it is Allegato.Link || argomenti.nostra(it.chi) } }
            girando { argomenti.finiteLeCopie() }
        }
        invio()
    }

    val argomenti get() = servizi.argomenti as ArgomentiVeri

    /** Un altro telefono, vuoto: resta solo ciò che si è salvato altrove. */
    fun cambiaTelefono() {
        spegni()
        contesto.deleteDatabase("filo.db")
        accendi()
    }

    /** Come fa chi ha la barra: la svuota, e ciò che c'era lo dà a chi manda le domande. */
    fun invio() = servizi.bozza.prendi().let { runBlocking { servizi.aree.domande!!.manda(it) } }

    suspend fun aspetta(cosa: String, vero: suspend () -> Boolean) {
        // Un'impostazione scritta da un altro filo d'esecuzione avvisa su quello principale, che qui gira solo se glielo si dice.
        withTimeoutOrNull(15_000) { while (!vero()) { shadowOf(Looper.getMainLooper()).idle(); delay(10) } } ?: fail("Aspettavo: $cosa. Nel filo: ${cose()}. Sotto: ${sotto()?.testo}. Aperte: ${aperte()}")
    }

    /** Aspetta un lavoro che può aver bisogno del filo principale: tenuto fermo, non finirebbe mai. */
    private suspend fun girando(lavoro: suspend () -> Unit) = coroutineScope {
        val fatto = launch { lavoro() }
        while (fatto.isActive) { shadowOf(Looper.getMainLooper()).idle(); delay(10) }
    }

    /** Nessuna domanda gira: hanno finito, o sono ferme. */
    suspend fun fermo() = aspetta("che nessuna domanda giri") { delay(20); domande.motore.vive.value.isEmpty() }

    suspend fun chiediEAspetta(testo: String, vararg allegati: Allegato) {
        chiedi(testo, *allegati)
        aspetta("che la domanda sia salva") { cose().any { it is CosaNelFilo.Domanda && it.testo == testo } }
        fermo()
    }

    /** Un tocco dato dopo aver letto. */
    suspend fun tocca(voce: String) {
        ora += 5_000
        val s = sotto()!!
        (s.risposte.find { it.testo == voce }?.alTocco ?: s.alTocco!!)()
        delay(50)
        fermo()
    }
}

internal fun conBanco(vararg azioni: Azione, prova: suspend Banco.() -> Unit) = Banco(*azioni).use { runBlocking { it.prova() } }
