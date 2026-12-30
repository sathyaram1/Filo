package red.filo.app.aree.ascolto

import android.app.ActivityOptions
import android.app.Notification
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import kotlinx.coroutines.CompletableDeferred
import red.filo.app.comune.componenti.TestoToccato
import red.filo.app.comune.contratti.EsitoRisposta

/**
 * Le risposte che le app hanno messo nelle loro notifiche. È l'unico punto dell'app da cui parte un messaggio, e vuole il
 * [TestoToccato] dall'utente. Si usa solo dalla fila di [Registro].
 */
internal class Risposte(private val contesto: Context, private val adesso: () -> Long) {
    private class Attesa(val testo: String, val da: Long, val conferma: CompletableDeferred<Unit>)

    private val azioni = Ultime<Notification.Action>()
    private val attese = Ultime<Attesa>()

    fun ceLHa(chiave: String) = chiave in azioni

    fun arrivata(a: Arrivata) {
        if (a.risposta != null) azioni[a.chiave] = a.risposta else azioni -= a.chiave
        // La prova che è partita è una sola: l'app la mostra fra i messaggi dell'utente. Sparita la notifica non si sa.
        val attesa = attese[a.chiave] ?: return
        if (a.messaggi.none { it.da == null && it.quando >= attesa.da - UN_SECONDO && it.testo?.trim() == attesa.testo.trim() }) return
        attese -= a.chiave
        attesa.conferma.complete(Unit)
    }

    fun sparita(chiave: String) { azioni -= chiave }

    fun manda(chiave: String, tocco: TestoToccato): EsitoRisposta {
        val azione = azioni[chiave] ?: return EsitoRisposta.Sparita
        if (!tocco.spendi()) return EsitoRisposta.Rifiutata
        val attesa = Attesa(tocco.testo, adesso(), CompletableDeferred())
        val campi = azione.remoteInputs
        val scritto = Bundle().apply { campi.filter { it.allowFreeFormInput }.forEach { putCharSequence(it.resultKey, tocco.testo) } }
        val risposta = Intent().addFlags(Intent.FLAG_RECEIVER_FOREGROUND)
        RemoteInput.addResultsToIntent(campi, risposta, scritto)
        if (Build.VERSION.SDK_INT >= 28) RemoteInput.setResultsSource(risposta, RemoteInput.SOURCE_FREE_FORM_INPUT)
        attese[chiave] = attesa
        return try {
            azione.actionIntent.spedisci(contesto, risposta)
            EsitoRisposta.Affidata(attesa.conferma)
        } catch (_: PendingIntent.CanceledException) {
            attese -= chiave
            azioni -= chiave
            EsitoRisposta.Sparita
        } catch (_: Exception) {
            attese -= chiave
            EsitoRisposta.Rifiutata
        }
    }

    private companion object {
        const val UN_SECONDO = 1_000L
    }
}

@Suppress("DEPRECATION") // Il modo nuovo c'è dall'API 36.
internal fun PendingIntent.spedisci(contesto: Context, con: Intent?) {
    // Da Android 14 chi manda un'attività di un'altra app deve dire che la vuole aprire.
    val scelte = if (Build.VERSION.SDK_INT < 34) null
    else ActivityOptions.makeBasic().setPendingIntentBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED).toBundle()
    send(contesto, 0, con, null, null, null, scelte)
}
