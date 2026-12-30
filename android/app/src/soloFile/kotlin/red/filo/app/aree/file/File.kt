package red.filo.app.aree.file

import java.util.WeakHashMap
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.onStart
import org.json.JSONObject
import red.filo.app.comune.Area
import red.filo.app.comune.Intesa
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Trovatore
import red.filo.app.comune.contratti.VoceDiMenu

/** Foto e file nella ricerca (6.17). */
object File : Area {
    override val nome = "file"

    val ACCESO = Impostazione.siNo("file.acceso", true)
    override val impostazioni = listOf(ACCESO)

    /** L'argomento è la frase che li cerca. */
    const val TROVATI = "file_trovati"

    /** L'argomento è un JSON: la chiave del `file`, e la `frase` da cui si arriva. */
    const val RINOMINA = "rinomina_file"
    const val VOCE = "Foto e file"

    private val trovafile = WeakHashMap<Servizi, Trovafile>()
    internal fun trovafile(servizi: Servizi): Trovafile = synchronized(trovafile) { trovafile.getOrPut(servizi) { Trovafile(servizi) } }

    override fun avvia(servizi: Servizi) = trovafile(servizi).avvia()
    override fun trovatore(servizi: Servizi): Trovatore = trovafile(servizi)

    override fun azioni(servizi: Servizi): List<Azione> {
        val suo = { trovafile(servizi) }
        return listOf(TrovaFile(servizi, suo), NascondiFile(suo), RinominaFile(suo), NonProporreIFile(suo))
    }

    override fun schermate(servizi: Servizi) = listOf(
        Schermata(TROVATI) { frase -> if (frase != null) FileTrovati(servizi, trovafile(servizi), frase) },
        Schermata(RINOMINA) { argomento -> if (argomento != null) SchermataRinomina(servizi, trovafile(servizi), argomento) },
    )

    /** I verbi di chi vuole solo vederli. Il resto della frase deve essere una ricerca intera: nel dubbio risponde il modello. */
    private val CERCANO = Regex("^(?:trova|trovami|cerca|cercami|mostra|mostrami|fammi vedere)\\s+(.+)$", RegexOption.IGNORE_CASE)

    override suspend fun capisci(servizi: Servizi, frase: String): Intesa? {
        val cosa = CERCANO.find(frase.trim())?.groupValues?.get(1) ?: return null
        val (letta, cercati) = trovafile(servizi).tutti(cosa)
        if (!letta.seNeParla || letta.chiedeAltro || cercati.file.isEmpty() || cercati.cadute.isNotEmpty()) return null
        return Intesa(servizi.aree.azioni.first { it.nome == TROVA_FILE }, JSONObject().put("frase", cosa), sicura = true)
    }

    override fun vociDiPagina(servizi: Servizi): List<VoceDiPagina> {
        val trovafile = trovafile(servizi)
        val indice = trovafile.indice
        return listOf(
            VoceDiPagina(
                VoceDiPagina.Posto.COSA_VEDE_FILO, VOCE,
                "Per trovarli dalla barra Filo guarda nome, data e cartella di foto e file, e legge le prime righe dei ${Trovafile.conIPunti(Istantanea.TESTI)} documenti più recenti. " +
                    "Resta tutto sul telefono. Spento, dimentica ciò che ha letto; i file non li tocca.",
                combine(servizi.impostazioni.flusso(ACCESO), indice.quanti, indice.cambi) { acceso, quanti, _ ->
                    when {
                        !acceso -> "Spento"
                        indice.vista().niente -> "Acceso · senza permesso"
                        quanti == null -> "Acceso"
                        else -> "Acceso · ${Trovafile.conIPunti(quanti)} file"
                    }
                }.onStart { indice.guardaPresto() },
                menu = {
                    if (!indice.acceso) emptyList() else trovafile.permessiDaDare().map { cosa -> VoceDiMenu(cosa.permesso.motivo) { trovafile.ricorda { trovafile.chiedi(cosa) } } }
                },
            ) { servizi.impostazioni.scrivi(ACCESO, !servizi.impostazioni.leggi(ACCESO)) },
        )
    }
}
