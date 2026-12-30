package red.filo.app.aree.perte

import java.security.MessageDigest
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.archivio.RigaRisposta
import red.filo.app.comune.archivio.RigaRisposta.Stato
import red.filo.app.comune.normalizza
import red.filo.app.comune.pulito

// Chi aspetta, e quanto è andato da parte: si conta qui e basta, per la riga, per l'elenco e per chi prepara le risposte.

const val UN_GIORNO = 86_400_000L
const val SETTE_GIORNI = 7 * UN_GIORNO
private const val UN_MINUTO = 60_000L

/** Una chat in cui qualcuno aspetta. [righe]: i suoi messaggi ancora senza risposta, dal più vecchio. */
data class Conversazione(
    val chiave: String,
    /** L'app e il nome: la stessa anche per due persone con lo stesso nome, che hanno [chiave] diverse. */
    val base: String,
    val nome: String,
    val gruppo: Boolean,
    val righe: List<RigaNotifica>,
    val risposte: List<RigaRisposta>,
    /** Se il numero la conta ancora: nessuno l'ha letta, aperta, tolta o guardata qui. */
    val conta: Boolean,
) {
    val ultima get() = righe.last()
    val app get() = ultima.app ?: ultima.pacchetto
    val impronta = MessageDigest.getInstance("SHA-256").digest(righe.joinToString("\u0000") { "${it.id} ${it.testo}" }.toByteArray()).take(12).joinToString("") { "%02x".format(it) }

    /**
     * Ciò che il modello ha capito di questi messaggi e non di altri; senza, ciò che chi filtra ha capito di ognuno che chiede.
     * Nullo se di uno non si sa: si leggono le parole vere.
     */
    val frase get() = risposte.lastOrNull { it.impronta == impronta && it.frase != null }?.frase
        ?: righe.filter { it.aspetta != false }.map { it.frase }.distinct().takeIf { it.isNotEmpty() && null !in it }?.joinToString(". ")
    val daVedere get() = risposte.filter { it.stato != Stato.NIENTE && it.stato != Stato.RIFIUTATA }
    val chiede get() = risposte.any { it.stato != Stato.NIENTE && it.tipo != RigaRisposta.Tipo.TUA }
}

/** Fin dove ha guardato l'utente, per id di notifica, e da quando si conta. */
data class Segni(val guardato: Long = 0, val guardatoPrima: Long = 0, val guardatoIl: Long = 0, val viaFino: Long = 0, val inizio: Long? = null, val copiaDetta: Long? = null)

val RigaNotifica.nomeDellaChat: String get() = listOf(conversazione, mittente, titolo, app).firstNotNullOfOrNull { it?.pulito()?.ifEmpty { null } } ?: pacchetto

/** Un gruppo può chiamarsi come una persona, e ciò che lei scrive in privato non ci deve entrare. Le parentesi in un nome normalizzato non ci sono. */
fun RigaNotifica.baseDellaChat(gruppo: Boolean = inGruppo): String = "$pacchetto ${normalizza(nomeDellaChat)}" + if (gruppo) " (gruppo)" else ""

/** I messaggi di ogni chat, per base. In un gruppo col suo nome una persona sembra scrivere in privato: lo dicono gli altri della stessa notifica. */
fun perChat(righe: List<RigaNotifica>): Map<String, List<RigaNotifica>> {
    val gruppi = righe.filter { it.inGruppo }.mapTo(mutableSetOf()) { it.chiave to it.conversazione }
    return righe.groupBy { it.baseDellaChat(it.chiave to it.conversazione in gruppi) }
}

/** Le app che hanno preso la risposta, o quasi: non aspetta più finché non scrive ancora. */
private val RISPOSTE = setOf(Stato.IN_MANO, Stato.AFFIDATA, Stato.MANDATA, Stato.PREPARATA, Stato.COPIATA)

/**
 * Se chi l'ha mandata aspetta. Lo dice chi filtra; dove non ha guardato (una persona che suona sempre, un testo da non mandare
 * fuori, niente rete) vale chi scrive in privato. [inizio]: ciò che era arrivato prima del filtro non lo ha guardato nessuno.
 */
fun RigaNotifica.perTe(inizio: Long, adesso: Long, giaZittita: (RigaNotifica) -> Boolean): Boolean = when {
    riservata != null -> false
    aspetta != null -> aspetta
    coperta || !inPrivato -> false
    esito != null -> esito == Esito.SUONA
    else -> id > inizio && adesso - quando > UN_MINUTO && !giaZittita(this)
}

/** Nell'ordine dell'elenco: prima chi fa una domanda, e in fondo, vicino al pollice, l'ultimo che ha scritto. */
fun conversazioni(righe: List<RigaNotifica>, risposte: List<RigaRisposta>, segni: Segni, adesso: Long, siPassa: Boolean = false, giaZittita: (RigaNotifica) -> Boolean): List<Conversazione> {
    val inizio = segni.inizio ?: Long.MAX_VALUE
    fun recente(r: RigaNotifica) = siPassa || r.fine == null || r.id > segni.guardatoPrima || adesso - r.quando < UN_GIORNO
    val diBase = risposte.groupBy { it.conversazione }
    return perChat(righe.filter { it.riservata == null && !it.nascosta && it.pacchetto.isNotEmpty() }).flatMap { (base, sue) ->
        val gruppo = sue.any { it.inGruppo }
        val persone = divise(sue)
        persone.mapNotNull { messaggi ->
            val ids = messaggi.mapTo(mutableSetOf()) { it.id }
            val date = diBase[base].orEmpty().filter { it.fino in ids }
            val finite = date.filter { it.stato in RISPOSTE }.map { it.fino }.distinct().sorted()
            fun inAttesa(dopo: Long, fino: Long): List<RigaNotifica> {
                val quali = messaggi.filter { it.id in (dopo + 1)..fino && it.rispostaIl == null }
                val prima = quali.indexOfFirst { it.perTe(inizio, adesso, giaZittita) }
                if (prima < 0) return emptyList()
                // In privato anche «grazie!» fa parte del discorso; in un gruppo parla chiunque.
                return if (messaggi.last().inPrivato && !gruppo) quali.drop(prima) else quali.filter { it.perTe(inizio, adesso, giaZittita) }
            }
            val nuove = inAttesa(finite.lastOrNull() ?: 0, Long.MAX_VALUE)
            // Risposto, ma non si sa se è partito: resta lì finché l'app non lo dice.
            val incerta = finite.lastOrNull()?.takeIf { nuove.isEmpty() && date.none { r -> r.fino == it && r.stato == Stato.MANDATA } }
            val aspettano = if (incerta != null) inAttesa(finite.dropLast(1).lastOrNull() ?: 0, incerta) else nuove
            val sueRisposte = date.filter { r -> aspettano.any { it.id == r.fino } }
            if (aspettano.none { recente(it) } && sueRisposte.none { it.sua && it.aperta }) return@mapNotNull null
            if (aspettano.isEmpty()) return@mapNotNull null
            Conversazione(
                if (persone.size == 1) base else "$base ${messaggi.last().chiave}", base, messaggi.last().nomeDellaChat, !messaggi.last().inPrivato && messaggi.last().conversazione != null, aspettano, sueRisposte,
                conta = incerta == null && aspettano.any { it.id > segni.guardato && it.fine == null && it.apertaIl == null && it.perTe(inizio, adesso, giaZittita) },
            )
        }
    }.sortedWith(compareBy({ !it.chiede }, { it.ultima.quando }, { it.ultima.id }))
}

/**
 * I messaggi di una chat, o di due persone con lo stesso nome: due notifiche diverse insieme nella tendina, o che si alternano,
 * sono due chat. Una dopo l'altra è la stessa, che l'app ha mostrato di nuovo.
 */
private fun divise(righe: List<RigaNotifica>): List<List<RigaNotifica>> {
    val ordinate = righe.sortedWith(compareBy({ it.quando }, { it.id }))
    val notifiche = ordinate.groupBy { it.chiave }.values.toList()
    if (notifiche.size < 2) return listOf(ordinate)
    val insieme = notifiche.count { n -> n.any { it.fine == null } } > 1
    val alternate = notifiche.sortedBy { it.first().quando }.zipWithNext().any { (a, b) -> b.first().quando < a.last().quando }
    return if (insieme || alternate) notifiche else listOf(ordinate)
}

/** Le notifiche messe da parte e non ancora guardate. */
fun daParte(righe: List<RigaNotifica>, dopo: Long): List<RigaNotifica> = righe.filter { it.esito == Esito.DA_PARTE && it.id > dopo && !it.nascosta && it.apertaIl == null }

/** Da parte, una riga per persona, gruppo o app, la più recente in fondo come sopra. */
class Mucchio(val chiave: String, val nome: String, val righe: List<RigaNotifica>) {
    private val persona = righe.last().let { it.conversazione != null || it.mittente != null }
    val titolo = "$nome, " + when { righe.size == 1 -> if (persona) "1 messaggio" else "1 notifica"; persona -> "${righe.size} messaggi"; else -> "${righe.size} notifiche" }
}

fun mucchi(righe: List<RigaNotifica>): List<Mucchio> = righe.groupBy { if (it.conversazione != null || it.mittente != null) it.baseDellaChat else it.pacchetto }
    .map { (chiave, sue) -> Mucchio(chiave, sue.last().let { if (it.conversazione != null || it.mittente != null) it.nomeDellaChat else it.app ?: it.pacchetto }, sue.sortedBy { it.quando }) }
    .sortedBy { it.righe.last().quando }

/**
 * Cosa dice la riga; nullo se niente. [nuovo]: fra quelle da parte c'è altro oltre al rumore già noto. [assente]: il telefono è
 * rimasto fermo un'ora, e nessuno ha ancora guardato.
 */
fun testoDellaRiga(perTe: Int, daParte: Int, nuovo: Boolean, assente: Boolean): String? = when {
    perTe > 0 -> "$perTe per te" + if (daParte > 0 && nuovo) " · $daParte da parte" else ""
    daParte > 0 && nuovo && assente -> "$daParte da parte"
    else -> null
}

/** «Giulia, Marco e altre 3». */
fun nomi(tutti: List<String>): String {
    val primi = tutti.take(if (tutti.size > 3) 2 else 3)
    val altri = tutti.size - primi.size
    return when { altri > 0 -> primi.joinToString(", ") + " e altri $altri"; primi.size < 2 -> primi.joinToString(); else -> primi.dropLast(1).joinToString(", ") + " e " + primi.last() }
}
