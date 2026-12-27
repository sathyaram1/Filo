package red.filo.app.aree.ricerca

import org.junit.Test

class SogliaTemporaneaTest {
    @Test
    fun soglie() {
        for (s in listOf(5.0, 10.0, 12.0, 15.0, 18.0, 20.0, 22.0, 25.0, 28.0, 30.0, 35.0)) {
            PROVA = s
            val male = CASI.filter { c -> (TelefonoInventato.motore(*c.scelte.toTypedArray(), nascoste = c.nascoste).cerca(c.lettere).accesa != null) != c.apre }
            println("Soglia $s: ${male.joinToString { (if (it.apre) "NON APRE " else "APRE ") + it.lettere }}")
        }
        PROVA = STACCO
    }
}
