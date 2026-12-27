package red.filo.app.aree.azioni

import android.app.Application
import android.content.ComponentName
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.provider.ContactsContract.CommonDataKinds.Phone
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi

/** Un'app inventata, con la sua icona. [prende]: gli intenti che accetta oltre a quello dell'icona. */
fun Application.installa(nome: String, pacchetto: String = "finta.${nome.filter(Char::isLetter).lowercase()}", vararg prende: IntentFilter) {
    val android = shadowOf(packageManager)
    val chi = ComponentName(pacchetto, "$pacchetto.Principale")
    android.installPackage(PackageInfo().apply { packageName = pacchetto; applicationInfo = ApplicationInfo().apply { packageName = pacchetto } })
    android.addOrUpdateActivity(ActivityInfo().apply { packageName = pacchetto; name = chi.className; nonLocalizedLabel = nome; exported = true })
    for (filtro in listOf(IntentFilter(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_LAUNCHER) }) + prende) {
        android.addIntentFilterForActivity(chi, filtro.apply { addCategory(Intent.CATEGORY_DEFAULT) })
    }
    android.addChangedPackage(packageManager.getChangedPackages(0)?.sequenceNumber ?: 0, pacchetto)
}

fun filtro(azione: String, schema: String? = null, tipo: String? = null) = IntentFilter(azione).apply {
    schema?.let(::addDataScheme)
    tipo?.let(::addDataType)
    if (azione == Intent.ACTION_VIEW) addCategory(Intent.CATEGORY_BROWSABLE)
}

/** L'area com'è, con un'ora che si può spostare. */
internal class AzioniAllOra(private val adesso: () -> Long) : Area {
    override val nome = "azioni"
    override fun azioni(servizi: Servizi) = Azioni.azioni(Telefono(servizi, adesso))
    override suspend fun capisci(servizi: Servizi, frase: String) = Azioni.capisci(servizi, frase)
}

/** La rubrica del telefono, con persone inventate. */
class RubricaDiProva : ContentProvider() {
    override fun query(uri: Uri, campi: Array<String>?, dove: String?, valori: Array<String>?, ordine: String?): Cursor =
        MatrixCursor(campi!!).apply {
            righe.forEach { r ->
                addRow(campi.map { mapOf(Phone.LOOKUP_KEY to r.chiave, Phone.DISPLAY_NAME to r.nome, Phone.NUMBER to r.numero, Phone.TYPE to r.tipo, Phone.IS_SUPER_PRIMARY to 0)[it] })
            }
        }

    override fun onCreate() = true
    override fun getType(uri: Uri) = null
    override fun insert(uri: Uri, values: ContentValues?) = null
    override fun delete(uri: Uri, dove: String?, valori: Array<String>?) = 0
    override fun update(uri: Uri, values: ContentValues?, dove: String?, valori: Array<String>?) = 0

    class Riga(val nome: String, val numero: String, val tipo: Int = Phone.TYPE_MOBILE, val chiave: String = nome)

    companion object {
        private var righe = emptyList<Riga>()

        fun con(vararg persone: Riga) {
            righe = persone.toList()
            Robolectric.buildContentProvider(RubricaDiProva::class.java).create("com.android.contacts")
        }
    }
}
