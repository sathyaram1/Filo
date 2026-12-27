package red.filo.app.aree.dati

import android.Manifest
import android.app.Application
import android.content.Context
import android.content.ContextWrapper
import android.content.pm.PackageManager
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.ServiziVeri
import red.filo.app.aree.qr.Codici
import red.filo.app.aree.qr.Mosse
import red.filo.app.aree.qr.Sguardo
import red.filo.app.comune.archivio.RigaCodice
import red.filo.app.comune.contratti.CosaNelFilo

/** Va in `android/app/src/test/kotlin/red/filo/app/aree/dati/`. */
@RunWith(AndroidJUnit4::class)
@Config(application = AppConDati::class)
class Giro4R1 {
    private val app = ApplicationProvider.getApplicationContext<Application>()

    @After
    fun dimentica() { Cancellazione.esito = null }

    private fun restituiti(vararg dati: String): Set<String> {
        shadowOf(app).grantPermissions(*dati)
        val restituiti = mutableSetOf<String>()
        val contesto = object : ContextWrapper(app) {
            override fun checkSelfPermission(permesso: String) = if (permesso in dati) PackageManager.PERMISSION_GRANTED else PackageManager.PERMISSION_DENIED
            override fun revokeSelfPermissionsOnKill(permessi: Collection<String>) { restituiti += permessi }
        }
        Cancellazione.riparti = {}
        val servizi = ServiziVeri(app, listOf(Dati))
        Cancellazione.conferma(servizi, null)
        Cancellazione.completa(contesto)
        return restituiti
    }

    @Test
    fun `r1 chi ha dato tutte le foto le riprende tutte con Cancella tutto`() =
        assertEquals(setOf(TUTTE, ALCUNE), restituiti(TUTTE, ALCUNE))

    @Test
    fun `r1 chi ha dato solo alcune foto le riprende con Cancella tutto`() = assertEquals(setOf(ALCUNE), restituiti(ALCUNE))

    @Test
    fun `sonda i codici rimessi su un telefono già usato restano nel loro giorno`() = runBlocking {
        val copia = File(app.cacheDir, "sonda.zip")
        val servizi = ServiziVeri(app, listOf(Dati))
        fun codice(giorno: String, quando: Long, testo: String) = RigaCodice(quando = quando, giorno = giorno, da = RigaCodice.Da.FOTOCAMERA, testo = testo)
        suspend fun giorno(giorno: String, quando: Long, testo: String) {
            servizi.archivio.codici().aggiungi(codice(giorno, quando, testo))
            servizi.archivio.codici().conta(giorno, 1, 900)
            servizi.archivio.codici().scriviEvento(giorno, servizi.filo.aggiungi(CosaNelFilo.Gruppo("Codice letto: $testo", 1, emptyList(), riferimento = giorno, schermata = "codici_qr", soloQui = true)).id)
        }
        giorno("2026-09-20", 1_789_900_000_000, "https://uno.esempio.it")
        giorno("2026-09-21", 1_790_000_000_000, "https://due.esempio.it")
        servizi.lavoriSuiDati.run { salva(Uri.fromFile(copia)); aspetta() }
        // Il telefono di adesso ha tolto quei giorni e ne ha altri: gli id si spostano.
        servizi.archivio.codici().giorni().first().forEach { g -> servizi.filo.togli(g.evento!!) }
        val codici = Codici(servizi, Mosse(app, Sguardo()))
        val segue = launch { codici.seguiIlFilo() }
        delay(1_500)
        assertEquals(emptyList<RigaCodice>(), servizi.archivio.codici().ultimi(10).first())
        giorno("2026-09-22", 1_790_100_000_000, "https://tre.esempio.it")
        servizi.lavoriSuiDati.run { leggi(Uri.fromFile(copia)); aspetta(); aggiungi(); aspetta() }
        delay(1_500)
        println("SONDA ${servizi.archivio.codici().giorni().first()} ${servizi.archivio.codici().ultimi(10).first()} ${servizi.filo.flusso().first()}")
        assertEquals(3, servizi.archivio.codici().ultimi(10).first().size)
        segue.cancel()
    }

    private companion object {
        const val TUTTE = Manifest.permission.READ_MEDIA_IMAGES
        const val ALCUNE = Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED
    }
}
