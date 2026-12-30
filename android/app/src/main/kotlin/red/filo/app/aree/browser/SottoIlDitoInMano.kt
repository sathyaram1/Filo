package red.filo.app.aree.browser

import android.net.Uri
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.Ambiente
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CHIEDI_A_FILO
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu

/** La pressione lunga e il trascinamento di ciò che c'è nella pagina. [origine]: dove comincia la pagina sullo schermo. */
internal class SottoIlDitoInMano(private val pagina: Pagina, private val ambiente: Ambiente, private val bozza: Bozza, private val origine: () -> Offset) {
    private val pagine = pagina.pagine
    private var cosa: CosaTrascinabile? = null

    /** L'immagine che arriva mentre si legge il menu: chi la chiede o la lascia sulla barra non la aspetta. */
    private var arriva: Deferred<Boolean>? = null

    fun premuto(sotto: SottoIlDito, x: Float, y: Float) {
        val (link, immagine) = sotto
        arriva = null
        // Un'immagine data a Filo resta fra i suoi file: in incognito si guarda e si salva, e basta.
        cosa = when {
            link != null && (immagine == null || pagina.incognito) -> CosaTrascinabile(sotto.testo ?: sitoDi(link).ifEmpty { link }, Allegato.Link(link, sotto.testo))
            immagine != null && !pagina.incognito -> immagine(immagine)
            else -> null
        }
        val dove = link ?: immagine ?: return
        fun copia() = pagine.copia(dove, segreto = pagina.incognito)
        val menu = Menu(
            if (dove.startsWith("data:")) "Immagine" else dove,
            sotto.testo?.takeIf { it != dove },
            listOfNotNull(
                VoceDiMenu("Apri") { pagina.apri(dove) }.takeIf { link != null || eWeb(dove) },
                VoceDiMenu("Copia", ::copia).takeIf { !dove.startsWith("data:") },
                VoceDiMenu("Condividi") { pagine.condividi(dove) }.takeIf { !dove.startsWith("data:") },
                immagine?.let { VoceDiMenu("Salva") { pagine.scarichi.immagine(pagina, it) } },
                VoceDiMenu(CHIEDI_A_FILO) { cosa?.let(::chiedi) }.takeIf { arriva != null },
            ),
            cosa.takeIf { arriva == null },
        )
        ambiente.apri(menu, Rect(origine() + Offset(x, y), Size(1f, 1f)))
    }

    private fun immagine(indirizzo: String): CosaTrascinabile {
        val dove = pagine.immagini.posto()
        val agente = pagina.vista.value?.settings?.userAgentString
        arriva = pagina.ambito.async { pagine.immagini.scarica(indirizzo, agente, dove) }
        return CosaTrascinabile("Immagine di ${sitoDi(pagina.indirizzo)}", Allegato.Immagine(Uri.fromFile(dove).toString(), "image/*"))
    }

    private fun chiedi(cosa: CosaTrascinabile) {
        val arriva = arriva
        pagina.ambito.launch { if (arriva?.await() != false) bozza.allega(cosa.allegato) else nonArrivata() }
    }

    fun trascina(x: Float, y: Float) {
        val dove = origine() + Offset(x, y)
        if (ambiente.cosa == null) ambiente.prendi(cosa ?: return, dove) else ambiente.muovi(dove)
    }

    fun lascia(riuscito: Boolean) {
        val arriva = arriva
        if (!riuscito || arriva == null) return ambiente.lascia(riuscito)
        pagina.ambito.launch {
            val arrivata = arriva.await()
            ambiente.lascia(arrivata)
            if (!arrivata) nonArrivata()
        }
    }

    private fun nonArrivata() = pagina.mostra(Avviso("immagine", Avviso.Ordine.AVVISO, "Non riesco a prendere questa immagine"))
}
