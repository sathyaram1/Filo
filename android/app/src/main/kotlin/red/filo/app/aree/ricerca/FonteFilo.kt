package red.filo.app.aree.ricerca

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.exp
import kotlinx.coroutines.flow.first
import red.filo.app.comune.Navigazione
import red.filo.app.comune.componenti.senzaSegni
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Filo
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca

/** Ciò che si è chiesto, risposto e fatto. Si apre nel filo, sull'evento. */
class FonteFilo(private val filo: () -> Filo, private val adesso: () -> Long = System::currentTimeMillis) : FonteDiRicerca {
    override val nome = NOME

    override suspend fun aggiorna(tabella: TabellaDiRicerca) = tabella.scrivi(NOME, filo().flusso(QUANTI).first().mapNotNull { evento ->
        val testo = when (val cosa = evento.cosa) {
            is CosaNelFilo.Domanda -> cosa.testo
            is CosaNelFilo.Risposta -> if (cosa.finita) senzaSegni(cosa.testo) else ""
            is CosaNelFilo.Azione -> cosa.testo
            is CosaNelFilo.Gruppo -> cosa.titolo
            is CosaNelFilo.Nota -> cosa.testo
        }.trim()
        if (testo.isEmpty()) return@mapNotNull null
        VoceDiRicerca(
            NOME, "${evento.id}", TipoDiVoce.FILO, testo.lineSequence().first().trim(), giorno(evento.quando), parole = listOf(Parola(testo, Origine.NOME)),
            peso = exp(-(adesso() - evento.quando).coerceAtLeast(0) / (30.0 * UN_GIORNO)), apri = Apertura.Schermata(Navigazione.FILO, "${evento.id}"),
        )
    })

    /** Mai «ieri»: resta scritto in tabella, e domani sarebbe falso. */
    private fun giorno(quando: Long): String {
        val anno = Calendar.getInstance().run { timeInMillis = adesso(); get(Calendar.YEAR) }
        val suo = Calendar.getInstance().run { timeInMillis = quando; get(Calendar.YEAR) }
        return SimpleDateFormat(if (anno == suo) "d MMMM" else "d MMMM yyyy", Locale.ITALIAN).format(Date(quando))
    }

    companion object {
        const val NOME = "filo"

        /** Qualche mese di domande: più indietro si scorre il filo. Ogni lettera li rilegge tutti, e con questi resta istantanea. */
        private const val QUANTI = 2000
    }
}
