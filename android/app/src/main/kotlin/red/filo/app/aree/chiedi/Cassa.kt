package red.filo.app.aree.chiedi

import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.TextStyle
import java.util.Locale
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import red.filo.app.comune.archivio.RigaSpesa.Conto
import red.filo.app.comune.archivio.TabellaSpesa
import red.filo.app.comune.archivio.UsoDelModello
import red.filo.app.comune.contratti.Impostazioni

/** Il mese del telefono: il tetto riparte da zero quando cambia il calendario di chi paga. */
internal class Mese(adesso: Long, zona: ZoneId = ZoneId.systemDefault()) {
    private val giorno: ZonedDateTime = Instant.ofEpochMilli(adesso).atZone(zona)
    val inizio: Long = giorno.toLocalDate().withDayOfMonth(1).atStartOfDay(zona).toInstant().toEpochMilli()
    val fine: Long = giorno.toLocalDate().withDayOfMonth(1).plusMonths(1).atStartOfDay(zona).toInstant().toEpochMilli()
    val nome: String = giorno.month.getDisplayName(TextStyle.FULL, Locale.ITALIAN)
    val numero: String = "${giorno.year}-${giorno.monthValue}"
}

/** Lo speso di questo mese. [stimato]: dentro c'è una risposta interrotta, e il numero è circa. */
internal data class Speso(val micro: Long, val stimato: Boolean, val tetto: Int) {
    val scritto get() = (if (stimato) "circa " else "") + dollari(micro)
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

    /** Chi lo guarda può restare aperto per giorni: a mese nuovo riparte da zero da sé. */
    @OptIn(ExperimentalCoroutinesApi::class)
    fun speso(): Flow<Speso> = flow {
        while (true) {
            val mese = mese()
            emit(mese.inizio)
            delay((mese.fine - adesso()).coerceAtLeast(1_000))
        }
    }.flatMapLatest { da ->
        combine(tabella.da(da), tabella.stimate(da), impostazioni.flusso(TETTO)) { micro, stimate, tetto -> Speso(micro, stimate > 0, tetto) }
    }

    suspend fun prenota(modello: ModelloClaude, perche: String, micro: Long): Long? {
        val ora = adesso()
        return tabella.prenota(ora, modello.id, perche, micro, Mese(ora).inizio, impostazioni.leggi(TETTO) * UN_DOLLARO).takeIf { it > 0 }
    }

    suspend fun paga(posto: Long, modello: ModelloClaude, uso: Uso, vero: Boolean) =
        tabella.chiudi(posto, uso.ingresso, uso.uscita, modello.costo(uso), if (vero) Conto.VERO else Conto.STIMATO)

    suspend fun rendi(posto: Long) = tabella.togli(posto)

    suspend fun chiudiQuelleDiPrima() = tabella.chiudiPrenotazioni()

    fun ultimiGiorni(): Flow<List<UsoDelModello>> = tabella.usoDa(adesso() - GIORNI * UN_GIORNO)

    /**
     * Quanto costerebbe al mese, con l'uso vero degli ultimi giorni, se rispondesse sempre [modello]: i prezzi dei modelli
     * stanno fra loro quasi come quelli di ciò che leggono. Niente, finché non c'è una domanda.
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
