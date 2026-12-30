package red.filo.app.aree.ingresso

import java.time.DayOfWeek
import java.time.Instant
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import java.time.temporal.TemporalAdjusters
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.contratti.StatoDelPosto

internal enum class Fase { NUOVO, IN_LISTA, DENTRO, SOSPESO }

/** Ciò che si sa del posto, e che resta dopo un riavvio. La chiave non è qui: sta da sola, cifrata. */
internal data class Ricordo(
    val fase: Fase = Fase.NUOVO,
    /** Da quando è così: la stessa notizia si dice una volta. */
    val dal: Long = 0,
    val posizione: Int? = null,
    /** Il server ha smesso di accettare persone da questa connessione fino a [riapre]. */
    val perLaRete: Boolean = false,
    val riapre: Long? = null,
    /** L'ultima risposta del server. */
    val guardato: Long = 0,
    /** Prima non si richiede da soli. */
    val ritenta: Long = 0,
    /** Quante volte di fila non ci si è arrivati. */
    val falliti: Int = 0,
    /** L'ultima chiave chiesta al posto di quella persa: il server ne dà poche. */
    val rifatta: Long = 0,
    /** Da 0 a 1, o niente se non si sa. */
    val usato: Double? = null,
    val letto: Long = 0,
    /** Quando il servizio ha detto che la settimana era finita. */
    val finito: Long = 0,
    val soglia: Int = 90,
    /** L'owner tiene tutti leggeri fino ad allora. */
    val freno: Long = 0,
    /** Il link toccato prima di installare Filo: si chiede al server per un giorno. */
    val cercaInvitoDal: Long = 0,
    val invitoCercato: Boolean = false,
    /** Da usare appena ci si collega. */
    val inviti: List<String> = emptyList(),
    /** Il posto è arrivato dopo un'attesa, e non lo si è ancora letto. */
    val arrivato: Boolean = false,
) {
    fun usatoAdesso(adesso: Long) = usato?.takeIf { letto >= inizioDellaSettimana(adesso) }

    /** [conChiave]: se la chiave del posto c'è davvero. */
    fun stato(conChiave: Boolean, adesso: Long): StatoDelPosto {
        val riparte = fineDellaSettimana(adesso)
        val usato = usatoAdesso(adesso)
        return when {
            fase == Fase.SOSPESO -> StatoDelPosto.Sospeso
            fase == Fase.IN_LISTA -> StatoDelPosto.InLista(posizione)
            fase == Fase.DENTRO && conChiave -> {
                // Un rifiuto vale fino a lunedì. Una lettura sotto la soglia venuta dopo dice che l'owner ha dato di più.
                val rifiutato = finito >= inizioDellaSettimana(adesso) && !(usato != null && letto > finito && usato * 100 < soglia)
                when {
                    rifiutato || usato != null && usato >= 1 -> StatoDelPosto.Finito(riparte)
                    usato != null && usato * 100 >= soglia -> StatoDelPosto.Dentro(leggera = true, riparte)
                    adesso < freno -> StatoDelPosto.Dentro(leggera = true, freno, frenata = true)
                    else -> StatoDelPosto.Dentro(leggera = false, riparte, quasi = usato != null && usato * 100 >= soglia - 10)
                }
            }
            falliti > 0 -> StatoDelPosto.Irraggiungibile
            else -> StatoDelPosto.InArrivo
        }
    }

    fun inTesto(): String = JSONObject()
        .put("fase", fase.name).put("dal", dal).put("posizione", posizione).put("perLaRete", perLaRete).put("riapre", riapre).put("guardato", guardato)
        .put("ritenta", ritenta).put("falliti", falliti).put("rifatta", rifatta).put("usato", usato).put("letto", letto).put("finito", finito)
        .put("soglia", soglia).put("freno", freno).put("cercaInvitoDal", cercaInvitoDal).put("invitoCercato", invitoCercato)
        .put("inviti", JSONArray(inviti)).put("arrivato", arrivato).toString()

    companion object {
        /** Uno che non si legge più vale come nessuno: il server sa ancora chi è questo telefono. */
        fun da(testo: String): Ricordo = runCatching {
            val o = JSONObject(testo)
            fun istante(nome: String) = o.optLong(nome, 0)
            Ricordo(
                Fase.valueOf(o.getString("fase")), istante("dal"), if (o.has("posizione")) o.getInt("posizione") else null, o.optBoolean("perLaRete"),
                if (o.has("riapre")) o.getLong("riapre") else null, istante("guardato"), istante("ritenta"), o.optInt("falliti"), istante("rifatta"),
                if (o.has("usato")) o.getDouble("usato") else null, istante("letto"), istante("finito"), o.optInt("soglia", 90), istante("freno"),
                istante("cercaInvitoDal"), o.optBoolean("invitoCercato"), o.optJSONArray("inviti")?.let { a -> List(a.length()) { a.getString(it) } }.orEmpty(), o.optBoolean("arrivato"),
            )
        }.getOrDefault(Ricordo())
    }
}

/** La settimana di OpenRouter comincia il lunedì a mezzanotte, nell'ora di Greenwich. */
internal fun inizioDellaSettimana(adesso: Long): Long =
    Instant.ofEpochMilli(adesso).atZone(ZoneOffset.UTC).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).truncatedTo(ChronoUnit.DAYS).toInstant().toEpochMilli()

internal fun fineDellaSettimana(adesso: Long): Long = inizioDellaSettimana(adesso) + 7 * 24 * 3_600_000L

/** Quanto è usato, dalla risposta di OpenRouter sulla chiave. Niente, se la chiave non ha un limite. */
internal fun usatoDa(chiave: JSONObject): Double? {
    fun numero(nome: String) = chiave.optDouble(nome).takeIf { it.isFinite() }
    val limite = numero("limit")?.takeIf { it > 0 } ?: return null
    val usato = numero("limit_remaining")?.let { limite - it } ?: numero("usage_weekly")?.takeIf { chiave.optString("limit_reset") == "weekly" } ?: return null
    return (usato / limite).coerceIn(0.0, 1.0)
}

/** Per difetto: 99,6 non è ancora 100. */
internal fun percento(usato: Double): Int = (usato * 100 + 1e-9).toInt()
