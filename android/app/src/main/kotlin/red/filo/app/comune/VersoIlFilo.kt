package red.filo.app.comune

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.net.toUri
import red.filo.app.AttivitaPrincipale

private const val SCHEMA = "filo-evento"

/** Ciò che apre una notifica del telefono: Filo nel punto esatto in cui sta [evento], anche se intanto era stato chiuso. */
fun versoIlFilo(contesto: Context, evento: Long): PendingIntent = PendingIntent.getActivity(
    contesto, 0,
    // Il dato, a differenza di un extra, distingue due notifiche: ognuna porta al suo evento.
    Intent(contesto, AttivitaPrincipale::class.java).setAction(Intent.ACTION_VIEW).setData("$SCHEMA:$evento".toUri()),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
)

/** L'evento a cui portare. La finestra è aperta alle altre app: qui passa solo un numero, e apre il filo senza fare altro. */
internal fun Intent.eventoDelFilo(): Long? = data?.takeIf { it.scheme == SCHEMA }?.schemeSpecificPart?.toLongOrNull()

/** Una parola rimasta nella barra coprirebbe il filo coi suoi risultati. */
internal fun Servizi.apriIlFilo(evento: Long) {
    mettiDaParte()
    navigazione.allaBase()
    navigazione.apri(Navigazione.FILO, evento.toString())
}
