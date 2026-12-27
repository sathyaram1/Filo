package red.filo.app.aree.condividere

import java.io.File
import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Impostazioni
import red.filo.app.comune.contratti.LimitiDelModello
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.PezzoDiDomanda
import red.filo.app.comune.contratti.Preparata
import red.filo.app.comune.contratti.chi
import red.filo.app.comune.contratti.intervallo

// Le domande come le riceve il modello. Ciò che hanno scritto altri sta in una busta col suo codice, nome del file compreso;
// ciò che dice Filo («hai solo le pagine da 1 a 600») sta fuori, con la domanda.

/** [parte]: il file con quelle pagine, o intero. [foto]: vedi [Officina.aPezzi]. */
internal fun prepara(
    domande: List<Messaggio.DellUtente>, limiti: LimitiDelModello, codice: (Allegato) -> String, siLegge: (Allegato) -> Boolean,
    parte: (chi: String, IntRange?) -> File, foto: (chi: String) -> List<File>,
): List<Preparata> {
    // Il posto se lo prendono prima le cose della domanda più nuova.
    val entrano = mutableSetOf<Allegato>()
    var insieme = Peso()
    domande.asReversed().flatMap { it.allegati }.distinct().filter(siLegge).forEach { allegato ->
        val con = insieme + peso(allegato, limiti)
        if (con.ciSta(limiti)) { insieme = con; entrano += allegato }
    }
    val giaMandati = mutableSetOf<Allegato>()
    return domande.map { domanda ->
        val pezzi = mutableListOf<PezzoDiDomanda>()
        val avvisi = mutableListOf<String>()
        val mancano = mutableListOf<Allegato>()
        for (allegato in domanda.allegati) {
            val suo = codice(allegato)
            // Una cosa di prima, rimessa nella barra: due volte non si paga.
            if (allegato in giaMandati) { avvisi += "L'utente chiede ancora di ciò che sta fra le righe con codice $suo."; continue }
            val imbustato = if (allegato in entrano) runCatching { imbusta(allegato, suo, parte, foto) }.getOrNull() else null
            if (imbustato == null) {
                mancano += allegato
                avvisi += "Qui l'utente aveva allegato ${allegato.cosE()} che non ricevi, perché ${if (siLegge(allegato)) "è troppo grande insieme al resto" else "non si legge"}: se serve per rispondere, dillo."
                continue
            }
            giaMandati += allegato
            pezzi += imbustato
            allegato.intervallo?.let {
                avvisi += "Di ciò che sta fra le righe con codice $suo hai solo le pagine da ${it.first} a ${it.last} su ${(allegato as Allegato.File).pagine}: la prima che vedi è la pagina ${it.first}. " +
                    "Comincia la risposta dicendo quali pagine hai letto."
            }
        }
        val testo = domanda.testo.ifBlank { if (domanda.allegati.isEmpty()) "" else SENZA_DOMANDA }
        pezzi += PezzoDiDomanda.Testo((avvisi.map { "[$it]" } + testo).filter { it.isNotEmpty() }.joinToString("\n\n"))
        Preparata(pezzi, mancano)
    }
}

private fun imbusta(allegato: Allegato, codice: String, parte: (String, IntRange?) -> File, foto: (String) -> List<File>): List<PezzoDiDomanda> {
    val inizio = "⟦INIZIO $codice⟧\n"
    val fine = "\n⟦FINE $codice⟧"
    return when (allegato) {
        is Allegato.Testo -> listOf(PezzoDiDomanda.Testo("${inizio}Un testo:\n${allegato.testo}$fine"))
        is Allegato.Link -> listOf(PezzoDiDomanda.Testo("${inizio}Un link: ${allegato.indirizzo}${allegato.titolo?.let { "\nCondiviso con questo titolo: $it" }.orEmpty()}$fine"))
        is Allegato.Immagine -> {
            val pezzi = foto(allegato.chi).map { PezzoDiDomanda.Immagine(it.leggibile(), allegato.tipo) }
            val cosE = if (pezzi.size == 1) "Una foto:" else "Una foto sola, molto lunga, in ${pezzi.size} pezzi dall'alto in basso. Ognuno ripete in cima la fine di quello prima:"
            listOf(PezzoDiDomanda.Testo(inizio + cosE)) + pezzi + PezzoDiDomanda.Testo(fine.trim())
        }
        is Allegato.File ->
            if (allegato.tipo == PDF) {
                listOf(
                    PezzoDiDomanda.Testo("${inizio}Un PDF, nome del file: ${allegato.nome}"),
                    PezzoDiDomanda.Pdf(parte(allegato.chi, allegato.intervallo).leggibile()), PezzoDiDomanda.Testo(fine.trim()),
                )
            } else {
                val file = parte(allegato.chi, null)
                val testo = allegato.intervallo?.let { PagineDiTesto(file).testo(it) } ?: file.readText()
                listOf(PezzoDiDomanda.Testo("${inizio}Un file di testo, nome del file: ${allegato.nome}\n$testo$fine"))
            }
    }
}

private fun File.leggibile() = also { check(canRead()) }

private fun Allegato.cosE() = when (this) {
    is Allegato.Testo -> "un testo"
    is Allegato.Link -> "un link"
    is Allegato.Immagine -> "una foto"
    is Allegato.File -> if (tipo == PDF) "un PDF" else "un file"
}

private const val SENZA_DOMANDA =
    "[L'utente ha mandato questo senza scrivere altro: guardalo e dagli ciò che gli serve di più. Per esempio spiega un paragrafo difficile, " +
        "traduci ciò che è in un'altra lingua, di' cosa chiede una lettera ed entro quando. Se non è chiaro, dai l'essenziale e chiedi.]"

private val SEGRETO = Impostazione.testo("condividere.codice", segreta = true)
internal val IMPOSTAZIONI_DEGLI_ARGOMENTI = listOf(SEGRETO)

/**
 * Lo stesso a ogni domanda per la stessa cosa, o il fornitore la farebbe ripagare intera; e chi l'ha scritta non lo può
 * sapere, perché nasce da un segreto di questo telefono.
 */
internal fun codice(impostazioni: Impostazioni, cosa: String): String {
    val segreto = synchronized(SEGRETO) { impostazioni.leggi(SEGRETO).ifEmpty { impostazioni.scrivi(SEGRETO, UUID.randomUUID().toString()) } }
    val mac = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(segreto.toByteArray(), "HmacSHA256")) }
    return mac.doFinal(cosa.toByteArray()).take(8).joinToString("") { "%02x".format(it) }
}
