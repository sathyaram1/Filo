package red.filo.app.aree.voce

import java.io.IOException
import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import red.filo.app.comune.contratti.Impostazioni

internal sealed interface Trascritto {
    /** [diUnEscluso]: si sa poco dopo il testo, quando il router dice chi ha servito davvero. */
    data class Testo(val testo: String, val diUnEscluso: Deferred<Boolean>) : Trascritto
    data class No(val causa: Causa) : Trascritto
}

/**
 * Da un audio a un testo, dentro la politica sui modelli. Sull'audio il router non guarda la lista degli esclusi: si parte
 * solo se si sa chi può servire il modello e sono tutti ammessi, e dopo si controlla chi ha servito.
 */
internal class Trascrittore(
    private val router: OpenRouter,
    private val impostazioni: Impostazioni,
    private val chiave: () -> String?,
    private val ambito: CoroutineScope,
    private val adesso: () -> Long,
) {
    private class Saputi(val quando: Long, val host: List<OpenRouter.Host>?)

    private val saputi = mutableMapOf<String, Saputi>()
    private val unoAllaVolta = Mutex()

    /** Chi può trascrivere il primo modello, coi nomi veri. Vuoto finché non si è chiesto: chi lo scrive non inventa. */
    val nomi: List<String> get() = impostazioni.leggi(CHI_TRASCRIVE).split('|').filter { it.isNotBlank() }

    /** Si chiede mentre si parla, così alla fine della frase non c'è da aspettare. */
    suspend fun prepara() {
        runCatchingRete { chiServe(MODELLI.first()) }
    }

    private suspend fun runCatchingRete(cosa: suspend () -> Unit) = try { cosa() } catch (_: IOException) { }

    private suspend fun chiServe(modello: String): List<OpenRouter.Host>? = unoAllaVolta.withLock {
        val prima = saputi[modello]
        if (prima != null && adesso() - prima.quando < if (prima.host == null) RIPROVA_FRA else VALE) return@withLock prima.host
        router.chiServe(modello).also { host ->
            saputi[modello] = Saputi(adesso(), host)
            // Col segno in fondo: «Salva i dati» toglie dai testi ciò che è segreto, e un nome da solo sparirebbe da ciò che si è scritto.
            if (modello == MODELLI.first() && host != null) impostazioni.scrivi(CHI_TRASCRIVE, host.map { it.nome }.distinct().joinToString("|", postfix = "|"))
        }
    }

    suspend fun trascrivi(wav: ByteArray): Trascritto {
        val conQuale = chiave() ?: return Trascritto.No(Causa.CHIAVE)
        val fermi = fermi()
        // Se tutti sono fermi è perché hanno servito degli esclusi.
        var perche = Causa.ESCLUSO
        for (modello in MODELLI - fermi) {
            val host = try { chiServe(modello) } catch (_: IOException) { return Trascritto.No(Causa.RETE) }
            val no = when { host == null -> Causa.NON_SO_CHI; host.any { it.escluso } -> Causa.ESCLUSO; else -> null }
            if (no != null) {
                if (perche == Causa.ESCLUSO) perche = no
                continue
            }
            when (val r = router.trascrivi(conQuale, modello, wav)) {
                is Risposta.Testo -> return Trascritto.Testo(r.testo, ambito.async { controlla(conQuale, modello, r) })
                is Risposta.Guasto -> if (r.causa == Causa.NON_RISPONDE) perche = r.causa else return Trascritto.No(r.causa)
            }
        }
        return Trascritto.No(perche)
    }

    /** Vero se ha servito un escluso: quel modello non si usa più. Finché il router non lo sa dire si richiede, poi vale il controllo di prima. */
    private suspend fun controlla(conQuale: String, modello: String, r: Risposta.Testo): Boolean {
        var da = r.da
        var micro = r.micro
        if (r.id != null) for (fra in RICHIEDI) {
            if (da != null && micro != null) break
            delay(fra)
            val servita = router.chiHaServito(conQuale, r.id) ?: continue
            da = da ?: servita.da
            micro = micro ?: servita.micro
        }
        micro?.let(::segna)
        val male = da != null && escluso(da)
        if (male) synchronized(this) { impostazioni.scrivi(MODELLI_FERMI, (fermi() + modello).joinToString("|")) }
        return male
    }

    private fun fermi() = impostazioni.leggi(MODELLI_FERMI).split('|').filter { it.isNotBlank() }.toSet()

    @Synchronized
    private fun segna(micro: Long) {
        impostazioni.scrivi(SPESO, "${mese()}:${(spesi(impostazioni.leggi(SPESO)) ?: 0) + micro}")
    }

    private fun mese() = YearMonth.from(Instant.ofEpochMilli(adesso()).atZone(ZoneId.systemDefault())).toString()

    /** Quanto dice [scritto] di questo mese, in milionesimi di dollaro. Nullo se non si è ancora speso niente. */
    fun spesi(scritto: String): Long? = scritto.substringAfter("${mese()}:", "").toLongOrNull()

    private companion object {
        const val VALE = 60 * 60_000L
        const val RIPROVA_FRA = 15_000L
        val RICHIEDI = listOf(300L, 700L, 1_500L, 3_000L)
    }
}
