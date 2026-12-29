package red.filo.app.aree.casa

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToInt
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.filterNotNull
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.QuanteGiuste
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Parametro

/** Ciò che il menu fa alle quattro app, chiesto a parole. È anche chi le rimette com'erano. */
class AppInCasa(private val servizi: Servizi, private val quattro: () -> LeQuattro) : Azione {
    override val nome = NOME
    override val descrizione = "Ferma un'app fra le quattro della casa, la toglie da lì, o disfa una di queste due scelte"
    override val parametri = listOf(
        Parametro("app", "Il nome dell'app, come si legge sotto l'icona"),
        Parametro("cosa", "tieni: resta in casa. escludi: non ci va più. libera: non è più ferma. riammetti: può tornarci", scelte = listOf("tieni", "escludi", "libera", "riammetti")),
    )
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    override fun cosaSuccede(argomenti: JSONObject): String {
        val app = argomenti.optString("app").trim()
        return when (argomenti.optString("cosa")) {
            "tieni" -> "Tenere $app ferma fra le app della casa"
            "escludi" -> "Togliere $app dalle app della casa"
            "libera" -> "Non tenere più ferma $app fra le app della casa"
            else -> "Far tornare $app fra le app della casa"
        }
    }

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val nome = argomenti.optString("app").trim()
        val app = servizi.app.tutte.filterNotNull().first().filter { it.nome.equals(nome, ignoreCase = true) }.minByOrNull { it.lavoro }
            ?: return EsitoAzione.NonRiuscita("Non trovo un'app che si chiama «$nome»")
        val fatto = when (argomenti.optString("cosa")) {
            "tieni" -> quattro().tieni(app) ?: return EsitoAzione.NonRiuscita("Hai già fermato tutte e quattro le app: prima liberane una")
            "escludi" -> quattro().escludi(app)
            "libera" -> quattro().libera(app)
            "riammetti" -> quattro().riammetti(app)
            else -> return EsitoAzione.NonRiuscita("Non ho capito cosa fare con ${app.nome}")
        }
        return EsitoAzione.Fatta(fatto.frase, fatto.ricevuta)
    }

    override suspend fun annulla(ricevuta: String) = quattro().annulla(ricevuta)

    companion object {
        const val NOME = "app_in_casa"
    }
}

/** Il numero nella pagina di Filo. Senza aperture un trattino: zero vorrebbe dire che Filo sbaglia sempre. */
fun QuanteGiuste.inBreve(fuso: ZoneId = ZoneId.systemDefault()): String {
    val primo = da ?: return "–"
    fun su100(quante: Int) = (quante * 100.0 / aperture).roundToInt()
    val giorno = DateTimeFormatter.ofPattern("d MMMM", Locale.ITALIAN).format(Instant.ofEpochMilli(primo).atZone(fuso))
    return "${su100(quattro)} su 100, con otto ${su100(otto)}. ${if (aperture == 1) "Un'apertura" else "$aperture aperture"} dal $giorno"
}
