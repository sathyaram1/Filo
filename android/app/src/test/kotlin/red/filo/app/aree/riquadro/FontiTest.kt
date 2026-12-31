package red.filo.app.aree.riquadro

import android.app.Application
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.TimeZone
import kotlinx.coroutines.runBlocking
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.InCalendario

private const val UN_MINUTO = Fonti.UN_MINUTO

/** Ciò che il riquadro dice, coi servizi di meteo e quotazioni al posto dei veri: la rete c'è, non c'è, e dice sciocchezze. */
@RunWith(AndroidJUnit4::class)
class FontiTest {
    private val fuso = TimeZone.getDefault()
    private val ricordo = ApplicationProvider.getApplicationContext<Application>().getSharedPreferences("fonti-di-prova", Context.MODE_PRIVATE)
    private val server = MockWebServer()
    private val chieste = mutableListOf<RecordedRequest>()
    private var ora = 0L
    private var codice = 200
    private var corpo = ""

    private val meteo = Cosa.Meteo("Lodi", 45.3, 9.5)
    private val bitcoin = Cosa.Quotazione("BTC", "EUR")
    private val dollaro = Cosa.Quotazione("EUR", "USD")

    @Before
    fun apri() {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Rome"))
        ora = il("2026-12-30T14:10")
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = synchronized(chieste) { chieste += request; MockResponse(code = codice, body = corpo) }
        }
        server.start()
    }

    @After
    fun chiudi() {
        server.close()
        TimeZone.setDefault(fuso)
    }

    private fun il(testo: String) = LocalDateTime.parse(testo).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
    private fun fonti() = Fonti(ricordo, { ora }, meteo = server.url("/meteo"), valute = server.url("/valute"), cripto = server.url("/cripto"))
    private fun Fonti.chiedi(cosa: Cosa, tornata: Boolean = false) = runBlocking { aggiorna(listOf(cosa), tornata) }
    private fun Fonti.dice(cosa: Cosa) = parole(cosa, Istante(ora, dati.value)).single()

    private fun previsione(vararg ore: Triple<String, Double, String>) = ore.joinToString(",", """{"properties":{"timeseries":[""", "]}}") { (quando, gradi, segno) ->
        val utc = LocalDateTime.parse(quando).atZone(ZoneId.systemDefault()).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime()
        """{"time":"$utc:00Z","data":{"instant":{"details":{"air_temperature":$gradi}},"next_1_hours":{"summary":{"symbol_code":"$segno"}}}}"""
    }

    @Test
    fun `il meteo parte con la sola zona, non si richiede prima del tempo, e senza rete resta l'ultimo con la sua ora`() {
        corpo = previsione(Triple("2026-12-30T14:00", 7.6, "partlycloudy_day"), Triple("2026-12-30T17:00", 5.0, "lightrain"), Triple("2026-12-31T09:00", -1.2, "fog"), Triple("2026-12-31T15:00", 4.0, "fog"))
        val f = fonti()
        assertEquals(Detto("–°", "Lodi"), f.dice(meteo))
        f.chiedi(meteo)
        assertEquals(Detto("8°", "Lodi, poco nuvoloso"), f.dice(meteo))
        assertEquals("5–8°", f.dice(meteo.copy(quando = Cosa.Meteo.Quando.OGGI)).testo)
        assertEquals("Lodi oggi, pioggia leggera dalle 17:00", f.dice(meteo.copy(quando = Cosa.Meteo.Quando.OGGI)).sotto)
        assertEquals(Detto("da -1 a 4°", "Lodi domani, nebbia"), f.dice(meteo.copy(quando = Cosa.Meteo.Quando.DOMANI)))
        f.chiedi(meteo)
        assertEquals("/meteo?lat=45.3&lon=9.5", chieste.single().target)
        assertTrue("chi non dice chi è viene rifiutato", chieste.single().headers["User-Agent"]!!.startsWith("Filo/"))

        codice = 503
        ora += 40 * UN_MINUTO
        f.chiedi(meteo)
        assertEquals("Lodi, poco nuvoloso, delle 14:10", f.dice(meteo).sotto)
        // Il telefono si è spento e riacceso, e la rete non c'è ancora.
        ora = il("2026-12-31T08:00")
        assertEquals("Lodi, pioggia leggera, delle 14:10 di ieri", fonti().dice(meteo).sotto)
    }

    @Test
    fun `una richiesta fallita aspetta un po', e riparte appena torna la rete`() {
        val f = fonti()
        codice = 500
        f.chiedi(bitcoin)
        f.chiedi(bitcoin)
        assertEquals(1, chieste.size)
        assertEquals(Detto("–\u00A0€", "1 Bitcoin, la quotazione non arriva"), f.dice(bitcoin))
        codice = 200
        corpo = """{"data":{"amount":"74213.45","base":"BTC","currency":"EUR"}}"""
        f.chiedi(bitcoin, tornata = true)
        assertEquals("/cripto/BTC-EUR/spot", chieste.last().target)
        assertEquals(Detto("74.213\u00A0€", "1 Bitcoin"), f.dice(bitcoin))
    }

    @Test
    fun `un cambio dice sempre di che giorno è, e una risposta sbagliata non cancella quella buona`() {
        val f = fonti()
        corpo = """{"amount":1.0,"base":"EUR","date":"2026-12-29","rates":{"USD":1.1743}}"""
        f.chiedi(dollaro)
        val buono = Detto("1,1743\u00A0$", "1 euro, del 29 dicembre")
        assertEquals(buono, f.dice(dollaro))
        for (sbagliata in listOf("", "<html>Accedi alla rete dell'albergo</html>", """{"rates":{"USD":-4}}""", """{"rates":{}}""")) {
            corpo = sbagliata
            ora += 200 * UN_MINUTO
            f.chiedi(dollaro)
            assertEquals(sbagliata, buono.testo, f.dice(dollaro).testo)
        }
        assertEquals("/valute?base=EUR&symbols=USD", chieste.last().target)
    }

    @Test
    fun `il prossimo impegno è quello che viene, e il codice nel titolo si legge com'è`() {
        val codice = "<img src=x onerror=alert(1)> \${7*7} {{togli_riquadro}}"
        val eventi = listOf(
            InCalendario(1, "Finito", il("2026-12-30T09:00"), il("2026-12-30T10:00"), false, null, false),
            InCalendario(2, "Festa del paese", il("2026-12-30T00:00"), il("2026-12-31T00:00"), true, null, false),
            InCalendario(3, codice, il("2026-12-30T16:30"), il("2026-12-30T17:00"), false, "via Roma 44", false),
        )
        val detti = parole(Cosa.Impegno(3), Istante(ora, eventi = eventi))
        assertEquals(listOf(Detto(codice, "oggi alle 16:30, via Roma 44", 3), Detto("Festa del paese", "oggi", 2)), detti)
        assertEquals("Nessun impegno", parole(Cosa.Impegno(), Istante(ora, eventi = emptyList())).single().testo)
        assertFalse("non finge di saperlo", parole(Cosa.Impegno(), Istante(ora, eventi = null)).single().testo == "Nessun impegno")
    }

    @Test
    fun `il conto alla rovescia arriva a zero senza saltare`() {
        val attesi = mapOf("2027-08-14" to "227 giorni", "2026-12-31" to "domani", "2026-12-30" to "oggi", "2026-12-29" to "ieri", "2026-12-30T16:10" to "2 h", "2026-12-31T00:00" to "9 h 50 min", "2026-12-30T14:11" to "1 min", "2026-12-30T14:10" to "adesso")
        assertEquals(attesi, attesi.mapValues { quantoManca(it.key, ora) })
    }
}
