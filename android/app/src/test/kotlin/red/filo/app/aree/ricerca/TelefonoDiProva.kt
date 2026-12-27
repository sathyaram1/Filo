package red.filo.app.aree.ricerca

import android.content.ComponentName
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.ApplicationInfo
import android.content.pm.LauncherActivityInfo
import android.content.pm.LauncherApps
import android.content.pm.ShortcutInfo
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.Process
import android.provider.ContactsContract
import android.provider.ContactsContract.CommonDataKinds.Email
import android.provider.ContactsContract.CommonDataKinds.Organization
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.provider.ContactsContract.Data
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import org.robolectric.shadows.ShadowContentResolver

const val PROFILO_WHATSAPP = "vnd.android.cursor.item/vnd.com.whatsapp.profile"
const val CHIAMATA_WHATSAPP = "vnd.android.cursor.item/vnd.com.whatsapp.voip.call"

/** Ciò che un telefono dice delle sue app e dei suoi contatti, dato a Robolectric. Nomi e numeri inventati. */
class TelefonoDiProva(private val contesto: Context) {
    private val android = shadowOf(contesto.getSystemService(LauncherApps::class.java))
    val rubrica = Rubrica().also { ShadowContentResolver.registerProviderInternal(ContactsContract.AUTHORITY, it) }

    fun installa(nome: String, pacchetto: String) {
        val app = ApplicationInfo().apply { packageName = pacchetto; flags = ApplicationInfo.FLAG_INSTALLED }
        val attivita = ActivityInfo().apply { packageName = pacchetto; name = "$pacchetto.Principale"; nonLocalizedLabel = nome; applicationInfo = app }
        // Android non dà un modo di costruirne una nelle prove.
        fun classe(nome: String) = Class.forName("android.content.pm.$nome")
        val stato = classe("IncrementalStatesInfo").getConstructor(Boolean::class.java, Float::class.java, Long::class.java).newInstance(false, 1f, 0L)
        val interna = classe("LauncherActivityInfoInternal").constructors.first { it.parameterCount == 4 }.newInstance(attivita, stato, Process.myUserHandle(), false)
        val info = LauncherActivityInfo::class.java.declaredConstructors.first { it.parameterCount == 2 }.apply { isAccessible = true }.newInstance(contesto, interna)
        android.addActivity(Process.myUserHandle(), info as LauncherActivityInfo)
        android.addApplicationInfo(Process.myUserHandle(), pacchetto, app)
        shadowOf(contesto.packageManager).addOrUpdateActivity(attivita)
    }

    fun scorciatoia(pacchetto: String, id: String, nome: String, chat: Boolean = false) {
        android.setHasShortcutHostPermission(true)
        val suo = object : android.content.ContextWrapper(contesto) { override fun getPackageName() = pacchetto }
        android.addDynamicShortcut(
            ShortcutInfo.Builder(suo, id).setShortLabel(nome).setIntent(Intent(Intent.ACTION_VIEW)).setActivity(ComponentName(pacchetto, "$pacchetto.Principale"))
                .setCategories(if (chat) setOf("android.shortcut.conversation") else emptySet()).build(),
        )
    }
}

/** Android scarta il nome di un'app che non si vedrebbe, misurando i caratteri: Robolectric non ne ha, e li scarterebbe tutti. */
@Implements(LauncherActivityInfo::class)
class NomiVisibili {
    companion object {
        @JvmStatic
        @Implementation
        fun isVisible(@Suppress("UNUSED_PARAMETER") testo: CharSequence): Boolean = true
    }
}

/** I contatti, riga per riga come li dà Android. Rispetta la scelta delle colonne e dei tipi, e niente altro. */
class Rubrica : ContentProvider() {
    private class Riga(val valori: Map<String, Any?>)
    private val righe = mutableListOf<Riga>()

    fun aggiungi(chiave: String, nome: String, vararg dati: Pair<String, String?>) = dati.forEach { (tipo, valore) ->
        righe += Riga(
            mapOf(Data.LOOKUP_KEY to chiave, Data.DISPLAY_NAME_PRIMARY to nome, Data.PHOTO_THUMBNAIL_URI to null, Data.MIMETYPE to tipo, Data._ID to righe.size + 1L, Data.DATA1 to valore),
        )
    }

    override fun query(uri: Uri, colonne: Array<String>?, scelta: String?, argomenti: Array<String>?, ordine: String?): Cursor =
        MatrixCursor(colonne!!).apply { righe.filter { it.valori[Data.MIMETYPE] in argomenti!! }.forEach { r -> addRow(colonne.map { r.valori[it] }) } }

    override fun onCreate() = true
    override fun getType(uri: Uri): String? = null
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, scelta: String?, argomenti: Array<String>?) = 0
    override fun update(uri: Uri, values: ContentValues?, scelta: String?, argomenti: Array<String>?) = 0

    companion object {
        const val NUMERO = Phone.CONTENT_ITEM_TYPE
        const val POSTA = Email.CONTENT_ITEM_TYPE
        const val DITTA = Organization.CONTENT_ITEM_TYPE
    }
}
