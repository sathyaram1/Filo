package red.filo.app.aree.ascolto

import android.app.Application
import android.app.NotificationManager
import android.content.ComponentName
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.Componente
import red.filo.app.comune.archivio.RigaTempo.Cosa
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.servizi

/** Una notifica vera, mandata da un'altra app (la shell): Filo la registra, e nella tendina resta com'era. */
@RunWith(AndroidJUnit4::class)
class AscoltoSulTelefonoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi = app.servizi
    private val registro = Ascolto.registro(servizi)
    private val servizio = ComponentName(app, ServizioAscolto::class.java).flattenToString()

    private fun shell(comando: String): String = InstrumentationRegistry.getInstrumentation().uiAutomation.executeShellCommand(comando)
        .let { android.os.ParcelFileDescriptor.AutoCloseInputStream(it).bufferedReader().use { r -> r.readText() } }

    /** Ciò che Android ha scritto dell'ascolto: l'aggancio lo decide lui. */
    private fun diario() = shell("logcat -d").lines()
        .filter { r -> "ServizioAscolto" in r || " Filo " in r || "AndroidRuntime" in r || ("NotificationListeners" in r && "filo" in r) }
        .joinToString("\n") { it.take(260) }.takeLast(9000)

    private fun finche(cosa: String, vero: () -> Boolean) {
        val fine = System.currentTimeMillis() + 20_000
        while (!vero()) {
            if (System.currentTimeMillis() > fine) {
                // Il telefono finto sta in GitHub e muore con la corsa: ciò che serve a capire va nel messaggio.
                val scritte = runBlocking { registro.finito(); servizi.archivio.notifiche().pagina(0, 1000) }.map { "${it.pacchetto}/${it.titolo}/${it.testo}/${it.fine}" }
                fail("mai successo: $cosa | comandi: $risposte | scritte: $scritte | registro: ${diario()}".replace("\n", " ¶ "))
            }
            Thread.sleep(100)
        }
    }

    private fun registrate() = runBlocking { registro.finito(); servizi.archivio.notifiche().pagina(0, 1000) }.filter { it.pacchetto == "com.android.shell" }
    private val risposte = mutableListOf<String>()
    private fun manda(nome: String, testo: String) { risposte += shell("${daShell}cmd notification post -t Prova $nome $testo").trim() }

    /** Con adb da root il comando non ha un'app a cui dare la notifica, e la perde in silenzio. */
    private val daShell by lazy { if (shell("id -u").trim() == "0") "su shell " else "" }

    @After
    fun spegni() {
        shell("cmd notification disallow_listener $servizio")
        servizi.componenti.spegni(Componente.ASCOLTO)
        // Il permesso degli avvisi resta: toglierlo ucciderebbe l'app, e con lei le prove che seguono.
    }

    @Test
    fun unaNotificaVeraSiRegistraERestaNellaTendina() {
        // Prima dell'aggancio: è già nella tendina quando Filo comincia.
        manda("prima", "GiaQui")
        servizi.componenti.accendi(Componente.ASCOLTO)
        shell("cmd notification allow_listener $servizio")
        finche("il permesso") { servizi.permessi.stato(Permesso.NOTIFICHE) == StatoPermesso.DATO }
        finche("agganciato") { registro.agganciato }
        finche("quella che c'era già") { registrate().any { it.testo == "GiaQui" } }

        // Coi due punti: «Scaricato20» da solo ha la forma di un codice, e Filo lo coprirebbe.
        manda("dopo", "Scaricato:10")
        manda("dopo", "Scaricato:20")
        manda("codice", "codice:482913")
        finche("le due nuove") { registrate().size == 3 }
        finche("aggiornata") { registrate().any { it.testo == "Scaricato:20" } }
        assertTrue(registrate().none { "482913" in "${it.titolo} ${it.testo}" })
        assertEquals("nessuna è stata tolta", 3, registrate().count { it.fine == null })
        val tendina = shell("dumpsys notification --noredact")
        for (nome in listOf("prima", "dopo", "codice")) assertTrue("$nome è ancora nella tendina", "com.android.shell|2020|$nome|" in tendina)

        // Il tempo per toglierla si misura su una di Filo, che poi non resta.
        if (servizi.permessi.stato(Permesso.AVVISI) != StatoPermesso.DATO) shell("pm grant ${app.packageName} android.permission.POST_NOTIFICATIONS")
        app.getSharedPreferences("ascolto", 0).edit().remove("prova_true").remove("prova_false").commit()
        manda("ultima", "Ancora")
        finche("misurato quanto ci vuole a toglierla") { runBlocking { registro.finito(); servizi.archivio.ascolto().tempi().first() }.any { it.cosa == Cosa.TOLTA } }
        assertEquals(0, app.getSystemService(NotificationManager::class.java).activeNotifications.size)
    }
}
