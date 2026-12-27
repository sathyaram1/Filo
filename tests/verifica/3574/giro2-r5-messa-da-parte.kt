package red.filo.app.aree.condividere

import android.app.Application
import android.content.Context
import androidx.core.content.edit
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.archivio.RigaFrase
import red.filo.app.comune.archivio.allegatiInTesto
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.LimitiDelModello
import red.filo.app.comune.contratti.chi
import red.filo.app.finti.ServiziFinti

private object SoloTesti : Officina {
    override fun foto(da: File, a: File, limiti: LimitiDelModello) = throw IOException()
    override fun aPezzi(foto: File, limiti: LimitiDelModello, dove: (IntRange) -> File) = listOf(foto)
    override fun pagine(pdf: File) = 1
    override fun ridisegna(da: File, pagine: IntRange?, a: File, fatte: (Int) -> Unit) = Unit
}

@RunWith(AndroidJUnit4::class)
class Giro2CopieTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val ambito = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val servizi = ServiziFinti(app, ambito = ambito)
    private val argomenti = ArgomentiVeri(servizi, SoloTesti, Attese(poco = 50, ripensarci = 50, avanzi = 0)).apply { avvia() }

    @After
    fun spegni() = ambito.cancel()

    private fun condivisa(): Allegato {
        // Il tempo di mettersi in ascolto della barra: chi arriva prima non è mai stato visto uscirne.
        runBlocking { delay(300) }
        val chi = "file://" + argomenti.copia("messa-da-parte").apply { writeText("ciao") }.path
        return Allegato.File(chi, "nota.txt", "text/plain", 4, 1).also(servizi.bozza::allega).also { runBlocking { delay(300) } }
    }

    /** La forma è quella con cui la ricerca, su main, mette da parte ciò che era nella barra quando si esce da Filo. */
    @Test
    fun `r5 uscendo da Filo la cosa nella barra resta con la frase messa da parte`() {
        val nota = condivisa()
        val frase = JSONObject().put("testo", "cosa dice?").put("allegati", allegatiInTesto(listOf(nota))).put("lettere", false)
        app.getSharedPreferences("ricerca", Context.MODE_PRIVATE).edit(commit = true) { putString("frasi", JSONArray(listOf(frase)).toString()) }
        servizi.bozza.prendi()
        runBlocking { delay(1_500) }
        assertTrue("la copia è stata cancellata mentre la frase aspetta di essere ripresa", argomenti.copia(nota.chi).exists())
    }

    @Test
    fun `r6 tolta dal filo, una cosa non parte con la domanda che aspetta la rete`() {
        val nota = condivisa()
        runBlocking {
            servizi.filo.aggiungi(CosaNelFilo.Domanda("cosa dice?", listOf(nota)))
            servizi.archivio.frasi().aggiungi(RigaFrase(testo = "cosa dice?", allegati = allegatiInTesto(listOf(nota)), scritta = 1, evento = null, perche = ErroreModello.RETE))
        }
        servizi.bozza.prendi()
        argomenti.voci(nota).single { it.testo == "Togli dal filo" }.alTocco()
        runBlocking { delay(1_500) }
        assertEquals("la frase che partirà la nomina ancora", 0, runBlocking { servizi.archivio.frasi().quanteCon("messa-da-parte") })
    }
}
