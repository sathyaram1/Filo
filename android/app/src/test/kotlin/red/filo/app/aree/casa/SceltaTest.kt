package red.filo.app.aree.casa

import java.time.LocalDateTime
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import red.filo.app.comune.archivio.RigaUso
import red.filo.app.comune.contratti.AppInstallata
import red.filo.app.finti.appFinta

val ROMA: ZoneId = ZoneId.of("Europe/Rome")

/** Un'ora di dicembre 2026: il 14 è un lunedì. */
fun alle(giorno: Int, ora: Int, minuti: Int = 0): Long = LocalDateTime.of(2026, 12, giorno, ora, minuti).atZone(ROMA).toInstant().toEpochMilli()

val Treni = appFinta("Treni")
val Posta = appFinta("Posta")
val Mappe = appFinta("Mappe")
val Radio = appFinta("Radio")
val Video = appFinta("Video")
val Libri = appFinta("Libri")
val Giochi = appFinta("Giochi")
val Sveglia = appFinta("Sveglia")
val Musica = appFinta("Musica")
val DiMattina = listOf(Treni, Posta, Mappe, Radio)
val DiSera = listOf(Video, Libri, Giochi, Sveglia)
val TutteFinte = DiMattina + DiSera + Musica

/** Due settimane sempre uguali, dal 1° al 14: quattro app alle otto, altre quattro alle dieci di sera. */
fun dueSettimane(): List<RigaUso> = (1..14).flatMap { g ->
    DiMattina.mapIndexed { i, app -> RigaUso(pacchetto = app.pacchetto, quando = alle(g, 8, i)) } + DiSera.mapIndexed { i, app -> RigaUso(pacchetto = app.pacchetto, quando = alle(g, 22, i)) }
}

class SceltaTest {
    private fun prime(uso: List<RigaUso>, momento: Momento, comuni: List<String> = emptyList(), app: List<AppInstallata> = TutteFinte) =
        classifica(app, uso, comuni, momento).take(QUANTE).map { it.app }

    private fun valutate(vararg punti: Pair<AppInstallata, Double>) = punti.map { Valutata(it.first, it.second) }.sortedByDescending { it.punti }
    private fun List<AppInstallata?>.chiavi() = map { it?.chiave }

    @Test
    fun `la mattina ci sono le app della mattina, la sera quelle della sera`() {
        assertEquals(DiMattina.toSet(), prime(dueSettimane(), Momento(alle(15, 8, 10), fuso = ROMA)).toSet())
        assertEquals(DiSera.toSet(), prime(dueSettimane(), Momento(alle(15, 22, 10), fuso = ROMA)).toSet())
    }

    @Test
    fun `le cuffie, l'app chiusa prima e il giorno di festa spostano la scelta`() {
        val conCuffie = dueSettimane() + (1..14).map { RigaUso(pacchetto = Musica.pacchetto, quando = alle(it, 11), cuffie = true) }
        assertTrue(Musica in prime(conCuffie, Momento(alle(15, 9), cuffie = true, fuso = ROMA)))
        assertFalse(Musica in prime(conCuffie, Momento(alle(15, 9), cuffie = false, fuso = ROMA)))

        // Una volta su due, alla stessa ora: prima della radio la posta, prima della musica le mappe.
        val dopo = (7..14).map { RigaUso(pacchetto = if (it % 2 == 0) Radio.pacchetto else Musica.pacchetto, quando = alle(it, 15), prima = if (it % 2 == 0) Posta.pacchetto else Mappe.pacchetto) }
        assertEquals(Radio, prime(dopo, Momento(alle(15, 15), prima = Posta.pacchetto, fuso = ROMA)).first())
        assertEquals(Musica, prime(dopo, Momento(alle(15, 15), prima = Mappe.pacchetto, fuso = ROMA)).first())

        val festa = (7..18).map { RigaUso(pacchetto = if (it in 12..13) Giochi.pacchetto else Posta.pacchetto, quando = alle(it, 10)) }
        assertEquals("sabato", Giochi, prime(festa.filter { it.quando < alle(14, 0) }, Momento(alle(19, 10), fuso = ROMA)).first())
        assertEquals("venerdì", Posta, prime(festa, Momento(alle(18, 11), fuso = ROMA)).first())
    }

    @Test
    fun `senza dati ci sono telefono, messaggi, fotocamera e browser, e mai un'altra casa`() {
        val casa = appFinta("Casa di prima").copy(altraCasa = true)
        val comuni = listOf(Radio, Treni, Video, Posta)
        assertEquals(comuni, prime(emptyList(), Momento(alle(15, 9), fuso = ROMA), listOf(casa.pacchetto) + comuni.map { it.pacchetto }, TutteFinte + casa))
    }

    @Test
    fun `chi resta non si muove, e si cambia solo quando un'altra è chiaramente più probabile`() {
        val prima = listOf(Treni, Posta, Mappe, Radio).chiavi()
        // Posta e Radio restano, in ordine rovesciato; Treni e Mappe lasciano il posto.
        val dopo = posti(prima, valutate(Radio to 9.0, Video to 8.0, Posta to 7.0, Libri to 6.0, Treni to 1.0, Mappe to 0.5), emptyMap())
        assertEquals(listOf(Posta, Radio).chiavi(), listOf(dopo[1], dopo[3]))
        assertEquals(setOf(Video, Libri).map { it.chiave }.toSet(), setOf(dopo[0], dopo[2]))

        assertEquals("quasi pari", prima, posti(prima, valutate(Treni to 5.0, Posta to 5.0, Mappe to 5.0, Video to 5.5, Radio to 5.0), emptyMap()))
    }

    @Test
    fun `una bloccata resta al suo posto anche se nessuno la apre, e non compare due volte`() {
        val bloccate = mapOf(2 to Musica.chiave)
        val dopo = posti(listOf(Musica, Posta, Mappe, null).chiavi(), valutate(Treni to 9.0, Video to 8.0, Posta to 7.0, Musica to 0.0), bloccate)
        assertEquals(Musica.chiave, dopo[2])
        assertEquals(1, dopo.count { it == Musica.chiave })
        assertEquals("con quattro bloccate non si sceglie più niente", DiMattina.chiavi(), posti(DiSera.chiavi(), valutate(Video to 9.0), DiMattina.chiavi().withIndex().associate { it.index to it.value!! }))
    }

    @Test
    fun `l'elenco è in ordine di dizionario, coi nomi senza lettera in fondo e la gemella di lavoro dopo la sua`() {
        val elenco = inOrdine(listOf("zaino", "Èquo", "3 per te", "elica", "Fari", "Ago").map { appFinta(it) } + appFinta("Ago", lavoro = true))
        assertEquals(listOf("Ago", "Ago", "elica", "Èquo", "Fari", "zaino", "3 per te"), elenco.app.map { it.nome })
        assertEquals(listOf(false, true), elenco.app.take(2).map { it.lavoro })
        assertEquals(listOf('A' to 0, 'E' to 2, 'F' to 4, 'Z' to 5, '#' to 6), elenco.lettere)
    }
}
