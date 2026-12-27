package red.filo.app.comune

import org.junit.Assert.assertEquals
import org.junit.Test
import red.filo.app.comune.Navigazione.Posto
import red.filo.app.comune.contratti.Allegato

class NavigazioneTest {
    private val navigazione = Navigazione()
    private fun nomi() = navigazione.pila.value.map { it.schermata }

    @Test
    fun `si apre, si torna indietro e il fondo resta la casa`() {
        navigazione.apri("filo")
        repeat(2) { navigazione.apri("app", "bussola") }
        assertEquals(listOf("casa", "filo", "app"), nomi())
        navigazione.indietro()
        assertEquals(listOf("casa", "filo"), nomi())
        repeat(5) { navigazione.indietro() }
        assertEquals(listOf("casa"), nomi())
    }

    @Test
    fun `da un punto del filo aperto stando nel filo, indietro torna alla casa`() {
        for (punto in listOf(null, "20 spesa", "40 spesa", null)) navigazione.apri(Navigazione.FILO, punto)
        assertEquals(listOf("casa", "filo"), nomi())
        navigazione.indietro()
        assertEquals(listOf("casa"), nomi())
    }

    @Test
    fun `aprire la casa, o tornarci, svuota la pila`() {
        navigazione.apri("filo")
        navigazione.apri(Navigazione.CASA)
        assertEquals(listOf("casa"), nomi())
        navigazione.apri("filo")
        navigazione.allaBase()
        assertEquals(listOf("casa"), nomi())
    }

    @Test
    fun `la pila si ritrova dopo che Android ha chiuso l'app, ma non copre una richiesta nuova`() {
        navigazione.apri("filo")
        navigazione.apri("app", "bussola")
        val ricordata = navigazione.inTesto()
        val dopo = Navigazione().apply { rimettiDaTesto(ricordata) }
        assertEquals(listOf(Posto("casa"), Posto("filo"), Posto("app", "bussola")), dopo.pila.value)
        val occupata = Navigazione().apply { apri("condivisa"); rimettiDaTesto(ricordata) }
        assertEquals(listOf("casa", "condivisa"), occupata.pila.value.map { it.schermata })
        for (storta in listOf(emptyList(), listOf("filo", null))) assertEquals(listOf(Posto("casa")), Navigazione().apply { rimettiDaTesto(storta) }.pila.value)
    }

    @Test
    fun `la bozza tiene testo e allegati finché qualcuno la prende, e la prende uno solo`() {
        val bozza = Bozza()
        val link = Allegato.Link("https://esempio.it")
        bozza.scrivi("Riassumi")
        repeat(2) { bozza.allega(link) }
        bozza.allega(Allegato.Testo("x"))
        bozza.togli(Allegato.Testo("x"))
        assertEquals(Bozza.Contenuto("Riassumi", listOf(link)), bozza.prendi())
        assertEquals(Bozza.Contenuto(), bozza.prendi())
    }

    @Test
    fun `usciti prima che la tastiera si apra, la volta dopo Filo si apre sulla casa e non a scrivere`() {
        val bozza = Bozza()
        bozza.allega(Allegato.Link("https://esempio.it"))
        assertEquals(true, bozza.vuoleLaTastiera.value)
        bozza.mettiDaParte()
        assertEquals(false, bozza.vuoleLaTastiera.value)
    }
}
