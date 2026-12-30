package red.filo.app.aree.impegni

import android.content.Context
import android.util.Log
import androidx.core.content.edit
import java.time.ZoneId
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.onEach
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.codiceDellaBusta
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.tornaLaRete

internal const val UN_ORA = 3_600_000L
internal const val UN_GIORNO = 24 * UN_ORA

/**
 * Porta all'agenda gli impegni dei messaggi nuovi. Al modello vanno solo le notifiche che ci vanno già per il filtro, e solo a
 * filtro acceso: è lo stesso sì dell'utente. [attesa]: quanto basta perché il filtro abbia deciso.
 */
internal class Raccolta(private val servizi: Servizi, private val agenda: Agenda, private val rifiuti: Rifiuti, private val adesso: () -> Long, private val attesa: Long = 25_000, private val ancora: Long = 60_000) {
    private val notifiche get() = servizi.archivio.notifiche()
    private val ricordo = servizi.contesto.getSharedPreferences("impegni", Context.MODE_PRIVATE)
    private var finoA: Long
        get() = ricordo.getLong(FINO_A, 0)
        set(id) = ricordo.edit { putLong(FINO_A, id) }

    suspend fun ascolta() {
        val ultima = notifiche.ultime(1).map { it.firstOrNull()?.id ?: 0 }.distinctUntilChanged()
        // Ciò che c'era prima di Filo impegni resta com'è: si parte da adesso.
        if (!ricordo.contains(FINO_A)) finoA = ultima.first()
        merge(ultima.onEach(::segnaIlFuso), tornaLaRete(servizi.contesto), servizi.impostazioni.flusso(Impegni.MESSAGGI)).conflate().collect {
            delay(attesa)
            try {
                leggi()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                // Solo il tipo: il messaggio dell'errore può contenere quello di una notifica.
                Log.w("Filo", "Impegni: ${e.javaClass.simpleName}")
            }
        }
    }

    /** Una notifica che il modello non sa leggere non ferma per sempre quelle dopo: al terzo guasto si passa oltre. */
    suspend fun leggi() {
        var guasti = 0
        while (true) {
            val pagina = notifiche.pagina(finoA, PAGINA).ifEmpty { return }
            val buone = if (acceso()) pagina.filter(::siLegge) else emptyList()
            val errore = buone.firstOrNull()?.let { chiedi(it) }
            if (errore != null && errore != ErroreModello.ALTRO) return
            if (errore != null && ++guasti < 3) { delay(ancora * guasti); continue }
            guasti = 0
            finoA = if (buone.size > 1) buone.first().id else pagina.last().id
        }
    }

    private fun acceso() = servizi.impostazioni.leggi(Impegni.MESSAGGI) && servizi.aree.filtro?.riguarda("") == true

    private fun siLegge(r: RigaNotifica) = r.quando > adesso() - UN_GIORNO && !r.coperta && r.riservata == null && !r.nascosta && !r.testo.isNullOrBlank() &&
        r.esito != Esito.DA_PARTE && r.pacchetto != servizi.contesto.packageName && servizi.aree.filtro?.siPuoChiedere(r) == true

    private suspend fun chiedi(riga: RigaNotifica): ErroreModello? {
        val r = servizi.aree.registroNotifiche?.comeSono(listOf(riga.id))?.firstOrNull(::siLegge)
        if (r == null || !acceso()) return null
        val aperti = agenda.dellaChat(chatDi(r))
        // Spente le proposte, un messaggio serve solo a spostare o disdire un promemoria già messo: leggere gli altri costerebbe e basta.
        val spenti = rifiuti.spenti.first()
        if (Rifiuti.PROMEMORIA in spenti && Rifiuti.STRADA in spenti && aperti.none { it.suona != null }) return null
        val prima = notifiche.ultimeDi(r.pacchetto, VICINE).filter { it.id < r.id && it.quando <= r.quando && chatDi(it) == chatDi(r) && siLegge(it) }
        val voce = DaLeggere(r, r.quando.locale(fusoDi(r.id)), prima.take(CONTESTO).reversed(), aperti)
        val testo = StringBuilder()
        var errore: ErroreModello? = null
        servizi.modello.chiedi(richiesta(voce, servizi.impostazioni.leggi(Impegni.MODELLO), codiceDellaBusta(servizi.impostazioni, "impegni"))).collect { pezzo ->
            when (pezzo) {
                is Pezzo.Testo -> testo.append(pezzo.testo)
                is Pezzo.Errore -> errore = pezzo.causa
                else -> Unit
            }
        }
        errore?.let { return it }
        agenda.accogli(voce, leggiImpegni(testo.toString()) ?: return ErroreModello.ALTRO)
        return null
    }

    // «Domani alle 9» vale nel fuso di quando è arrivato, e senza rete lo si può leggere dopo un volo.

    private fun fusi() = ricordo.getString(FUSI, "").orEmpty().lines().mapNotNull { r -> r.split(" ").takeIf { it.size == 2 }?.let { it[0].toLong() to it[1] } }

    private fun segnaIlFuso(id: Long) {
        val qui = ZoneId.systemDefault().id
        val prima = fusi()
        if (prima.lastOrNull()?.second != qui) ricordo.edit { putString(FUSI, (prima + (id to qui)).takeLast(5).joinToString("\n") { "${it.first} ${it.second}" }) }
    }

    private fun fusoDi(id: Long): ZoneId = fusi().lastOrNull { it.first <= id }?.let { runCatching { ZoneId.of(it.second) }.getOrNull() } ?: ZoneId.systemDefault()

    private companion object {
        const val FINO_A = "letti_fino_a"
        const val FUSI = "fusi"
        const val PAGINA = 100
        const val VICINE = 60
        const val CONTESTO = 3
    }
}

/** Da quale conversazione viene: uno spostamento vale solo da lì. Senza a capo: ne separa una dall'altra. */
internal fun chatDi(r: RigaNotifica) = "${r.pacchetto}|${r.conversazione ?: r.mittente ?: r.titolo ?: r.chiave}".replace('\n', ' ')
