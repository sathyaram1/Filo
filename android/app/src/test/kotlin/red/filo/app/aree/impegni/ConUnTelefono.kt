package red.filo.app.aree.impegni

import android.app.Application
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Intent
import android.content.IntentFilter
import androidx.test.core.app.ApplicationProvider
import java.util.TimeZone
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Before
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowAlarmManager
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.fai
import red.filo.app.finti.ModelloFinto

/** Lunedì 28 dicembre 2026, le 10 a Roma, un telefono con le mappe. Il modello risponde ciò che dice la prova: quanto capisce lo misura BancoDegliImpegniTest. */
abstract class ConUnTelefono {
    private val fuso = TimeZone.getDefault()
    internal val modello = ModelloFinto(emptyList())
    internal lateinit var t: Telefonino
    protected val app: Application = ApplicationProvider.getApplicationContext()
    protected val avvisi: NotificationManager = app.getSystemService(NotificationManager::class.java)

    @Before
    fun prepara() {
        qui("Europe/Rome")
        val mappe = ComponentName("finta.mappe", "finta.mappe.Mappa")
        shadowOf(app.packageManager).apply {
            addActivityIfNotPresent(mappe)
            addIntentFilterForActivity(mappe, IntentFilter(Intent.ACTION_VIEW).apply { addCategory(Intent.CATEGORY_DEFAULT); addDataScheme("geo") })
        }
        ShadowAlarmManager.setCanScheduleExactAlarms(true)
        t = Telefonino(modello, il("2026-12-28T10:00"))
    }

    @After
    fun chiudi() {
        t.chiudi()
        TimeZone.setDefault(fuso)
    }

    protected fun qui(zona: String) = TimeZone.setDefault(TimeZone.getTimeZone(zona))

    /** Arriva un messaggio, e il modello ci legge [impegni]. */
    protected fun messaggio(testo: String, vararg impegni: String, chat: String = "Bruni", quando: Long = t.ora) {
        t.arriva(testo, chat, quando = quando)
        modello.pezzi = listOf(Pezzo.Testo("""{"perche":"","impegni":[${impegni.joinToString(",")}]}"""), Pezzo.Fine(ModelloFinto.CONSUMO))
        t.leggi()
    }

    protected fun letto(
        cosa: String, giorno: String, ora: String, tipo: String = "nuovo", di: String = "", certa: Boolean = true, parole: String = "", altre: String = "", luogo: String = "", zona: String = "", citta: String = "", settimane: Int = 0,
    ) = """{"tipo":"$tipo","di":"$di","cosa":"$cosa","giorno":"$giorno","settimane":$settimane,"ora":"$ora","certa":$certa,"parole":"$parole","altre":[$altre],"luogo":"$luogo","zona":"$zona","citta":"$citta"}"""

    protected fun testi() = t.proposte().map { it.testo }
    protected fun tocca(proposta: String) = runBlocking { t.proposte().first { it.testo == proposta }.alTocco() }
    protected fun suonata() = avvisi.activeNotifications.filter { it.tag?.startsWith("impegno:") == true }
    protected fun titolo() = suonata().single().notification.extras.getCharSequence("android.title").toString()
    protected fun azione(nome: String, vararg argomenti: Pair<String, Any>) = runBlocking { t.servizi.aree.azioni.first { it.nome == nome }.fai(JSONObject(argomenti.toMap()), t.ora) }
}
