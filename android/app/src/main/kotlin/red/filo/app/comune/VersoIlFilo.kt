package red.filo.app.comune

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.net.toUri
import red.filo.app.AttivitaPrincipale

private const val SCHEMA = "filo-evento"

/** Ciò che apre una notifica del telefono: Filo nel punto esatto in cui sta [evento], anche se intanto era stato chiuso. */
fun versoIlFilo(contesto: Context, evento: Long): PendingIntent = PendingIntent.getActivity(contesto, 0, alFilo(contesto, evento), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

/** Il dato, a differenza di un extra, distingue due notifiche: ognuna porta al suo evento. */
private fun alFilo(contesto: Context, evento: Long) = Intent(contesto, AttivitaPrincipale::class.java).setAction(Intent.ACTION_VIEW).setData("$SCHEMA:$evento".toUri())

/** Riporta davanti Filo, in quel punto, da un'altra app: Android lo permette solo a chi ha il permesso di usarle. */
fun Servizi.tornaAlFilo(evento: Long) = contesto.startActivity(alFilo(contesto, evento).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))

/** L'evento a cui portare. La finestra è aperta alle altre app: qui passa solo un numero, e apre il filo senza fare altro. */
internal fun Intent.eventoDelFilo(): Long? = data?.takeIf { it.scheme == SCHEMA }?.schemeSpecificPart?.toLongOrNull()

/** Una parola rimasta nella barra coprirebbe il filo coi suoi risultati. */
internal fun Servizi.apriIlFilo(evento: Long) {
    mettiDaParte()
    navigazione.allaBase()
    navigazione.apri(Navigazione.FILO, evento.toString())
}
