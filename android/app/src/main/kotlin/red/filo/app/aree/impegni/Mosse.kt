package red.filo.app.aree.impegni

import android.content.Context
import android.content.Intent
import java.time.LocalTime
import java.time.ZoneId
import kotlinx.coroutines.flow.MutableStateFlow
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaImpegno
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.esegui
import red.filo.app.comune.inOre
import red.filo.app.comune.versoLeMappe

// Cosa si può fare di un impegno, da dovunque lo si tocchi: la riga della casa, il filo, la chat, la notifica.

/** Il gesto dietro una parola del filo: sta scritto lì, e non si cambia più. */
internal enum class Fai { RICORDA, SPOSTA, TOGLI, ALLE, OROLOGIO, ANTICIPI, MINUTI, SERA, FRA_POCO, VIA, APRI, PORTAMI }

internal const val CHIAVE = "_chiave"
internal const val FAI = "_fai"
internal const val QUANTO = "_quanto"
internal const val VISTA = "_vista"

private fun RigaImpegno.seguito(testo: String, fai: Fai, quanto: String? = null) = Seguito(
    testo, CambiaPromemoria.NOME,
    JSONObject().put(CHIAVE, chiave).put(FAI, fai.name).put(VISTA, nuovo ?: quando).apply { quanto?.let { put(QUANTO, it) } }.toString(), resta = true,
)

/** «Ti ricordo Ritiro alle 16:00, è alle 16:30, via Verdi 8». */
internal fun ricordo(r: RigaImpegno, adesso: Long, esatte: Boolean = true): String {
    val suona = r.suona ?: r.quando
    val dopo = when {
        suona == r.quando -> ""
        suona.locale().toLocalDate() == r.quando.locale().toLocalDate() -> quandoDetto(r.quando, r.quando)
        else -> quandoDetto(r.quando, adesso)
    }
    return "Ti ricordo ${r.cosa} ${quandoDetto(suona, adesso)}" + (if (dopo.isEmpty()) "" else ", ${if (suona > r.quando) "era" else "è"} $dopo") + r.luogo?.let { ", $it" }.orEmpty() +
        if (esatte) "" else ". Può tardare di qualche minuto"
}

internal fun seguitiDelPromemoria(r: RigaImpegno) = listOfNotNull(
    r.seguito("Cambia ora", Fai.OROLOGIO), r.seguito("Cambia anticipo", Fai.ANTICIPI),
    r.luogo?.let { r.seguito("Portami", Fai.PORTAMI) }, r.seguito("Apri il messaggio", Fai.APRI).takeIf { r.fonti != "[]" },
    r.seguito("Annulla il promemoria", Fai.TOGLI),
)

/** Un messaggio ne ha parlato: nome, posto e parole possono essere di chi l'ha scritto. */
internal val RigaImpegno.diAltri get() = chat != null

/** Com'è adesso, in una riga. [vecchia]: quella che c'era, e di chi. [prima]: a cosa torna «Annulla». [perso]: perché non è suonato. */
internal fun rigaDelFilo(r: RigaImpegno, adesso: Long, vecchia: CosaNelFilo.Azione?, prima: RigaImpegno?, perche: String?, esatte: Boolean, perso: String? = null): CosaNelFilo.Azione {
    val diAltri = r.chat != null
    val apri = r.seguito("Apri il messaggio", Fai.APRI).takeIf { r.fonti != "[]" }
    val portami = r.luogo?.let { r.seguito("Portami", Fai.PORTAMI) }
    val annulla = prima?.let { Disfa(CambiaPromemoria.NOME, it.inTesto()) } ?: vecchia?.disfa
    // Ciò che viene da un messaggio non va al modello con le domande dopo: gli impegni escono solo se si chiedono.
    fun riga(testo: String, seguiti: List<Seguito?>, disfa: Disfa? = null, aspetta: Boolean = false) = CosaNelFilo.Azione(
        testo, disfa, seguiti = seguiti.filterNotNull(), domanda = vecchia?.domanda, aspetta = aspetta,
        haLetto = diAltri || vecchia?.haLetto == true, perche = perche, soloQui = vecchia?.soloQui ?: diAltri,
    )
    val togli = r.seguito("Togli il promemoria", Fai.TOGLI)
    val sposta = if (r.nuovo != null && r.nuovo > adesso) listOf(r.seguito("Sposta", Fai.SPOSTA), r.seguito("Cambia ora", Fai.OROLOGIO)) else emptyList()
    val era = r.avviso?.let { quandoDetto(it, adesso) }
    return when {
        r.suonato != null && r.saltato -> riga(r.annuncio(adesso), listOf(apri))
        perso != null -> riga("$perso: ${r.annuncio(adesso)}", sposta + apri)
        r.suonato != null && r.nuovo != null -> riga("${r.annuncio(adesso)}. Il promemoria era $era", sposta + portami + apri, aspetta = sposta.isNotEmpty())
        r.suonato != null -> riga("Ti ho avvisato: ${r.scritto(adesso)}", listOf(r.seguito("Fra 10 minuti", Fai.FRA_POCO), portami, apri))
        r.siRicorda && r.saltato -> riga(r.annuncio(adesso), listOf(togli, apri), aspetta = true)
        r.siRicorda && r.nuovo != null -> riga("${r.annuncio(adesso)}. Il promemoria è ${if (r.avviso == r.suona) "ancora " else ""}$era", sposta + togli + apri, aspetta = true)
        r.siRicorda -> riga(ricordo(r, adesso, esatte), seguitiDelPromemoria(r), annulla ?: Disfa(CambiaPromemoria.NOME, r.copy(suona = null).inTesto()))
        r.via -> riga("Tolto il promemoria: ${r.scritto(adesso)}", emptyList(), annulla)
        else -> riga(r.scritto(adesso), listOf(r.seguito("Ricordamelo", Fai.RICORDA)) + altre(r, adesso).map { r.seguito(it.testo, Fai.ALLE, it.codice) } + listOf(r.seguito("Cambia ora", Fai.OROLOGIO), portami, apri, r.seguito("Non dirmelo più", Fai.VIA)), aspetta = true)
    }
}

/** L'intento che apre le mappe su [luogo], o nel browser. Nullo se il telefono non ha né le une né l'altro. */
internal fun versoLeMappe(contesto: Context, luogo: String): Intent? = versoLeMappe(luogo).firstOrNull { it.resolveActivity(contesto.packageManager) != null }

internal class Mosse(private val servizi: Servizi, val agenda: Agenda, private val rifiuti: Rifiuti) {
    /** L'impegno per cui è mancato il permesso di avvisare: la riga della casa lo dice finché non c'è. */
    val senzaAvvisi = MutableStateFlow<String?>(null)
    private fun adesso() = agenda.adesso()

    fun puoAvvisare() = servizi.permessi.stato(Permesso.AVVISI) == StatoPermesso.DATO
    suspend fun avvisi() = servizi.permessi.chiedi(Permesso.AVVISI) == StatoPermesso.DATO

    fun orologio(chiave: String) = CambiaOra.apri(servizi.contesto, chiave)

    /** [vista]: l'ora che si leggeva toccando. Se intanto è cambiata non succede niente, e si legge quella nuova. */
    suspend fun ricorda(chiave: String, vista: Long?) {
        if (!avvisi()) {
            senzaAvvisi.value = chiave
            val r = agenda.leggi(chiave) ?: return
            val consenti = r.seguito("Consenti", Fai.RICORDA)
            return agenda.chiedi(chiave, CosaNelFilo.Azione("Per avvisarti mi servono le notifiche", seguiti = listOf(consenti), aspetta = true, haLetto = true, soloQui = true, perche = r.scritto(adesso())))
        }
        senzaAvvisi.value = null
        agenda.cambia(chiave, vista) { it.copy(suona = quandoAvvisare(it.quando, it.luogo != null, adesso()), suonato = null, via = false) } ?: return
        rifiuti.unSi(Rifiuti.PROMEMORIA)
    }

    suspend fun sposta(chiave: String, vista: Long?) {
        agenda.cambia(chiave, vista) { r -> r.nuovo?.let { r.alle(it) } ?: r } ?: return
        rifiuti.unSi(Rifiuti.MODIFICA)
    }

    /** Il promemoria segue l'impegno, con lo stesso anticipo. */
    fun RigaImpegno.alle(nuova: Long) = copy(
        quando = nuova, prima = quando.takeIf { it != nuova } ?: prima, nuovo = null, saltato = false, suonato = null,
        suona = suona?.let { s -> (nuova - (quando - s)).takeIf { it > adesso() } ?: quandoAvvisare(nuova, luogo != null, adesso()) },
    )

    suspend fun togli(chiave: String, vista: Long? = null, inChat: Boolean = false): RigaImpegno? {
        val prima = agenda.leggi(chiave)
        val tolta = agenda.cambia(chiave, vista, inChat) { it.copy(suona = null, suonato = null, nuovo = null, saltato = false, via = true) }
        if (tolta != null && prima?.saltato == true) rifiuti.unSi(Rifiuti.MODIFICA)
        return tolta
    }

    /** «Cambia ora»: lo stesso giorno a un'altra ora. Una proposta si corregge soltanto, il promemoria lo mette il tocco. → falso se è già passata. */
    suspend fun cambiaOra(chiave: String, ora: LocalTime): Boolean = altrimenti(chiave, ora.inOre())

    /** [codice]: l'ora, o il giorno, di un'altra lettura ([Altra]). → falso se è già passata. */
    suspend fun altrimenti(chiave: String, codice: String): Boolean {
        val quando = (agenda.leggi(chiave) ?: return true).letto(codice)
        if (quando == null || quando <= adesso()) return false
        agenda.cambia(chiave) { it.alle(quando).copy(dedotta = false, parole = null, altre = "", zona = null) }
        return true
    }

    suspend fun anticipi(chiave: String) {
        val r = agenda.leggi(chiave) ?: return
        val scelte = listOf("All'ora" to 0, "10 minuti prima" to 10, "30 minuti prima" to 30, "Un'ora prima" to 60)
            .filter { r.quando - it.second * MINUTO > adesso() }.map { r.seguito(it.first, Fai.MINUTI, "${it.second}") } +
            listOfNotNull(r.seguito("La sera prima, alle 20:00", Fai.SERA).takeIf { laSeraPrima(r) > adesso() })
        agenda.chiedi(chiave, CosaNelFilo.Azione("Quando ti avviso? ${r.scritto(adesso())}", seguiti = scelte, daScegliere = true, haLetto = r.chat != null, soloQui = r.chat != null))
    }

    suspend fun minutiPrima(chiave: String, minuti: Int) = agenda.cambia(chiave) { r -> suonaIl(r, r.quando - minuti * MINUTO) }
    suspend fun laSeraPrima(chiave: String) = agenda.cambia(chiave) { r -> suonaIl(r, laSeraPrima(r)) }
    private fun laSeraPrima(r: RigaImpegno) = r.quando.locale().toLocalDate().minusDays(1).atTime(20, 0).atZone(ZoneId.systemDefault()).millis

    /** Scelta quando era ancora in tempo e toccata dopo: suona il prima possibile, non nel passato. */
    private fun suonaIl(r: RigaImpegno, quando: Long) = r.copy(suona = quando.coerceAtLeast(adesso()), suonato = null)

    /** Se intanto un messaggio l'ha anticipato, [avviso] conterebbe quell'anticipo una seconda volta. */
    suspend fun fraPoco(chiave: String) = agenda.cambia(chiave) { it.copy(suona = adesso() + 10 * MINUTO + (it.quando - (it.nuovo ?: it.quando)).coerceAtLeast(0), suonato = null) }

    suspend fun via(chiave: String, tipo: String = Rifiuti.PROMEMORIA, volte: Int = 1) {
        agenda.via(chiave)
        rifiuti.no(tipo, "$tipo:$chiave", volte)
    }

    /** No allo spostamento, o alla disdetta: il promemoria resta com'era, e se aveva suonato in anticipo suona alla sua ora. */
    suspend fun lasciaCosi(chiave: String, volte: Int) {
        agenda.cambia(chiave) { r -> r.copy(nuovo = null, saltato = false, suonato = r.suonato.takeUnless { (r.suona ?: 0) > adesso() }) }
        rifiuti.no(Rifiuti.MODIFICA, "${Rifiuti.MODIFICA}:$chiave", volte)
    }

    /** → falso se il messaggio non c'è più. */
    suspend fun apri(chiave: String): Boolean {
        val messaggio = agenda.leggi(chiave)?.let { agenda.messaggi(it) }?.lastOrNull() ?: return false
        return servizi.aree.registroNotifiche?.apri(messaggio) == true
    }

    /** Alle mappe va solo il testo dell'indirizzo, e solo per questo tocco. */
    suspend fun portami(luogo: String) {
        val mappe = servizi.aree.azioni.find { it.nome == "apri_mappe" } ?: return
        val fatta = servizi.esegui(mappe, JSONObject().put("meta", luogo), daFuori = false).evento
        (fatta.cosa as? CosaNelFilo.Azione)?.let { servizi.filo.aggiorna(fatta.id, it.copy(soloQui = true)) }
    }

    private companion object {
        const val MINUTO = 60_000L
    }
}
