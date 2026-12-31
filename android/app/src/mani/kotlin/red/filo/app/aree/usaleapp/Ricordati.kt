package red.filo.app.aree.usaleapp

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.painter.ColorPainter
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Bozza
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.Icone
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Mossa
import red.filo.app.comune.contratti.RigaInPiu
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.normalizza

/** Un compito riuscito. [strada]: i passi, senza i dati letti. [riga]: quella che dice com'è finito. [cambi]: vedi `CompitoApp.Richiesto`. */
internal data class Ricordato(
    val evento: Long, val riga: Long, val parole: String, val compito: String, val app: String, val nome: String, val strada: List<String>, val puliti: Boolean, val quando: Long,
    val cambi: CompitoApp.Cambi = CompitoApp.Cambi(),
    /** L'utente non vuole che glielo si proponga: a parole si rifà lo stesso. */
    val taciuto: Boolean = false,
)

/** Gli ultimi compiti riusciti, per «rifallo». Hanno dentro parole dell'utente: non escono coi dati. */
internal class Ricordati(private val servizi: Servizi, private val adesso: () -> Long) {
    /** Dal più vecchio. */
    @Synchronized
    fun tutti(): List<Ricordato> = runCatching {
        val a = JSONArray(servizi.impostazioni.leggi(UsaLeApp.RICORDATI).ifEmpty { "[]" })
        (0 until a.length()).map { i ->
            val o = a.getJSONObject(i)
            val s = o.getJSONArray("strada")
            Ricordato(o.getLong("evento"), o.getLong("riga"), o.getString("parole"), o.getString("compito"), o.getString("app"), o.getString("nome"), (0 until s.length()).map(s::getString), o.getBoolean("puliti"), o.getLong("quando"), UsaApp.cambi(o), o.optBoolean("taciuto"))
        }
    }.getOrDefault(emptyList())

    @Synchronized
    private fun scrivi(quali: List<Ricordato>) {
        val a = JSONArray(
            quali.map { r ->
                JSONObject().put("evento", r.evento).put("riga", r.riga).put("parole", r.parole).put("compito", r.compito).put("app", r.app).put("nome", r.nome)
                    .put("strada", JSONArray(r.strada)).put("puliti", r.puliti).put("quando", r.quando).put("taciuto", r.taciuto).also { UsaApp.cambi(r.cambi, it) }
            },
        )
        servizi.impostazioni.scrivi(UsaLeApp.RICORDATI, a.toString())
    }

    /** Lo stesso, rifatto, prende il posto di quello di prima. */
    @Synchronized
    fun aggiungi(r: Ricordato) {
        val uguale = tutti().find { it.app == r.app && normalizza(it.compito) == normalizza(r.compito) && normalizza(it.cambi.novita) == normalizza(r.cambi.novita) }
        scrivi((tutti() - setOfNotNull(uguale) + r.copy(taciuto = uguale?.taciuto == true)).takeLast(QUANTI))
    }

    @Synchronized
    fun togli(evento: Long) = scrivi(tutti().filter { it.evento != evento })

    @Synchronized
    fun taci(evento: Long) = scrivi(tutti().map { if (it.evento == evento) it.copy(taciuto = true) else it })

    /** Quelli a cui somiglia ciò che si sta scrivendo: ogni parola lunga comincia una delle sue. Dal più recente. */
    fun simili(testo: String): List<Ricordato> {
        val scritte = normalizza(testo).split(' ').filter { it.length >= 3 }.ifEmpty { return emptyList() }
        return tutti().filter { r -> !r.taciuto && (" " + normalizza("rifai rifallo ${r.parole} ${r.cambi.parole} ${r.cambi.novita} ${r.nome}")).let { sue -> scritte.all { " $it" in sue } } }.asReversed().take(PROPOSTI)
    }

    private companion object {
        const val QUANTI = 30
        const val PROPOSTI = 2
    }
}

/** «Rifai: …», fra i risultati, quando ciò che si scrive somiglia a un compito riuscito. */
internal class DaRifare(private val servizi: Servizi, private val compiti: () -> Compiti) : FonteDiRicerca {
    override val nome = "usaleapp"
    override suspend fun aggiorna(tabella: TabellaDiRicerca) = Unit

    override fun mosse(contenuto: Bozza.Contenuto): List<Mossa> {
        if (contenuto.testo.isBlank() || contenuto.testo.length > FRASE || contenuto.allegati.isNotEmpty()) return emptyList()
        val c = compiti()
        if (!c.guide.accese.value) return emptyList()
        return c.ricordati.simili(contenuto.testo).map { r ->
            val zitto = VoceDiMenu("Non mostrarlo più") { c.ricordati.taci(r.evento); servizi.aree.risultati?.fuoco(true) }
            // Ciò che cambia sta davanti: in fondo a una riga lunga non si leggerebbe, e due proposte sembrerebbero uguali.
            val cosa = listOf(r.cambi.novita, r.parole).filter { it.isNotBlank() }
            Mossa(
                RigaInPiu("Rifai: ${cosa.joinToString(" · ") { it.lines().first() }}", r.nome, Menu("Rifai: ${cosa.joinToString("\n")}", "Uso ${r.nome} come l'ultima volta. I sì te li richiedo tutti.", listOf(zitto)), icona = { Icone.immagine(servizi.app.tutte.value?.find { it.pacchetto == r.app }?.icona) ?: ColorPainter(Color.Transparent) }) {
                    servizi.bozza.prendiTutto()
                    c.annuncia(c.daRifare(r, "", "", puliti = true))?.let { servizi.navigazione.apri(Navigazione.FILO, "$it") }
                },
            )
        }
    }

    private companion object {
        const val FRASE = 200
    }
}
