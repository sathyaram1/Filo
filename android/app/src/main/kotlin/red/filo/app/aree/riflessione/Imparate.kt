package red.filo.app.aree.riflessione

import java.time.LocalDate
import java.time.ZoneId
import kotlinx.coroutines.flow.first
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaImparata
import red.filo.app.comune.archivio.RigaImparata.Con
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.Seguito

// Ciò che si è imparato: come si dice, come si annulla e come si rimette. Lo usano la riga del mattino, i due elenchi e le azioni.

/** Come si legge una cosa sola. Annullata, dice cosa succede adesso se la parola trovava già. */
internal val RigaImparata.frase: String
    get() = when {
        suona != null -> testo
        pesoPrima == null -> "«$testo» ora trova $nome"
        annullata -> "«$testo» trova $nome come prima"
        else -> "«$testo» ora trova prima $nome"
    }

/**
 * Annulla o rimette. Una parola torna com'era la notte prima; quella uguale scelta dall'utente è un'altra riga della tabella, e
 * non si tocca. [con]: se il gesto è su una cosa sola, su tutta un'app o su tutta la notte.
 */
internal suspend fun Servizi.annulla(righe: List<RigaImparata>, annullata: Boolean, con: Con = Con.DA_SOLA) {
    val cambiano = righe.filter { it.annullata != annullata }
    if (cambiano.isEmpty()) return
    for (r in cambiano.filter { it.suona == null }) {
        val peso = if (annullata) r.pesoPrima else r.peso
        if (peso == null) ricerca.dimentica(r.fonte, r.chiave, r.testo) else ricerca.impara(r.fonte, r.chiave, Parola(r.testo, Origine.MODELLO, peso))
    }
    archivio.riflessione().scrivi(cambiano.map { it.copy(annullata = annullata, annullataCon = con) })
    val argomenti = Argomento.tutti(contesto)
    cambiano.map { it.notte }.distinct().forEach { aggiornaLaRiga(it, argomenti) }
}

/** Ciò che torna rimettendo tutta un'app, o tutta la notte: non ciò che si era tolto a parte, salvo che non ci sia altro. */
internal fun List<RigaImparata>.daRimettere(con: Con) = filter { it.annullata }.let { a -> a.filter { it.annullataCon >= con }.ifEmpty { a } }

/** Una parola che trovava già prima della notte: annullata torna com'era, e così se ne va del tutto. */
internal suspend fun Servizi.dimentica(riga: RigaImparata) {
    ricerca.dimentica(riga.fonte, riga.chiave, riga.testo, Origine.MODELLO)
    archivio.riflessione().scrivi(listOf(riga.copy(pesoPrima = null, annullata = true, annullataCon = Con.DA_SOLA)))
}

/** La riga del mattino com'è adesso. Senza niente di imparato non nasce; tolta dal filo, non torna. */
internal suspend fun Servizi.aggiornaLaRiga(giorno: String, argomenti: List<Argomento>) {
    val tabella = archivio.riflessione()
    val notte = tabella.notte(giorno) ?: return
    val righe = tabella.diNotte(giorno).first().ifEmpty { return }
    val riga = rigaDelMattino(giorno, righe, argomenti)
    if (notte.evento == null) tabella.scrivi(notte.copy(evento = filo.aggiungi(riga).id)) else filo.aggiorna(notte.evento, riga)
}

internal fun rigaDelMattino(giorno: String, righe: List<RigaImparata>, argomenti: List<Argomento>): CosaNelFilo.Azione {
    val restano = righe.filterNot { it.annullata }
    fun seguito(testo: String, azione: String, vararg con: Pair<String, Any>) = Seguito(testo, azione, JSONObject(mapOf(*con)).toString(), resta = true)
    val vedi = seguito("Vedi", COSE_IMPARATE, NOTTE to giorno)
    val suoi = argomenti.filter { a -> righe.any { it.argomento == a.nome } }
    return CosaNelFilo.Azione(
        if (restano.isEmpty()) "Stanotte avevo imparato ${righe.inBreve()}. Hai annullato tutto" else "Stanotte ho imparato ${restano.inBreve()}",
        tocco = vedi,
        seguiti = listOf(
            vedi,
            if (restano.isEmpty()) seguito("Rimetti tutto", ANNULLA_IMPARATE, NOTTE to giorno, "rimetti" to true) else seguito("Annulla tutto", ANNULLA_IMPARATE, NOTTE to giorno),
            seguito("Perché", COSE_IMPARATE, NOTTE to giorno, "perche" to true),
        ) + suoi.map { seguito(if (suoi.size == 1) NON_FARLO_PIU else it.smetti, IMPARA_DI_NOTTE, "acceso" to false, "argomento" to it.nome, NEL_FILO to true) },
    )
}

/** «3 parole che cercavi, con che parole cercare 140 app, fra cui Chat e Banca, e 2 cose sulle notifiche». */
private fun List<RigaImparata>.inBreve(): String {
    val cercate = filter { it.cercata != null }.map { it.testo }.distinct().size
    val app = filter { it.cercata == null && it.suona == null }.distinctBy { it.fonte to it.chiave }.map { it.nome }
    val notifiche = count { it.suona != null }
    val pezzi = listOfNotNull(
        when (cercate) { 0 -> null; 1 -> "una parola che cercavi"; else -> "$cercate parole che cercavi" },
        when {
            app.isEmpty() -> null
            app.size <= 2 -> "con che parole cercare ${app.joinToString(" e ")}"
            else -> "con che parole cercare ${app.size} app, fra cui ${app[0]} e ${app[1]}"
        },
        when (notifiche) { 0 -> null; 1 -> "una cosa sulle notifiche"; else -> "$notifiche cose sulle notifiche" },
    )
    return if (pezzi.size < 2) pezzi.joinToString() else pezzi.dropLast(1).joinToString() + (if (app.size > 2) ", e " else " e ") + pezzi.last()
}

/** Quanto è costata una notte: ciò che si è speso quel giorno, perché di giorno non si lavora. */
internal fun Servizi.spesaDellaNotte(giorno: String, zona: ZoneId = ZoneId.systemDefault()) = LocalDate.parse(giorno).let {
    archivio.riflessione().speso(it.atStartOfDay(zona).toInstant().toEpochMilli(), it.plusDays(1).atStartOfDay(zona).toInstant().toEpochMilli() - 1)
}

internal const val NON_FARLO_PIU = "Non farlo più"

// Fra gli argomenti di un'azione: li scrive la riga del mattino, e il modello non li conosce.
internal const val NOTTE = "_notte"
internal const val NEL_FILO = "_nel_filo"
