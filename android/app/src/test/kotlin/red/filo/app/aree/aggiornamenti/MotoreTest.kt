package red.filo.app.aree.aggiornamenti

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlin.random.Random
import kotlinx.coroutines.runBlocking
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import mockwebserver3.SocketEffect
import okio.Buffer
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.FiloApp
import red.filo.app.comune.SenzaAree

private const val NOSTRA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
private const val ALTRUI = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

/** Il server è finto, i file sono veri: cosa succede con tutto ciò che può essere pubblicato, o arrivare storto. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class MotoreTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val apk = Random(1).nextBytes(300_000)
    private val server = MockWebServer().apply { start() }
    private val chiesti = mutableListOf<String>()
    private val note = mutableListOf<String>()

    /** Ciò che sta sul server, e ciò che si trova dentro al file. */
    private inner class Mondo {
        var versione = 5
        var firma = NOSTRA
        var firmaNelFile = NOSTRA
        var versioneNelFile = 5L
        var sha256 = apk.impronta()
        var dimensione = apk.size
        var arrivano = apk
        var androidMinimo = 26
        var scheda: () -> MockResponse = { MockResponse.Builder().body(testo()).build() }
        var siRompe = 0

        /** Si esce di casa a scaricamento cominciato: cade il Wi-Fi e restano i dati mobili. */
        var esce = false
        var aConsumo = false
        var libero = 10_000_000_000L

        fun testo() = JSONObject().put("versione", versione).put("nome", "0.0.$versione").put("file", "Filo-$versione.apk").put("url", "https://altrove.esempio/malevolo.apk")
            .put("sha256", sha256).put("dimensione", dimensione).put("firma", firma).put("androidMinimo", androidMinimo).put("novita", "La riga | non si sposta più").toString()
    }

    private var mondo = Mondo()

    init {
        app.applicationInfo.sourceDir = File(app.filesDir, "installata.apk").apply { writeText("la versione di adesso") }.path
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val da = request.headers["Range"]?.removePrefix("bytes=")?.removeSuffix("-")?.toInt()
                chiesti += request.url.encodedPath + (da?.let { " da $it" } ?: "")
                if (request.url.encodedPath == "/filo-android.json") return mondo.scheda()
                if (request.url.encodedPath != "/Filo-${mondo.versione}.apk") return MockResponse(code = 404)
                val risposta = MockResponse.Builder().code(if (da == null) 200 else 206).body(Buffer().write(mondo.arrivano, da ?: 0, mondo.arrivano.size - (da ?: 0)))
                if (mondo.siRompe > 0) risposta.onResponseBody(SocketEffect.CloseSocket()).also { mondo.siRompe-- }
                return risposta.build()
            }
        }
    }

    private fun motore(installata: Long = 4) = Motore(
        app, server.url("").toString().removeSuffix("/"), Pacchetto(app.packageName, installata, "0.0.$installata", setOf(NOSTRA)),
        leggi = { Pacchetto(app.packageName, mondo.versioneNelFile, "0.0.${mondo.versioneNelFile}", setOf(mondo.firmaNelFile)) },
        spazio = { mondo.libero }, aConsumo = { mondo.aConsumo || mondo.esce && file().any { it.endsWith(".parte") } }, attesa = 0,
    ) { note += it }

    private fun file() = File(app.noBackupFilesDir, "aggiornamenti").list().orEmpty().toSet()

    @After
    fun chiudi() = server.close()

    /** [frase]: cosa si legge nella pagina; [detto]: cosa resta scritto nel filo; [scarica]: se il file è stato chiesto. */
    private class Caso(val nome: String, val frase: String?, val detto: String? = null, val scarica: Boolean = false, val aMano: Boolean = true, val prepara: Mondo.() -> Unit)

    private val sbagliato = "Ho scaricato Filo 0.0.5 ma il file non era quello giusto. L'ho buttato, non è stato installato niente"

    @Test
    fun `solo la versione giusta diventa pronta, e una che non va si butta e si dice una volta`() {
        val casi = listOf(
            Caso("nessuna novità", "Hai già l'ultima") { versione = 4 },
            Caso("una più vecchia", "Hai già l'ultima") { versione = 3 },
            Caso("tagliato", "$sbagliato · Riprova", sbagliato, scarica = true) { arrivano = apk.copyOf(200_000) },
            Caso("più grande", "$sbagliato · Riprova", sbagliato, scarica = true) { arrivano = apk + apk },
            Caso("impronta sbagliata", "$sbagliato · Riprova", sbagliato, scarica = true) { arrivano = Random(2).nextBytes(apk.size) },
            Caso("firma diversa nel file", "$sbagliato · Riprova", sbagliato, scarica = true) { firmaNelFile = ALTRUI },
            Caso("vecchia proposta come nuova", "$sbagliato · Riprova", sbagliato, scarica = true) { versioneNelFile = 3 },
            Caso("firma diversa nella scheda", "Filo 0.0.5 non ha la stessa firma del Filo che hai. Non l'ho scaricato · Riprova", "Filo 0.0.5 non ha la stessa firma") { firma = ALTRUI },
            Caso("poco spazio", "Filo 0.0.5 non ci sta: servono 51 MB, ne hai 40 · Riprova", "Filo 0.0.5 non ci sta: servono 51 MB, ne hai 40") { libero = 40_000_000 },
            Caso("Android vecchio", "Filo 0.0.5 vuole un Android più recente di quello di questo telefono · Riprova") { androidMinimo = 99 },
            Caso("coi dati mobili, a mano", "C'è Filo 0.0.5, 1 MB · Scarica coi dati mobili") { aConsumo = true },
            Caso("coi dati mobili, da solo", null, aMano = false) { aConsumo = true },
            Caso("niente di pubblicato", "Non riesco a controllare · Riprova") { scheda = { MockResponse(code = 404) } },
            Caso("la scheda è una pagina qualunque", "Non riesco a controllare · Riprova") { scheda = { MockResponse(body = "<html>Accedi al Wi-Fi</html>") } },
            Caso("una scheda che non finisce", "Non riesco a controllare · Riprova") { scheda = { MockResponse(body = "{".repeat(400_000)) } },
        )
        for (caso in casi) {
            mondo = Mondo().apply(caso.prepara)
            app.getSharedPreferences("aggiornamenti", 0).edit().clear().commit()
            chiesti.clear()
            note.clear()
            val motore = motore()
            repeat(2) { runBlocking { motore.cerca(caso.aMano) } }
            assertEquals(caso.nome, caso.frase, fraseDi(motore.passo.value, motore.pronta.value))
            assertNull(caso.nome, motore.pronta.value)
            assertEquals("${caso.nome}: $note", if (caso.detto == null) 0 else 1, note.size)
            caso.detto?.let { assertTrue("${caso.nome}: $note", note.single().startsWith(it)) }
            assertEquals("${caso.nome}: $chiesti", caso.scarica, chiesti.any { it.startsWith("/Filo-") })
            assertEquals(caso.nome, emptySet<String>(), file())
        }
    }

    @Test
    fun `una novità diventa pronta, resta dopo un riavvio, e quella di adesso si mette da parte`() = runBlocking {
        val motore = motore()
        assertTrue(motore.cerca(aMano = false))
        assertEquals("Filo 0.0.5 pronto · Installa", fraseDi(motore.passo.value, motore.pronta.value))
        val dopo = motore()
        assertEquals(5, dopo.pronta.value?.versione)
        assertArrayEquals(apk, dopo.daInstallare()!!.readBytes())
        assertEquals("la versione di adesso", dopo.prima()!!.file.readText())
        assertNull("finché non si aggiorna non c'è dove tornare", dopo.daRimettere())
        dopo.cerca(aMano = true)
        assertEquals("la seconda volta non si riscarica", 1, chiesti.count { it.startsWith("/Filo-") })
        assertEquals(emptyList<String>(), note)
    }

    @Test
    fun `uno scaricamento interrotto riprende da dov'era`() = runBlocking {
        mondo.siRompe = 1
        val motore = motore()
        motore.cerca(aMano = false)
        assertEquals(5, motore.pronta.value?.versione)
        assertTrue("$chiesti", Regex("/Filo-5.apk da [1-9]\\d*").matches(chiesti.last()))
        assertArrayEquals(apk, motore.daInstallare()!!.readBytes())
    }

    @Test
    fun `la rete che non regge fa riprovare presto, senza buttare ciò che è arrivato`() = runBlocking {
        mondo.siRompe = 3
        val motore = motore()
        assertFalse(motore.cerca(aMano = false))
        assertEquals("Lo scaricamento si è interrotto · Riprova", fraseDi(motore.passo.value, motore.pronta.value))
        assertTrue(motore.cerca(aMano = false))
        assertEquals(5, motore.pronta.value?.versione)
    }

    @Test
    fun `una versione ritirata o sostituita non si installa più, e un file toccato dopo si butta`() = runBlocking {
        val motore = motore().apply { cerca(aMano = false) }
        mondo.versione = 4
        motore.cerca(aMano = false)
        assertNull(motore.pronta.value)
        assertFalse("${file()}", "nuova-5.apk" in file())

        mondo.versione = 6
        mondo.versioneNelFile = 6
        motore.cerca(aMano = false)
        assertEquals(6, motore.pronta.value?.versione)
        File(app.noBackupFilesDir, "aggiornamenti/nuova-6.apk").writeBytes(Random(3).nextBytes(apk.size))
        assertNull(motore.daInstallare())
        assertNull(motore.pronta.value)
        assertTrue("$note", note.single().startsWith("Il file di Filo 0.0.6 non era più quello giusto"))
    }

    @Test
    fun `aggiornato, si racconta una volta cosa cambia e si può tornare a quella di prima`() = runBlocking {
        motore().apply { appenaAggiornata(); cerca(aMano = false) }
        assertFalse("chiuso e riaperto senza installare", motore().appenaAggiornata())
        val nuovo = motore(installata = 5)
        assertTrue(nuovo.appenaAggiornata())
        assertEquals("La riga | non si sposta più", nuovo.novitaDiAdesso)
        nuovo.detto()
        assertFalse(motore(installata = 5).appenaAggiornata())
        assertEquals("0.0.4" to setOf("prima-4.apk"), nuovo.daRimettere()?.nome to file())
        assertNull(nuovo.pronta.value)
    }

    @Test
    fun `chi salta più versioni legge le novità di tutte, anche dopo un altro controllo`() = runBlocking {
        val scritte = JSONArray(listOf(7 to "Settima", 6 to "Sesta", 4 to "Quarta").map { (v, n) -> JSONObject().put("versione", v).put("novita", n) })
        mondo.versione = 8
        mondo.versioneNelFile = 8
        mondo.scheda = { MockResponse(body = JSONObject(mondo.testo()).put("novita", "Correzioni e miglioramenti (#9).").put("scritte", scritte).toString()) }
        val prima = motore().apply { appenaAggiornata(); cerca(aMano = false) }
        assertEquals("Settima\nSesta", prima.pronta.value?.novita)
        val nuovo = motore(installata = 8)
        assertTrue(nuovo.appenaAggiornata())
        assertEquals("Settima\nSesta", nuovo.novitaDiAdesso)
        nuovo.cerca(aMano = true)
        assertEquals("Settima\nSesta", nuovo.novitaDiAdesso)
    }

    @Test
    fun `se il Wi-Fi cade a metà e restano i dati mobili, il resto non si scarica senza un sì`() = runBlocking {
        for (aMano in listOf(true, false)) {
            app.getSharedPreferences("aggiornamenti", 0).edit().clear().commit()
            File(app.noBackupFilesDir, "aggiornamenti").deleteRecursively()
            chiesti.clear()
            mondo = Mondo().apply { siRompe = 1; esce = true }
            val motore = motore()
            assertEquals("chi l'ha chiesto risponde, il giro da solo riprova", aMano, motore.cerca(aMano))
            assertEquals("C'è Filo 0.0.5, 1 MB · Scarica coi dati mobili", fraseDi(motore.passo.value, motore.pronta.value))
            assertEquals("$chiesti", 1, chiesti.count { it.startsWith("/Filo-") })
            if (aMano) motore.cerca(aMano = true, pagando = true) else { mondo.esce = false; motore.cerca(aMano = false) }
            assertEquals(5, motore.pronta.value?.versione)
            assertTrue("si riparte da dov'era: $chiesti", " da " in chiesti.last())
        }
    }

    @Test
    fun `chi ha installato il file a mano legge cosa cambia dopo il primo controllo`() = runBlocking {
        val motore = motore(installata = 5)
        assertNull(motore.novitaDiAdesso)
        motore.cerca(aMano = true)
        assertEquals("Hai già l'ultima", fraseDi(motore.passo.value, motore.pronta.value))
        assertEquals("La riga | non si sposta più", motore.novitaDiAdesso)
    }

    @Test
    fun `con la casa di riserva accesa la versione rotta non prende il posto di quella che andava`() = runBlocking {
        motore().cerca(aMano = false)
        assertEquals("prima-4.apk", motore(installata = 5).daRimettere()?.file?.name)
        File(app.applicationInfo.sourceDir).writeText("la versione rotta")
        val riserva = (app as FiloApp).riserva
        repeat(2) { riserva.siRompe(IllegalStateException()) }
        riserva.allAvvio()
        assertTrue(riserva.accesa)

        mondo.versione = 6
        mondo.versioneNelFile = 6
        val rotta = motore(installata = 5)
        rotta.cerca(aMano = true)
        assertEquals("la versione corretta si trova", 6, rotta.pronta.value?.versione)
        assertEquals("0.0.4" to "la versione di adesso", rotta.daRimettere()?.run { nome to this.file.readText() })
    }
}
