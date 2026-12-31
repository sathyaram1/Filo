package red.filo.app.aree.mani

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import red.filo.app.comune.Copertura
import red.filo.app.comune.contratti.Foto

internal const val CHAT = "finta.chat"

internal fun testo(t: String, id: String? = null) = Grezzo("android.widget.TextView", id?.let { "$CHAT:id/$it" }, t)
internal fun titolo(t: String) = Grezzo("android.widget.TextView", "$CHAT:id/titolo", t, segni = setOf(Segno.TITOLO))
internal fun tasto(t: String?, id: String = "tasto", vararg segni: Segno) = Grezzo("android.widget.Button", "$CHAT:id/$id", t, segni = setOf(Segno.TOCCA) + segni)
internal fun campo(suggerimento: String?, scritto: String? = null, id: String = "campo", vararg segni: Segno, lungo: Int = 0) =
    Grezzo("android.widget.EditText", "$CHAT:id/$id", scritto, suggerimento = suggerimento, segni = setOf(Segno.TOCCA, Segno.SCRIVE, Segno.RIGA_SOLA) + segni, lungo = lungo)
internal fun elencoCheScorre(vararg figli: Grezzo) = Grezzo("android.widget.ListView", "$CHAT:id/elenco", segni = setOf(Segno.SCORRE), figli = figli.toList())
internal fun schermata(vararg figli: Grezzo) = Grezzo("android.widget.FrameLayout", fondo = 2000, figli = figli.toList())

/** La chat di quasi tutte le prove: con Giulia, e «arrivo alle 9» già nel campo. */
internal fun chat(scritto: String? = "arrivo alle 9", conChi: String = "Giulia Bruni", ultimo: String = "a che ora?") = schermata(titolo(conChi), elencoCheScorre(testo(ultimo)), campo("Messaggio", scritto, "messaggio"), tasto("Invia", "invia"))

/** Un telefono con dentro ciò che gli si dice. [letture] e [fatti]: cosa gli è stato chiesto davvero. */
internal class TelefonoFinto(var davanti: String = CHAT, var schermata: Grezzo) : Telefono {
    var letture = 0
    var protetta = false
    var tagliato = false
    var lenta = 0L
    var riuscita = Riuscita.SI
    val fatti = mutableListOf<String>()
    var alFare: () -> Unit = {}
    private var ascolta: ((Interruzione) -> Unit)? = null
    val collegato get() = ascolta != null

    fun succede(cosa: Interruzione) = ascolta?.invoke(cosa)
    override fun collega(alSuccedere: (Interruzione) -> Unit) { ascolta = alSuccedere }
    override fun scollega() { ascolta = null }
    override fun davanti() = Davanti(davanti, 1)

    override suspend fun leggi(davanti: Davanti, vivo: () -> Unit): Contenuto {
        letture++
        if (lenta > 0) delay(lenta)
        return if (protetta) Contenuto.Protetto else Contenuto.Aperto(schermata, tagliato)
    }

    override fun fai(elemento: Grezzo, gesto: Gesto): Riuscita {
        fatti += "${gesto::class.simpleName} ${elemento.testo ?: elemento.id}"
        return riuscita.also { alFare(); app?.fai(elemento, gesto) }
    }

    override fun indietro() = fatti.add("Indietro").also { app?.indietro() }
    override fun apri(pacchetto: String): Boolean {
        fatti += "Apri $pacchetto"
        davanti = pacchetto
        app?.apri(pacchetto)
        return true
    }

    /** Un'app che risponde ai gesti: è lì che si guarda com'è andata. */
    var app: AppCheRisponde? = null
    val foto = mutableListOf<Pair<Zona?, List<Zona>>>()
    override suspend fun fotografa(davanti: Davanti, dove: Zona?, coperte: List<Zona>): Foto? {
        foto += dove to coperte
        return Foto(byteArrayOf(1), 100, 100)
    }
}

internal interface AppCheRisponde {
    fun fai(elemento: Grezzo, gesto: Gesto)
    fun indietro() {}
    fun apri(pacchetto: String) {}
}

internal class InsegnaFinta(var siVede: Boolean = true) : Insegna {
    var mostrata = false
    override suspend fun mostra() = siVede.also { mostrata = it }
    override fun togli() { mostrata = false }
}

/** Decide con le regole vere, e tiene le scelte in memoria. */
internal class PortiereFinto(private val regole: Regole, val scelte: MutableMap<String, Scelta> = mutableMapOf(CHAT to Scelta.USA)) : Portiere {
    override fun nome(pacchetto: String) = if (pacchetto == CHAT) "Chat Finta" else pacchetto
    override fun giudizio(pacchetto: String) = regole.giudica(pacchetto, nome(pacchetto), "red.filo.app", false, scelte)
    override fun scegli(pacchetto: String, scelta: Scelta) { scelte[pacchetto] = scelta }
}

/** Il motore vero su un telefono finto, con l'orologio delle prove. */
@OptIn(ExperimentalCoroutinesApi::class)
internal class Scena(private val prova: TestScope, schermata: Grezzo = chat()) {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val copertura = Copertura.da(contesto)
    val regole = Regole.da(contesto, copertura)
    val velo = Velo(copertura)
    val telefono = TelefonoFinto(schermata = schermata)
    val insegna = InsegnaFinta()
    val portiere = PortiereFinto(regole)
    val ambito = CoroutineScope(StandardTestDispatcher(prova.testScheduler) + Job())
    val registri = mutableListOf<Registro>()
    val motore = Motore(telefono, insegna, portiere, regole, velo, ambito, { prova.testScheduler.currentTime }) { registri += it }
    val stato get() = motore.stato.value
    val domanda get() = stato as Stato.Domanda

    fun passano(millis: Long) { prova.advanceTimeBy(millis); prova.runCurrent() }

    /** Fa partire un compito e lo porta avanti fin dove può andare da solo. → dove finisce ciò che dà. */
    fun <T : Any> compito(guida: suspend Compito.() -> T): () -> T? {
        var dato: T? = null
        ambito.launch { dato = motore.compito("Prova", guida = guida) }
        passano(1_800)
        return { dato }
    }

    /** Il sì di una persona che ha letto. */
    fun rispondi(risposta: Any): Boolean {
        passano(Motore.SVELTO)
        return motore.rispondi(stato, risposta).also { passano(1_800) }
    }
}

internal suspend fun Compito.elemento(nome: String): Elemento = leggi().schermo!!.elementi.first { it.nome == nome }

@OptIn(ExperimentalCoroutinesApi::class)
internal fun scena(schermata: Grezzo = chat(), prova: suspend Scena.() -> Unit) = runTest {
    val s = Scena(this, schermata)
    try { s.prova() } finally { s.ambito.cancel() }
}
