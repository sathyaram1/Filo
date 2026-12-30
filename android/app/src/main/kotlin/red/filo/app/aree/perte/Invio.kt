package red.filo.app.aree.perte

import android.content.Intent
import android.content.SharedPreferences
import androidx.core.content.edit
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaRisposta
import red.filo.app.comune.archivio.RigaRisposta.Stato
import red.filo.app.comune.componenti.TestoToccato
import red.filo.app.comune.componenti.copia
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.EsitoRisposta

private val ORA = DateTimeFormatter.ofPattern("H:mm")
fun ora(millis: Long): String = ORA.format(Instant.ofEpochMilli(millis).atZone(ZoneId.systemDefault()))

/**
 * Cosa succede dopo il tocco su «Manda». [manda] vuole il [TestoToccato], che nasce solo da quel tocco: qui niente riprova da
 * sé, e un'app che non dice com'è andata lascia scritto che non si sa.
 */
class Invio(private val servizi: Servizi, private val tempi: Tempi, private val adesso: () -> Long) {
    private val risposte get() = servizi.archivio.risposte()

    fun manda(risposta: RigaRisposta, tocco: TestoToccato): Job = servizi.ambito.launch {
        val questa = presa(risposta, tocco.testo) ?: return@launch
        val riga = servizi.archivio.notifiche().leggi(risposta.fino)?.takeIf { !it.nascosta }
        when (val esito = if (riga == null) EsitoRisposta.Sparita else servizi.aree.registroNotifiche?.rispondi(riga, tocco) ?: EsitoRisposta.Rifiutata) {
            EsitoRisposta.Sparita -> apri(questa, riga)
            EsitoRisposta.Rifiutata -> segna(questa, Stato.NON_PARTITA)
            is EsitoRisposta.Affidata -> {
                togliLeAltre(questa)
                val subito = withTimeoutOrNull(tempi.conferma) { esito.conferma.await() } != null
                val scritta = segna(questa, if (subito) Stato.MANDATA else Stato.AFFIDATA)
                if (!subito && withTimeoutOrNull(tempi.confermaTardi) { esito.conferma.await() } != null) segna(scritta, Stato.MANDATA)
            }
        }
    }

    /** Il testo nell'app, senza mandarlo: a chi, e se, lo decide l'utente di là. */
    fun prepara(risposta: RigaRisposta, testo: String): Job = servizi.ambito.launch {
        val questa = presa(risposta, testo) ?: return@launch
        apri(questa, servizi.archivio.notifiche().leggi(risposta.fino))
    }

    /** Nullo se l'ha già presa un altro tocco. */
    private suspend fun presa(risposta: RigaRisposta, testo: String) = if (testo.isBlank() || risposte.prendi(risposta.id, testo, adesso()) == 0) null else risposte.leggi(risposta.id)

    private suspend fun apri(risposta: RigaRisposta, riga: RigaNotifica?) {
        val intento = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, risposta.testo).setPackage(risposta.pacchetto).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val aperta = runCatching { servizi.contesto.startActivity(intento) }.isSuccess
        if (!aperta) {
            copia(servizi.contesto, risposta.testo)
            val lapp = riga?.let { servizi.aree.registroNotifiche?.apri(it) }
                ?: servizi.contesto.packageManager.getLaunchIntentForPackage(risposta.pacchetto)?.let { runCatching { servizi.contesto.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess }
            if (lapp != true) { segna(risposta, Stato.NON_PARTITA); return }
        }
        togliLeAltre(risposta)
        segna(risposta, if (aperta) Stato.PREPARATA else Stato.COPIATA)
    }

    /** Mandato il sì, il no non serve più, nemmeno se il sì riscritto risponde anche a messaggi arrivati dopo. */
    private suspend fun togliLeAltre(questa: RigaRisposta) {
        val notifiche = servizi.archivio.notifiche()
        val chiave = notifiche.leggi(questa.fino)?.chiave
        risposte.di(questa.conversazione).filter { it.id != questa.id && it.aperta && (!it.sua || it.tipo != RigaRisposta.Tipo.TUA) }
            .filter { it.fino == questa.fino || it.fino < questa.fino && chiave != null && notifiche.leggi(it.fino)?.chiave == chiave }.forEach { risposte.togli(it.id) }
    }

    /** Lo stato, e la stessa cosa nel filo: una riga sola, che si corregge se l'app conferma dopo. */
    private suspend fun segna(risposta: RigaRisposta, stato: Stato): RigaRisposta {
        val quando = adesso()
        val dopo = risposta.copy(stato = stato, cambiata = quando)
        val app = risposta.app ?: risposta.pacchetto
        val testo = when (stato) {
            Stato.MANDATA -> "Mandato a ${risposta.nome} alle ${ora(quando)}"
            Stato.AFFIDATA -> "Affidato a $app per ${risposta.nome}, non so se è partito"
            Stato.PREPARATA -> "Preparato in $app per ${risposta.nome}"
            Stato.COPIATA -> "Preparato per ${risposta.nome}, il testo è copiato: incollalo in $app"
            else -> null
        }?.let { "$it: «${risposta.testo}»" }
        risposte.segna(risposta.id, stato, quando)
        if (testo == null) return dopo
        val cosa = CosaNelFilo.Azione(testo, soloQui = true)
        if (risposta.evento != null) { servizi.filo.aggiorna(risposta.evento, cosa); return dopo }
        val evento = servizi.filo.aggiungi(cosa).id
        risposte.nelFilo(risposta.id, evento)
        return dopo.copy(evento = evento)
    }
}

/** La riga di ogni giorno nel filo: chi aspettava, anche dopo che il numero è tornato a zero. Il tocco riapre l'elenco di quel giorno. */
internal object Giornate {
    suspend fun scrivi(servizi: Servizi, memoria: SharedPreferences, quadro: Quadro) {
        val oggi = LocalDate.now().toString()
        val chi = quadro.conversazioni.filter { c -> c.righe.any { it.giorno == oggi } }.map { it.nome }
        val prima = memoria.getString(QUI, null)?.split('\t', limit = 4)?.takeIf { it.size == 4 && it[0] == oggi }
        // Chi ha avuto risposta esce dall'elenco, ma quel giorno aspettava.
        val tutti = (prima?.get(3)?.split('\n').orEmpty() + chi).filter { it.isNotBlank() }.distinct()
        val quanti = maxOf(prima?.get(2)?.toIntOrNull() ?: 0, chi.size, tutti.size)
        if (quanti == 0 || prima != null && prima[3] == tutti.joinToString("\n") && prima[2] == "$quanti") return
        val gruppo = CosaNelFilo.Gruppo("$quanti per te: ${nomi(tutti)}", quanti, emptyList(), riferimento = oggi, schermata = PerTe.ELENCO, soloQui = true)
        // Tolta dal filo dall'utente, per oggi non torna.
        val evento = prima?.get(1)?.toLongOrNull()?.also { servizi.filo.aggiorna(it, gruppo) } ?: servizi.filo.aggiungi(gruppo).id
        memoria.edit { putString(QUI, listOf(oggi, "$evento", "$quanti", tutti.joinToString("\n")).joinToString("\t")) }
    }

    private const val QUI = "giornata"
}
