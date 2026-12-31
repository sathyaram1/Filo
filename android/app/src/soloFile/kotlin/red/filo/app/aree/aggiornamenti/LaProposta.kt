package red.filo.app.aree.aggiornamenti

import android.content.Context
import android.media.AudioManager
import android.os.Build
import java.util.WeakHashMap
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.transformLatest
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.RIMETTI
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.VoceDiMenu
import kotlinx.coroutines.launch

const val PERCHE_IL_PERMESSO =
    "Android chiederà se Filo può installare app. Serve perché Filo non arriva dal Play Store. Accendi l'interruttore accanto a Filo e torna indietro"

internal fun percheInstallare(scheda: Scheda) = "Filo ${scheda.nome}, ${scheda.peso}. ${scheda.novita.ifBlank { Aggiornamenti.NON_SO }.removeSuffix(".")}.\n\n" +
    "È scaricata e controllata: ha la stessa firma del Filo che hai. La casa sparisce per qualche secondo: se al suo posto vedi quella di prima, premi il tasto casa. I tuoi dati restano."

/** «Filo nuovo pronto · Installa»: quando si dice, e cosa succede toccandola. La stessa strada la fa la pagina di Filo. */
@OptIn(ExperimentalCoroutinesApi::class)
class LaProposta(
    private val servizi: Servizi,
    val motore: Motore = Motore.di(servizi.contesto),
    private val adesso: () -> Long = System::currentTimeMillis,
    private val installa: suspend () -> Unit = { installa(servizi.contesto, motore) },
) : FonteDiProposte {
    /** Al primo «Installa» la riga dice perché serve il permesso, prima che Android lo chieda. */
    private val spiega = MutableStateFlow(false)

    val permesso get() = servizi.permessi.stato(Permesso.INSTALLARE) == StatoPermesso.DATO

    override val proposte: Flow<List<Proposta>> = motore.pronta.flatMapLatest { pronta ->
        if (pronta == null) return@flatMapLatest flowOf(emptyList())
        val siPropone = combine(servizi.impostazioni.flusso(Aggiornamenti.AUTOMATICI), motore.chiesta) { automatici, chiesta -> automatici || chiesta == pronta.versione }
        combine(motore.passo.map(::diInstallazione).distinctUntilChanged(), spiega, siPropone, disturba()) { passo, spiega, siPropone, disturba ->
            when {
                !siPropone || disturba -> emptyList()
                spiega && !permesso -> listOf(ilPermesso())
                else -> listOf(laVersione(pronta, passo))
            }
        }
    }

    /** Dei passi della ricerca la riga non sa niente: quelli si leggono nella pagina di Filo. */
    private fun diInstallazione(passo: Passo) = passo.takeIf { it == Passo.Preparo || it is Passo.Fallito && it.installando }

    private fun laVersione(scheda: Scheda, passo: Passo?): Proposta {
        val chiave = "aggiornamento.${scheda.versione}"
        val testo = passo?.let { fraseDi(it, scheda) } ?: "Filo nuovo pronto · Installa"
        val perche = percheInstallare(scheda)
        return Proposta(
            chiave, tipo = chiave, testo = testo, perche = perche,
            ordine = Proposta.Ordine.AGGIORNAMENTO,
            menu = Menu(testo, perche, listOf(VoceDiMenu("Installa") { servizi.ambito.launch { avanti() } }, maiPiu())),
            alTocco = ::avanti,
        )
    }

    private fun ilPermesso(): Proposta {
        val testo = "$PERCHE_IL_PERMESSO · Apri"
        val perche = "Con questo permesso Filo può aprire la conferma di Android per i suoi aggiornamenti, e non installa niente senza il tuo tocco. " +
            "Si toglie nelle impostazioni del telefono, alla voce «Installa app sconosciute»."
        return Proposta(
            "aggiornamento.permesso", "aggiornamento.permesso", testo, perche, Proposta.Ordine.AGGIORNAMENTO,
            menu = Menu(testo, perche, listOf(maiPiu())),
            alVia = { spiega.value = false },
            alTocco = ::chiediEInstalla,
        )
    }

    private fun maiPiu() = VoceDiMenu("Non dirmelo più") {
        spiega.value = false
        servizi.ambito.launch { spegni() }
    }

    private suspend fun avanti() = if (permesso) installa() else spiega.value = true

    /** Ogni interruttore passa da qui: spento, tace anche una versione cercata a mano prima. */
    fun automatici(accesi: Boolean) {
        servizi.impostazioni.scrivi(Aggiornamenti.AUTOMATICI, accesi)
        if (!accesi) motore.chiedi(null)
    }

    /** Chi li aveva già spenti manda via solo la versione che aveva cercato, e «Rimetti» ridà quella. */
    private suspend fun spegni() {
        val scheda = motore.pronta.value?.takeIf { !servizi.impostazioni.leggi(Aggiornamenti.AUTOMATICI) }
        automatici(false)
        val (frase, prima) = if (scheda == null) AggiornamentiAutomatici.SPENTI to "true" else "Non ti propongo più Filo ${scheda.nome}" to "${scheda.versione}"
        servizi.filo.aggiungi(CosaNelFilo.Azione(frase, Disfa(AggiornamentiAutomatici.NOME, prima, RIMETTI)))
    }

    private suspend fun chiediEInstalla() {
        if (!permesso) {
            motore.aspettaIlPermesso(true)
            servizi.permessi.chiedi(Permesso.INSTALLARE)
            motore.aspettaIlPermesso(false)
        }
        spiega.value = false
        if (permesso) installa()
    }

    /** Android ha chiuso Filo mentre l'utente accendeva l'interruttore: si va avanti da lì. */
    suspend fun riprendi() {
        motore.aspettaIlPermesso(false)
        if (permesso) installa()
    }

    /** «Controlla adesso»: fa ciò che la riga promette in quel momento. */
    suspend fun tocca() {
        val passo = motore.passo.value
        when {
            motore.toccaInstallare -> chiediEInstalla()
            passo is Passo.SuiDatiMobili -> motore.cerca(aMano = true, pagando = true)
            else -> motore.cerca(aMano = true)
        }
        // Anche una versione mandata via: chi controlla a mano la rivuole.
        motore.pronta.value?.let { servizi.archivio.scelte().togliRifiuti("aggiornamento.${it.versione}") }
    }

    // ── Quando non è il momento ──────────────────────────────────────────────

    private fun disturba(): Flow<Boolean> =
        combine(rispostaInCorso(), servizi.bozza.contenuto.map { !it.vuoto }.distinctUntilChanged(), chiamata()) { risposta, frase, chiamata -> risposta || frase || chiamata }.distinctUntilChanged()

    /** Una risposta lasciata a metà da un programma chiuso resta «non finita» per sempre: dopo un po' non conta. */
    private fun rispostaInCorso(): Flow<Boolean> = servizi.filo.flusso(20).transformLatest { eventi ->
        val ultima = eventi.filter { (it.cosa as? CosaNelFilo.Risposta)?.finita == false }.maxOfOrNull { it.quando }
        val manca = if (ultima == null) 0 else ultima + RISPOSTA_ABBANDONATA - adesso()
        emit(manca > 0)
        if (manca > 0) {
            delay(manca)
            emit(false)
        }
    }

    private fun chiamata(): Flow<Boolean> {
        val audio = servizi.contesto.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        fun adesso() = audio.mode in setOf(AudioManager.MODE_RINGTONE, AudioManager.MODE_IN_CALL, AudioManager.MODE_IN_COMMUNICATION)
        // Prima di Android 12 nessuno avvisa: si guarda ogni tanto, e solo mentre una versione aspetta.
        if (Build.VERSION.SDK_INT < 31) return flow { while (true) { emit(adesso()); delay(OGNI_TANTO) } }
        return callbackFlow {
            val ascolto = AudioManager.OnModeChangedListener { trySend(Unit) }
            audio.addOnModeChangedListener(Runnable::run, ascolto)
            trySend(Unit)
            awaitClose { audio.removeOnModeChangedListener(ascolto) }
        }.conflate().map { adesso() }
    }

    companion object {
        private const val RISPOSTA_ABBANDONATA = 10 * 60_000L
        private const val OGNI_TANTO = 15_000L

        private val una = WeakHashMap<Servizi, LaProposta>()

        /** La riga e la pagina di Filo guardano la stessa. */
        fun di(servizi: Servizi): LaProposta = synchronized(una) { una.getOrPut(servizi) { LaProposta(servizi) } }
    }
}
