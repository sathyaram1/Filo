package red.filo.app.aree.filo

import java.time.LocalDate
import red.filo.app.comune.Navigazione
import red.filo.app.comune.componenti.senzaSegni
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Filo
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.comune.contratti.testoIntero
import red.filo.app.comune.paroleDi
import red.filo.app.comune.trovate

/**
 * Il filo fra i risultati della barra. In tabella mette solo sé stesso, per chi scrive «filo»: i suoi eventi, che crescono
 * senza fine, li cerca nel loro indice.
 */
internal class FonteDelFilo(private val filo: Filo, private val oggi: () -> LocalDate = LocalDate::now) : FonteDiRicerca {
    override val nome = "filo"

    override suspend fun aggiorna(tabella: TabellaDiRicerca) =
        tabella.scrivi(nome, listOf(VoceDiRicerca(nome, "il-filo", TipoDiVoce.FILO, "Il filo", apri = Apertura.Schermata(Navigazione.FILO))))

    override suspend fun cerca(frase: String): List<VoceDiRicerca> {
        val parole = paroleDi(frase)
        val trovati = filo.cerca(frase, MOSTRATI + 1)
        fun apri(evento: Evento) = Apertura.Schermata(Navigazione.FILO, "${evento.id} ${frase.trim()}")
        val voci = trovati.take(MOSTRATI).map { evento ->
            val testo = (evento.cosa as? CosaNelFilo.Risposta)?.let { senzaSegni(it.testo) } ?: evento.cosa.testoIntero
            VoceDiRicerca(
                nome, evento.id.toString(), TipoDiVoce.FILO,
                nome = ritaglio(testo, parole),
                sottotitolo = "${nome(giorno(evento.quando), oggi())}, ${ora(evento.quando)}",
                // Intero: è ciò che si copia, si condivide e si lascia sulla barra.
                parole = listOf(Parola(testo, Origine.NOME)),
                apri = apri(evento),
                soloQui = (evento.cosa as? CosaNelFilo.Gruppo)?.soloQui == true,
            )
        }
        // Senza dirlo, le cose vecchie sembrerebbero non esserci.
        val primoFuori = trovati.getOrNull(MOSTRATI) ?: return voci
        return voci + VoceDiRicerca(nome, "altri", TipoDiVoce.FILO, "Ce ne sono altri: aggiungi una parola", apri = apri(primoFuori))
    }
}

/** Il pezzo in cui c'è la prima parola cercata, coi puntini dove il testo continua. */
internal fun ritaglio(testo: String, parole: List<String>): String {
    val riga = testo.replace(Regex("""\s+"""), " ").trim()
    val qui = trovate(riga, parole).firstOrNull() ?: 0..0
    val da = if (qui.first <= PRIMA) 0 else riga.lastIndexOf(' ', qui.first - PRIMA).let { if (it < 0) qui.first - PRIMA else it + 1 }
    val fine = qui.last + DOPO
    val a = if (fine >= riga.length) riga.length else riga.indexOf(' ', fine).let { if (it < 0 || it > fine + PRIMA) fine else it }
    return (if (da > 0) "…" else "") + riga.substring(da, a) + (if (a < riga.length) "…" else "")
}

/** Quanti se ne danno a ogni lettera: di più, su un filo di anni, la ricerca non starebbe dietro a chi scrive. */
internal const val MOSTRATI = 200

private const val PRIMA = 24
private const val DOPO = 60
