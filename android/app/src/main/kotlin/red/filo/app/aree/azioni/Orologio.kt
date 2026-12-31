package red.filo.app.aree.azioni

import android.app.AlarmManager
import android.content.Intent
import android.provider.AlarmClock
import java.time.DayOfWeek
import java.time.LocalTime
import java.time.ZonedDateTime
import java.util.Calendar
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import org.json.JSONObject
import red.filo.app.comune.alle
import red.filo.app.comune.contratti.Anteprima
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.Parametro.Tipo
import red.filo.app.comune.contratti.SCRITTA
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.durataDetta

// Timer e sveglie vivono nell'orologio del telefono: suonano anche se Filo è chiuso, e lì si cambiano e si tolgono.

private const val GIORNO_IN_SECONDI = 24 * 60 * 60

/** Fino a qui la frase è di adesso: togliere i decimi passati farebbe un timer da 9 minuti e 59. */
private const val APPENA_SCRITTA = 5_000L

private fun versoOrologio(cosa: String, testo: String = "Apri") = Seguito(testo, "apri_orologio", JSONObject().put("cosa", cosa).toString(), resta = true)

private fun senzaOrologio(cosa: String, vararg altre: Seguito) = EsitoAzione.NonRiuscita(
    "Su questo telefono non c'è un orologio che accetta $cosa da Filo",
    altre.toList() + Seguito("Cerca un orologio", "apri_app", JSONObject().put("nome", "orologio sveglia").put(NEL_NEGOZIO, true).toString(), resta = true),
)

internal class MettiTimer(telefono: Telefono) : AzioneDelTelefono(telefono) {
    override val nome = "metti_timer"
    override val descrizione = "Fa partire un timer nell'orologio del telefono. Non può fermarlo né cambiarlo: per quello c'è apri_orologio."
    override val parametri = listOf(
        Parametro("ore", "Quante ore", Tipo.NUMERO, obbligatorio = false),
        Parametro("minuti", "Quanti minuti", Tipo.NUMERO, obbligatorio = false),
        Parametro("secondi", "Quanti secondi", Tipo.NUMERO, obbligatorio = false),
        Parametro("nome", "A cosa serve, in una o due parole: pasta, forno", obbligatorio = false),
    )
    override val costo = Costo.DURA

    private fun secondi(a: JSONObject) = ((a.numero("ore") ?: 0.0) * 3600 + (a.numero("minuti") ?: 0.0) * 60 + (a.numero("secondi") ?: 0.0)).roundToInt()
    private fun detto(a: JSONObject) = "timer di ${durataDetta(secondi(a))}" + a.testo("nome")?.let { ", $it" }.orEmpty()

    override suspend fun anteprima(argomenti: JSONObject) = if (secondi(argomenti) <= 0) null else Anteprima(detto(argomenti).maiuscola(),"Avvia", argomenti)

    override suspend fun fai(argomenti: JSONObject): EsitoAzione {
        val secondi = secondi(argomenti)
        if (secondi <= 0) return EsitoAzione.NonRiuscita("Per quanto tempo? Scrivi per esempio «timer 10 minuti»")
        if (secondi > GIORNO_IN_SECONDI) return EsitoAzione.NonRiuscita("L'orologio tiene timer fino a 24 ore")
        val adesso = telefono.adesso()
        val scritta = argomenti.scritta(telefono).takeIf { adesso - it > APPENA_SCRITTA } ?: adesso
        val fine = scritta + secondi * 1000L
        if (fine <= adesso) return EsitoAzione.NonRiuscita("Il momento è passato: il ${detto(argomenti)} finiva ${alle(fine.ora().toLocalTime())}")
        val intento = Intent(AlarmClock.ACTION_SET_TIMER)
            .putExtra(AlarmClock.EXTRA_LENGTH, ((fine - adesso) / 1000).toInt().coerceAtLeast(1))
            .putExtra(AlarmClock.EXTRA_SKIP_UI, true)
        argomenti.testo("nome")?.let { intento.putExtra(AlarmClock.EXTRA_MESSAGE, it) }
        telefono.apri(intento) ?: return senzaOrologio("i timer")
        // Android non dice se un timer è partito, e la riga non lo inventa.
        return EsitoAzione.Fatta("Chiesto all'orologio: ${detto(argomenti)}, finisce ${alle(fine.ora().toLocalTime())}", tocco = versoOrologio("timer"), seguiti = listOf(versoOrologio("timer")))
    }
}

internal class MettiSveglia(telefono: Telefono) : AzioneDelTelefono(telefono) {
    override val nome = "metti_sveglia"
    override val descrizione = "Mette una sveglia nell'orologio del telefono, entro le prossime 24 ore o ripetuta ogni settimana. " +
        "Per un giorno più lontano usa prepara_evento. Non può toglierla né spostarla: per quello c'è apri_orologio. Se l'ora non è chiara («presto») chiedila."
    override val parametri = listOf(
        Parametro("ora", "L'ora, HH:MM sulle 24 ore"),
        Parametro("giorno", "oggi, domani, un giorno della settimana o AAAA-MM-GG. Vuoto: la prossima volta che è quell'ora", obbligatorio = false),
        Parametro("ripeti", "Solo se deve ripetersi ogni settimana: «tutti i giorni», «feriali», o i giorni separati da virgole", obbligatorio = false),
        Parametro("nome", "A cosa serve, in poche parole", obbligatorio = false),
    )
    override val costo = Costo.DURA

    override suspend fun anteprima(argomenti: JSONObject): Anteprima? {
        val ora = leggiOra(argomenti.testo("ora")) ?: return null
        val giorni = leggiRipetizione(argomenti.testo("ripeti")) ?: return null
        val giorno = if (giorni.isNotEmpty()) giorni.dette() else when (val q = quando(ora, argomenti.testo("giorno"), argomenti.scritta(telefono).ora())) {
            is Quando.Alle -> q.momento.toLocalDate().detto(telefono.adesso().ora().toLocalDate()) + ","
            is Quando.QualeGiorno -> "domani"
            Quando.NonSiCapisce -> return null
        }
        return Anteprima("Sveglia $giorno ${alle(ora)}" + argomenti.testo("nome")?.let { ", $it" }.orEmpty(), "Metti", argomenti)
    }

    override suspend fun fai(argomenti: JSONObject): EsitoAzione {
        val ora = leggiOra(argomenti.testo("ora")) ?: return EsitoAzione.NonRiuscita("A che ora? Scrivi per esempio «svegliami alle 7:30»")
        val giorni = leggiRipetizione(argomenti.testo("ripeti")) ?: return EsitoAzione.NonRiuscita("Non ho capito in quali giorni: scrivi per esempio «sveglia alle 7 dal lunedì al venerdì»")
        val adesso = telefono.adesso().ora()
        val oggi = adesso.toLocalDate()
        if (giorni.isNotEmpty()) {
            val prima = generateSequence(oggi.atTime(ora).atZone(adesso.zone)) { it.plusDays(1) }.first { it > adesso && it.dayOfWeek in giorni }
            return metti(argomenti, ora, giorni, "sveglia ${giorni.dette()} ${alle(ora)}", prima)
        }
        val momento = when (val q = quando(ora, argomenti.testo("giorno"), argomenti.scritta(telefono).ora())) {
            is Quando.Alle -> q.momento
            is Quando.QualeGiorno -> return EsitoAzione.NonRiuscita(
                "A quest'ora «domani» può essere due giorni: quale?",
                q.giorni.map { argomenti.seguito(it.detto(oggi).maiuscola(), "giorno" to it.toString()) },
                daScegliere = true,
            )
            Quando.NonSiCapisce -> return EsitoAzione.NonRiuscita("Non ho capito per quale giorno")
        }
        val detta = "sveglia ${momento.toLocalDate().detto(oggi)}, ${alle(ora)}"
        if (momento <= adesso) {
            return EsitoAzione.NonRiuscita(
                "Il momento è passato: $detta",
                listOf(argomenti.seguito("Metti la prossima", "giorno" to null, SCRITTA to telefono.adesso())),
            )
        }
        // L'orologio non prende una data: suonerebbe alla prima volta che è quell'ora, o ogni settimana per sempre.
        if (momento >= adesso.plusDays(1)) {
            return EsitoAzione.NonRiuscita(
                "L'orologio prende solo sveglie per le prossime 24 ore, non una $detta",
                listOf(comeEvento(argomenti, momento)),
            )
        }
        return metti(argomenti, ora, emptySet(), detta, momento)
    }

    private fun comeEvento(argomenti: JSONObject, momento: ZonedDateTime) = Seguito(
        "Fanne un evento",
        "prepara_evento",
        JSONObject().put("titolo", argomenti.testo("nome") ?: "Sveglia").put("inizio", momento.toLocalDateTime().toString()).toString(),
    )

    private suspend fun metti(argomenti: JSONObject, ora: LocalTime, giorni: Set<DayOfWeek>, detta: String, prima: ZonedDateTime): EsitoAzione {
        val intento = Intent(AlarmClock.ACTION_SET_ALARM)
            .putExtra(AlarmClock.EXTRA_HOUR, ora.hour).putExtra(AlarmClock.EXTRA_MINUTES, ora.minute)
            .putExtra(AlarmClock.EXTRA_SKIP_UI, true)
        argomenti.testo("nome")?.let { intento.putExtra(AlarmClock.EXTRA_MESSAGE, it) }
        // Calendar conta da domenica, che è 1.
        if (giorni.isNotEmpty()) intento.putIntegerArrayListExtra(AlarmClock.EXTRA_DAYS, giorni.mapTo(ArrayList()) { it.value % 7 + Calendar.SUNDAY })
        telefono.apri(intento) ?: return senzaOrologio("le sveglie", comeEvento(argomenti, prima))
        val nome = argomenti.testo("nome")?.let { ", $it" }.orEmpty()
        return if (cE(prima)) EsitoAzione.Fatta(detta.maiuscola() + nome, tocco = versoOrologio("sveglie"), seguiti = listOf(versoOrologio("sveglie")))
        else EsitoAzione.Fatta("Chiesta all'orologio: $detta$nome", tocco = versoOrologio("sveglie"), seguiti = listOf(versoOrologio("sveglie", "Controlla")))
    }

    /** Android dice solo qual è la prossima sveglia: se è questa c'è davvero, se ne viene un'altra prima non si sa. */
    private suspend fun cE(momento: ZonedDateTime): Boolean {
        val sveglie = contesto.getSystemService(AlarmManager::class.java)
        repeat(10) {
            val prossima = sveglie.nextAlarmClock?.triggerTime
            if (prossima != null && abs(prossima - momento.millis) < 60_000) return true
            delay(150)
        }
        return false
    }
}

internal class ApriOrologio(telefono: Telefono) : AzioneDelTelefono(telefono) {
    override val nome = "apri_orologio"
    override val descrizione = "Apre le sveglie o i timer nell'orologio del telefono, per vederli, toglierli, fermarli o cambiarli a mano."
    override val parametri = listOf(Parametro("cosa", "Cosa mostrare", scelte = listOf("sveglie", "timer")))
    override val costo = Costo.SI_DISFA

    override suspend fun anteprima(argomenti: JSONObject) = Anteprima("Aprire l'orologio", "Apri", argomenti)

    override suspend fun fai(argomenti: JSONObject): EsitoAzione {
        val sveglie = Intent(AlarmClock.ACTION_SHOW_ALARMS)
        val aperto = if (argomenti.testo("cosa") == "timer") telefono.apri(Intent(AlarmClock.ACTION_SHOW_TIMERS), sveglie) else telefono.apri(sveglie)
        return if (aperto == null) senzaOrologio("comandi") else EsitoAzione.Fatta("Aperto l'orologio: sveglie e timer si cambiano da lì")
    }
}
