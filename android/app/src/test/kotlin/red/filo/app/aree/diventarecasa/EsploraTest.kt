package red.filo.app.aree.diventarecasa

import android.app.AppOpsManager
import android.app.Application
import android.os.PowerManager
import android.os.Process
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.ServiziFinti

/** Esplorazione del verificatore: stampa ciò che la riga dice. */
@RunWith(AndroidJUnit4::class)
class EsploraTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi = ServiziFinti(app, listOf(DiventareCasa))
    private val guarda = CoroutineScope(Dispatchers.Default + Job())
    private val riga = MutableStateFlow<List<Proposta>?>(null)

    private fun dico(cosa: String) = runBlocking { delay(700); println("[E] $cosa → ${riga.value?.map { it.testo }}") }
    private fun tocca() = guarda.launch { riga.value!!.first().alTocco() }.let { dico("tocco") }

    @Test
    fun `installata da un file, notifiche bloccate`() {
        println("[E] API ${android.os.Build.VERSION.SDK_INT}")
        shadowOf(app.getSystemService(AppOpsManager::class.java)).setMode("android:access_restricted_settings", Process.myUid(), app.packageName, AppOpsManager.MODE_ERRORED)
        servizi.permessi.risposta = StatoPermesso.NEGATO
        servizi.permessi.stati[Permesso.USO_DELLE_APP] = StatoPermesso.DATO
        guarda.launch { Avvisi(servizi).proposte.collect { riga.value = it } }
        dico("avvio")
        repeat(3) { tocca() }
        val voce = servizi.aree.vociDiPagina.single { it.testo == "Legge le notifiche" }
        println("[E] pagina prima: ${voce.prima()}")
        guarda.launch { voce.alTocco() }; runBlocking { delay(300) }
        println("[E] pagina dopo un no: ${voce.prima()}")
        tocca()
        println("[E] aperta ${shadowOf(app).nextStartedActivity}")
        Ritorni.segna(); dico("tornato dalla scheda")
        shadowOf(app.getSystemService(AppOpsManager::class.java)).setMode("android:access_restricted_settings", Process.myUid(), app.packageName, AppOpsManager.MODE_ALLOWED)
        servizi.permessi.risposta = StatoPermesso.DATO
        tocca(); dico("dopo"); runBlocking { delay(5500) }; dico("poi")
    }

    @Test
    fun `mi ero bloccato, e il buco`() {
        for (p in listOf(Permesso.USO_DELLE_APP, Permesso.NOTIFICHE, Permesso.CASA)) servizi.permessi.stati[p] = StatoPermesso.DATO
        val r = Riserva(app)
        repeat(2) { r.siRompe(IllegalStateException("x")) }
        r.allAvvio(); r.riprova(); r.avvioBuono()
        guarda.launch { Avvisi(servizi).proposte.collect { riga.value = it } }
        dico("guarita"); tocca()
        println("[E] pila ${servizi.navigazione.pila.value}")
        val f = app.getSharedPreferences("battito", 0)
        val ora = System.currentTimeMillis()
        f.edit().putLong("da", ora - 4 * 3_600_000).putLong("a", ora - 3_600_000).commit()
        Ritorni.segna(); dico("buco"); tocca()
        println("[E] aperta ${shadowOf(app).nextStartedActivity}")
        Ritorni.segna(); dico("tornato senza sì"); tocca()
        shadowOf(app.getSystemService(PowerManager::class.java)).setIgnoringBatteryOptimizations(app.packageName, true)
        Ritorni.segna(); dico("tornato col sì"); runBlocking { delay(5500) }; dico("poi")
        f.edit().putLong("da", ora - 2 * 3_600_000).putLong("a", ora).putBoolean("detto", false).commit()
        Ritorni.segna(); dico("secondo buco, già senza limiti"); tocca(); tocca(); println("[E] aperta ${shadowOf(app).nextStartedActivity}"); Ritorni.segna(); dico("tornato")
        println("[E] motorola: ${RestareAttivo(app, "motorola").guida}")
    }
}
