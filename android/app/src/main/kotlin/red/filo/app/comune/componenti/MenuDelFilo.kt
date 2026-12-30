package red.filo.app.comune.componenti

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.widget.Toast
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.testoIntero

/** La pressione lunga su un messaggio del filo, uguale dovunque lo si legga. [quando]: si legge in testa. [segnaposto]: di suo non ha un testo. */
fun menuDelMessaggio(contesto: Context, cosa: CosaNelFilo, quando: String, togli: () -> Unit, segnaposto: Boolean = false): Menu {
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
        voci = if (testo.isBlank()) emptyList() else copiaECondividi(contesto, testo),
        cosa = testo.ifBlank { null }?.let { CosaTrascinabile(it.lineSequence().first { riga -> riga.isNotBlank() }, Allegato.Testo(it)) },
        inFondo = listOf(VoceDiMenu(comeTogliere, togli)),
    )
}

fun menuDelPezzo(contesto: Context, nome: String, pezzo: Allegato): Menu {
    val testo = if (pezzo is Allegato.Link) pezzo.indirizzo.removePrefix("mailto:") else (pezzo as Allegato.Testo).testo
    return Menu(nome, voci = copiaECondividi(contesto, testo), cosa = CosaTrascinabile(nome, pezzo))
}

private fun copiaECondividi(contesto: Context, testo: String) = listOf(
    VoceDiMenu("Copia") {
        contesto.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Filo", testo))
        // Da Android 13 lo dice già il telefono.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) Toast.makeText(contesto, "Copiato", Toast.LENGTH_SHORT).show()
    },
    VoceDiMenu("Condividi") {
        val manda = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, testo)
        contesto.startActivity(Intent.createChooser(manda, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    },
)
