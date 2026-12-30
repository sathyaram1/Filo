package red.filo.app.comune.componenti

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.widget.Toast
import kotlinx.coroutines.launch
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Segnalazioni
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.testoIntero

/**
 * La pressione lunga su un messaggio del filo, uguale dovunque lo si legga. [quando]: si legge in testa. [segnaposto]: di suo non
 * ha un testo. [segnala]: vedi [perSegnalare].
 */
fun menuDelMessaggio(contesto: Context, cosa: CosaNelFilo, quando: String, togli: () -> Unit, segnaposto: Boolean = false, segnala: VoceDiMenu? = null): Menu {
    val testo = when {
        segnaposto -> ""
        cosa is CosaNelFilo.Risposta -> testoDaCopiare(cosa.testo)
        cosa is CosaNelFilo.Gruppo && cosa.soloQui -> ""
        else -> cosa.testoIntero
    }
    val comeTogliere = if (cosa is CosaNelFilo.Gruppo && cosa.quanti > 1) "Togli dal filo tutte e ${cosa.quanti}" else "Togli dal filo"
    return Menu(
        quando,
        (cosa as? CosaNelFilo.Azione)?.perche,
        voci = if (testo.isBlank()) emptyList() else copiaECondividi(contesto, testo) + listOfNotNull(segnala),
        cosa = testo.ifBlank { null }?.let { CosaTrascinabile(it.lineSequence().first { riga -> riga.isNotBlank() }, Allegato.Testo(it)) },
        inFondo = listOf(VoceDiMenu(comeTogliere, togli)),
    )
}

/** «Segnala», per una risposta del modello e per nient'altro. Prima di mandarla dice cosa parte, e chiede perché. */
fun Servizi.perSegnalare(cosa: CosaNelFilo, ambiente: Ambiente): VoceDiMenu? {
    val chi = aree.segnalazioni ?: return null
    if (cosa !is CosaNelFilo.Risposta || cosa.testo.isBlank()) return null
    return VoceDiMenu("Segnala") {
        val motivi = Segnalazioni.Perche.entries.map { perche ->
            VoceDiMenu(perche.voce) {
                ambito.launch { chi.segnala(cosa.testo, cosa.domanda?.let { filo.leggi(it) }?.cosa?.let { (it as? CosaNelFilo.Domanda)?.testo }, perche) }
            }
        }
        ambiente.continua(Menu("Segnala questa risposta", COSA_PARTE, motivi))
    }
}

private const val COSA_PARTE = "Mandi a chi fa Filo questa risposta e la domanda che avevi fatto, cifrate. Il resto del filo e chi sei non partono."

fun menuDelPezzo(contesto: Context, nome: String, pezzo: Allegato): Menu {
    val testo = if (pezzo is Allegato.Link) pezzo.indirizzo.removePrefix("mailto:") else (pezzo as Allegato.Testo).testo
    return Menu(nome, voci = copiaECondividi(contesto, testo), cosa = CosaTrascinabile(nome, pezzo))
}

fun copia(contesto: Context, testo: String) {
    contesto.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Filo", testo))
    // Da Android 13 lo dice già il telefono.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) Toast.makeText(contesto, "Copiato", Toast.LENGTH_SHORT).show()
}

private fun copiaECondividi(contesto: Context, testo: String) = listOf(
    VoceDiMenu("Copia") { copia(contesto, testo) },
    VoceDiMenu("Condividi") {
        val manda = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, testo)
        contesto.startActivity(Intent.createChooser(manda, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    },
)
