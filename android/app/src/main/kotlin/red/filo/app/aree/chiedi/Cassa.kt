package red.filo.app.aree.chiedi

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import red.filo.app.comune.Mese
import red.filo.app.comune.UN_DOLLARO
import red.filo.app.comune.archivio.RigaSpesa.Conto
import red.filo.app.comune.archivio.Spesa
import red.filo.app.comune.archivio.TabellaSpesa
import red.filo.app.comune.archivio.UsoDelModello
import red.filo.app.comune.contratti.Impostazioni
import red.filo.app.comune.mesi
import red.filo.app.comune.scritta

/** Lo speso di questo mese. [stimato]: dentro c'è una risposta interrotta, e il numero è circa. */
internal data class Speso(val micro: Long, val stimato: Boolean, val tetto: Int) {
    val scritto get() = Spesa(micro, stimato).scritta
    val suTetto get() = "$scritto di $tetto"

    /** Non ci sta più nemmeno la domanda più economica. Prima il tetto non è speso, anche se una più cara si ferma. */
    val finito get() = tetto * UN_DOLLARO - micro < LA_PIU_ECONOMICA
}

/** Quanto può costare al massimo la prossima chiamata: si prenota prima di partire. */
internal data class Riserva(val massimoUscita: Int, val ricerche: Int = 0) {
    /** Una ricerca costa anche i risultati che il modello poi legge: qui 15.000 token l'una, più di quanti ne arrivano di solito. */
    fun micro(modello: ModelloClaude, ingresso: Long): Long =
        modello.costo(Uso(scritti = ingresso + ricerche * 15_000L, uscita = massimoUscita.toLong(), ricerche = ricerche.toLong()))
}

/** La seconda è per quando manca poco al tetto: una risposta più corta, prima di fermarsi. */
internal val RISERVE = listOf(Riserva(16_000), Riserva(4_000))
internal val RISERVE_PER_CERCARE = listOf(Riserva(4_000, ricerche = 3), Riserva(2_000, ricerche = 1))
private val LA_PIU_ECONOMICA = ModelloClaude.entries.minOf { RISERVE.last().micro(it, ingresso = 0) }

/**
 * Il tetto e il conto. Ogni chiamata prenota prima il massimo che può costare, e alla fine lascia scritto il conto vero:
 * vale per una domanda, per una che aspettava e per qualunque altra area usi il modello.
 */
internal class Cassa(private val tabella: TabellaSpesa, private val impostazioni: Impostazioni, private val adesso: () -> Long) {
    fun mese() = Mese(adesso())

    @OptIn(ExperimentalCoroutinesApi::class)
    fun speso(): Flow<Speso> = mesi(adesso).flatMapLatest { mese ->
        combine(tabella.da(mese.inizio), tabella.stimate(mese.inizio), impostazioni.flusso(TETTO)) { micro, stimate, tetto -> Speso(micro, stimate > 0, tetto) }
    }

    /** [cede]: vedi [red.filo.app.comune.contratti.Richiesta.cede]. */
    suspend fun prenota(modello: ModelloClaude, perche: String, micro: Long, cede: Boolean = false): Long? {
        val ora = adesso()
        val tetto = impostazioni.leggi(TETTO) * UN_DOLLARO
        return tabella.prenota(ora, modello.id, perche, micro, Mese(ora).inizio, if (cede) tetto - tetto / 10 else tetto).takeIf { it > 0 }
    }

    suspend fun paga(posto: Long, modello: ModelloClaude, uso: Uso, vero: Boolean) =
        tabella.chiudi(posto, uso.ingresso, uso.uscita, modello.costo(uso), if (vero) Conto.VERO else Conto.STIMATO)

    suspend fun rendi(posto: Long) = tabella.togli(posto)

    suspend fun chiudiQuelleDiPrima() = tabella.chiudiPrenotazioni()

    fun ultimiGiorni(): Flow<List<UsoDelModello>> = tabella.usoDa(adesso() - GIORNI * UN_GIORNO)

    /** L'ultima risposta pagata, di una domanda, della notte o del filtro: dice che i crediti ci sono. */
    fun ultimaPagata(): Flow<Long> = tabella.ultimaPagata()

    /**
     * Quanto costerebbe al mese, con l'uso vero degli ultimi giorni, se rispondesse sempre [modello]: i prezzi dei modelli
     * stanno fra loro quasi come quelli di ciò che leggono. Niente, finché non c'è una domanda. La notte e il filtro delle
     * notifiche hanno il loro modello e il loro conto, e qui non entrano.
     */
    fun alMese(modello: ModelloClaude, usati: List<UsoDelModello>): Long? {
        val prima = usati.minOfOrNull { it.prima } ?: return null
        val giorni = ((adesso() - prima) / UN_GIORNO + 1).coerceIn(1, GIORNI)
        val micro = usati.sumOf { u -> ModelloClaude.di(u.modello)?.let { u.microdollari * modello.prezzi.uscita / it.prezzi.uscita } ?: 0.0 }
        return (micro * GIORNI / giorni).toLong()
    }

    private companion object {
        const val GIORNI = 30L
        const val UN_GIORNO = 24 * 3_600_000L
    }
}
