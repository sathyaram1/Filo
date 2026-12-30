package red.filo.app.aree.filtro

import android.content.Context
import androidx.core.content.edit
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaFonte
import red.filo.app.comune.archivio.RigaFonte.Genere
import red.filo.app.comune.archivio.RigaFonte.Regola
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Giudizio
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.RIMETTI
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.nelFilo

/** Cosa si può dire di una fonte. [parola]: come lo sceglie il modello. */
enum class Come(val parola: String, val regola: Regola?) {
    SUONA_SEMPRE("suona_sempre", Regola.SEMPRE),
    ZITTA("zitta", Regola.MAI),
    SOLO_SE("solo_se", Regola.SE),
    NORMALE("normale", null),
    NON_FUORI("non_mandare_fuori", Regola.FUORI),
}

val RigaFonte.detta get() = if (genere == Genere.CANALE) "$nome di ${app ?: pacchetto}" else nome

/** Se adesso di suo non suona: per decisione di Filo, o per una regola dell'utente non ancora finita. */
fun RigaFonte.muta(adesso: Long): Boolean {
    val vale = regola.takeIf { scade == null || scade > adesso }
    return if (vale == null) zittitaIl != null else vale == Regola.MAI || vale == Regola.SE
}

private val FINO = DateTimeFormatter.ofPattern("EEEE d MMMM", Locale.ITALIAN)
private val FINO_ORA = DateTimeFormatter.ofPattern("EEEE d MMMM 'alle' H:mm", Locale.ITALIAN)

/** Le decisioni sulle fonti, e le righe del filo che le raccontano. */
class Fonti(private val servizi: Servizi) {
    private val tabella by lazy { servizi.archivio.fonti() }
    private val memoria by lazy { servizi.contesto.getSharedPreferences("filtro", Context.MODE_PRIVATE) }
    private val uno = Mutex()

    /** Filo toglie il suono da sé: solo a una fonte di cui l'utente non ha detto niente, e lo scrive nel filo. */
    suspend fun zittisci(riga: RigaNotifica, perche: String?) = uno.withLock {
        val fonte = fonteDaZittire(riga)
        val prima = tabella.leggi(fonte.chiave)
        if (prima?.zittitaIl != null || prima?.regola != null) return@withLock
        val ora = System.currentTimeMillis()
        tabella.scrivi((prima ?: fonte.riga()).copy(zittitaIl = ora, perche = perche, cambiata = ora))
        annuncia(tabella.leggi(fonte.chiave)!!)
    }

    /** Una riga al giorno: la prima fonte ha «Rimetti» lì, da due in poi si aprono, ognuna col suo. */
    private suspend fun annuncia(nuova: RigaFonte) {
        val oggi = LocalDate.now().toString()
        val evento = memoria.getLong(EVENTO, 0).takeIf { memoria.getString(GIORNO, null) == oggi }?.let { servizi.filo.leggi(it) }
            ?.takeIf { (it.cosa as? CosaNelFilo.Azione)?.testo?.startsWith(HO_TOLTO) == true }
        val quali = (if (evento == null) emptyList() else memoria.getString(QUALI, "")!!.split(",").mapNotNull { it.toLongOrNull()?.let { id -> tabella.leggi(id) } }.filter { it.zittitaIl != null }) + nuova
        val riga = if (quali.size == 1) diUna(nuova) else quali.map { it.detta }.let { nomi ->
            val detti = if (nomi.size <= NOMI) nomi.dropLast(1).joinToString() + " e " + nomi.last() else nomi.take(NOMI).joinToString() + " e altre ${nomi.size - NOMI}"
            val vedi = Seguito("Vedi", FiltroPerche.NOME, JSONObject().put("apri", ZITTITE).put("argomento", oggi).toString(), resta = true)
            CosaNelFilo.Azione("$HO_TOLTO $detti", tocco = vedi, seguiti = listOf(vedi), perche = "Di solito non meritano il suono. I messaggi che contano suonano lo stesso.", soloQui = true)
        }
        val dove = if (evento != null && servizi.filo.aggiorna(evento.id, riga)) evento.id else servizi.filo.aggiungi(riga).id
        memoria.edit { putString(GIORNO, oggi).putLong(EVENTO, dove).putString(QUALI, quali.joinToString(",") { "${it.id}" }) }
    }

    /** «Ho tolto il suono a Calcetto», con ciò che ci si può fare. */
    fun diUna(fonte: RigaFonte, testo: String = "$HO_TOLTO ${fonte.detta}"): CosaNelFilo.Azione {
        fun seguito(nome: String, come: Come) = Seguito(nome, FiltroFonte.NOME, JSONObject().put("id", fonte.id).put("come", come.parola).toString())
        return CosaNelFilo.Azione(
            testo, tocco = Seguito("Vedi", FiltroPerche.NOME, JSONObject().put("apri", DI_UNA).put("argomento", "${fonte.id}").toString(), resta = true),
            seguiti = listOf(seguito(RIMETTI, Come.NORMALE), seguito("Suona sempre", Come.SUONA_SEMPRE), seguito("Non mandarla fuori: suonerà sempre", Come.NON_FUORI)),
            perche = listOfNotNull(fonte.perche?.replaceFirstChar { it.uppercase() }, "I messaggi che contano suonano lo stesso, dopo qualche secondo.").joinToString(". "), soloQui = true,
        )
    }

    /** «Doveva suonare» rimette il suono alla fonte; «Non doveva» glielo toglie, e ciò che conta suona lo stesso. Una regola detta a parole resta. */
    suspend fun corretta(riga: RigaNotifica): Evento? {
        if (riga.riservata != null || riga.coperta) return null
        val fonte = fonteDaZittire(riga)
        val prima = tabella.leggi(fonte.chiave)
        val esito = when (riga.giudizio) {
            Giudizio.DOVEVA_SUONARE -> if (prima?.zittitaIl != null && prima.regola == null) cambia(fonte, Come.NORMALE) else null
            Giudizio.NON_DOVEVA_SUONARE -> if (prima?.regola.let { it == null || it == Regola.RIMESSA } && (prima?.zittitaIl == null || prima.regola != null)) togliIlSuono(fonte, prima) else null
            null -> null
        }
        return esito?.let { scrivi(it) }
    }

    private suspend fun togliIlSuono(fonte: Fonte, prima: RigaFonte?): EsitoAzione.Fatta = uno.withLock {
        val ora = System.currentTimeMillis()
        tabella.scrivi((prima ?: fonte.riga()).copy(zittitaIl = ora, perche = "me l'hai detto tu", regola = null, parole = null, scade = null, cambiata = ora))
        fatta("${fonte.riga().detta} non suona più, tranne i messaggi che contano", fonte, prima)
    }

    suspend fun correggi(fonte: Fonte, regola: Regola): Evento = scrivi(cambia(fonte, Come.entries.first { it.regola == regola }))

    private suspend fun scrivi(esito: EsitoAzione.Fatta) = servizi.filo.aggiungi(esito.nelFilo(FiltroFonte.NOME, null))

    suspend fun cambia(fonte: Fonte, come: Come, parole: String? = null, scade: Long? = null, coda: String = ""): EsitoAzione.Fatta = uno.withLock {
        val prima = tabella.leggi(fonte.chiave)
        val base = (prima ?: fonte.riga()).copy(parole = null, scade = scade, cambiata = System.currentTimeMillis())
        // Rimessa da lui: da sé Filo non le toglie più il suono. Tolto un «suona sempre», torna a decidere.
        val tornaASuonare = prima != null && (prima.zittitaIl != null || prima.regola in setOf(Regola.MAI, Regola.SE, Regola.RIMESSA))
        val nuova = when (come) {
            Come.NORMALE -> base.copy(zittitaIl = null, perche = null, regola = Regola.RIMESSA.takeIf { tornaASuonare }, scade = null)
            Come.SOLO_SE -> base.copy(regola = Regola.SE, parole = parole)
            else -> base.copy(regola = come.regola)
        }
        tabella.scrivi(nuova)
        val chi = nuova.detta
        val fino = scade?.let { " " + finoA(it) }.orEmpty()
        fatta(
            when (come) {
                Come.SUONA_SEMPRE -> "$chi suona sempre$fino"
                Come.ZITTA -> "$chi non suona più$fino"
                Come.SOLO_SE -> "$chi suona solo se $parole$fino"
                Come.NORMALE -> if (tornaASuonare) "$chi torna a suonare" else "Per $chi torno a decidere io"
                Come.NON_FUORI -> "Il testo di $chi non lo mando più fuori, quindi suona sempre$fino"
            } + coda, fonte, prima,
        )
    }

    private fun fatta(frase: String, fonte: Fonte, prima: RigaFonte?): EsitoAzione.Fatta {
        val spento = !servizi.impostazioni.leggi(Filtro.ACCESO)
        return EsitoAzione.Fatta(
            if (spento) "$frase. Vale quando accendi «${Filtro.TITOLO}»" else frase,
            ricevuta = JSONObject().put("chiave", fonte.chiave).put("prima", prima?.inTesto()).toString(), soloQui = true,
        )
    }

    suspend fun annulla(ricevuta: String): Boolean = uno.withLock {
        val r = JSONObject(ricevuta)
        val prima = r.optJSONObject("prima")
        if (prima == null) tabella.togli(r.getString("chiave")) else tabella.scrivi(daTesto(prima).copy(id = tabella.leggi(r.getString("chiave"))?.id ?: 0))
        true
    }

    suspend fun leggi(id: Long): RigaFonte? = tabella.leggi(id)
    suspend fun tutte(): List<RigaFonte> = tabella.tutte().first()

    companion object {
        const val HO_TOLTO = "Ho tolto il suono a"
        const val ZITTITE = "filtro_zittite"
        const val DI_UNA = "filtro_fonte"
        private const val NOMI = 3
        private const val EVENTO = "evento"
        private const val GIORNO = "giorno"
        private const val QUALI = "quali"

        fun finoA(quando: Long): String = Instant.ofEpochMilli(quando).atZone(ZoneId.systemDefault()).let { q ->
            // A mezzanotte finisce il giorno prima.
            if (q.toLocalTime().toSecondOfDay() == 0) "fino a tutto ${FINO.format(q.minusDays(1))}" else "fino a ${FINO_ORA.format(q)}"
        }
    }
}

private fun RigaFonte.inTesto() = JSONObject().put("chiave", chiave).put("genere", genere.name).put("pacchetto", pacchetto).put("app", app).put("nome", nome)
    .put("zittitaIl", zittitaIl).put("perche", perche).put("regola", regola?.name).put("parole", parole).put("scade", scade).put("cambiata", cambiata)

private fun daTesto(o: JSONObject): RigaFonte {
    fun testo(nome: String) = if (o.isNull(nome)) null else o.getString(nome)
    return RigaFonte(
        chiave = o.getString("chiave"), genere = Genere.valueOf(o.getString("genere")), pacchetto = o.getString("pacchetto"), app = testo("app"), nome = o.getString("nome"),
        zittitaIl = testo("zittitaIl")?.toLong(), perche = testo("perche"), regola = testo("regola")?.let(Regola::valueOf), parole = testo("parole"), scade = testo("scade")?.toLong(), cambiata = o.getLong("cambiata"),
    )
}
