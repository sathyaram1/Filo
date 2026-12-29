package red.filo.app.aree.ricerca

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.VoceDiRicerca

fun Cercatore.comandi(contesto: Context) = Comandi(
    apri = { apri(it) }, chiedi = ::chiedi, menuDiChiedi = menuDiChiedi, tutteLeApp = ::apriTutteLeApp,
    riprendi = ::riprendi, togliFrase = ::togliFrase, cercaFraLePersone = ::cercaFraLePersone, nonCercareFraLePersone = { nonCercareFraLePersone() },
    segui = ::segui, delTrovatore = ::delTrovatore,
    menu = { voce, nascosta, altro -> menuDellaFonte(voce) ?: run {
        val ultima = if (nascosta) VoceDiMenu("Rimettila fra i risultati") { rimetti(voce) } else VoceDiMenu("Non mostrarlo più") { nascondi(voce) }
        Menu(voce.nome, voci = proprie(voce, contesto, altro) + ultima, cosa = if (voce.soloQui) null else CosaTrascinabile(voce.nome, voce.comeArgomento))
    } },
)

/** Le voci del menu che dipendono da che cosa è. */
private fun Cercatore.proprie(voce: VoceDiRicerca, contesto: Context, apriAltro: (Menu) -> Unit): List<VoceDiMenu> {
    val app = voce.apri as? Apertura.App
    return when {
        voce.tipo == TipoDiVoce.PERSONA -> persona(voce)?.let { p ->
            fun con(testo: String, modo: Modo) = VoceDiMenu(testo) { apri(voce, modo) }
            val altri = VoceDiMenu("Altri modi") { apriAltro(Menu(voce.nome, voci = p.modi.map { con(it.nome, it) })) }
            listOfNotNull(p.chiama?.let { con("Chiama", it) }, p.scrivi?.let { con("Scrivi", it) }, altri.takeIf { p.modi.size > setOfNotNull(p.chiama, p.scrivi).size })
        }.orEmpty()
        voce.tipo == TipoDiVoce.APP && app != null ->
            scorciatoie(app.pacchetto).take(SCORCIATOIE).map { s -> VoceDiMenu(s.nome) { apri(s) } } + VoceDiMenu("Informazioni") { telefono.informazioni(app) } +
                listOfNotNull(
                    VoceDiMenu("Disinstalla") { apri(Intent(Intent.ACTION_DELETE, Uri.fromParts("package", app.pacchetto, null))) }.takeIf { telefono.siDisinstalla(app.pacchetto) },
                )
        voce.tipo == TipoDiVoce.FILO && !voce.soloQui -> listOf(
            VoceDiMenu("Copia") { contesto.copia(voce.testoIntero) },
            VoceDiMenu("Condividi") { apri(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, voce.testoIntero), null)) },
        )
        else -> emptyList()
    }
}

/** Di più il menu diventa un elenco; le altre si trovano scrivendole. */
private const val SCORCIATOIE = 5

internal fun Context.copia(testo: String) = getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Filo", testo))
