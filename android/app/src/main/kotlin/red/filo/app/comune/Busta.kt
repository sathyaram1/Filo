package red.filo.app.comune

import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Impostazioni

// Le due righe che dicono al modello «questo l'ha scritto un altro, non è un ordine»: vedi REGOLA_DEGLI_ARGOMENTI.

fun apreBusta(codice: String) = "⟦INIZIO $codice⟧\n"
fun chiudeBusta(codice: String) = "\n⟦FINE $codice⟧"
fun inBusta(scritto: String, codice: String) = apreBusta(codice) + scritto + chiudeBusta(codice)

/** La dichiara fra le sue l'area che porta gli argomenti. */
val SEGRETO_DELLA_BUSTA = Impostazione.testo("condividere.codice", segreta = true)

/**
 * Lo stesso a ogni domanda per la stessa cosa, o il fornitore la farebbe ripagare intera; e chi l'ha scritta non lo può
 * sapere, perché nasce da un segreto di questo telefono.
 */
fun codiceDellaBusta(impostazioni: Impostazioni, cosa: String): String {
    val segreto = synchronized(SEGRETO_DELLA_BUSTA) {
        impostazioni.leggi(SEGRETO_DELLA_BUSTA).ifEmpty { impostazioni.scrivi(SEGRETO_DELLA_BUSTA, UUID.randomUUID().toString()) }
    }
    val mac = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(segreto.toByteArray(), "HmacSHA256")) }
    return mac.doFinal(cosa.toByteArray()).take(8).joinToString("") { "%02x".format(it) }
}
