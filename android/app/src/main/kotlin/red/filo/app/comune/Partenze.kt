package red.filo.app.comune

import android.content.Context
import androidx.core.content.edit
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Impostazioni

/**
 * Come nascono le funzioni che chiedono un permesso pesante: spente, perché chi riceve Filo da un amico non se le aspetta. Si
 * accendono nella pagina di Filo. È l'unico posto in cui si decide.
 */
object Partenze {
    /** I QR dalla fotocamera e dalle schermate. */
    const val QR = false

    /** Nasconde le notifiche poco importanti. Non c'è ancora: chi la costruisce parte da qui. */
    const val FILTRO_DELLE_NOTIFICHE = false

    /** Filo che tocca lo schermo al posto dell'utente. */
    const val USO_DELLE_ALTRE_APP = false

    /**
     * Dove Filo si usava già, un interruttore mai toccato valeva la partenza di prima: chi ce l'aveva acceso se lo ritrova
     * acceso. Una volta sola, prima che un'area legga o scriva le sue impostazioni: su un telefono nuovo non ce n'è nessuna.
     */
    fun tieniQuelleDiPrima(contesto: Context, impostazioni: Impostazioni, accesePrima: List<Impostazione<Boolean>>) {
        val file = contesto.getSharedPreferences("partenze", Context.MODE_PRIVATE)
        if (file.contains(GUARDATE)) return
        if (ImpostazioniAndroid.usate(contesto)) accesePrima.filterNot(impostazioni::scritta).forEach { impostazioni.scrivi(it, true) }
        file.edit { putBoolean(GUARDATE, true) }
    }

    private const val GUARDATE = "guardate"
}
