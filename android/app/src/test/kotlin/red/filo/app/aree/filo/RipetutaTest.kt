package red.filo.app.aree.filo

import org.junit.runner.JUnitCore
import org.junit.Test

/** Provvisoria: le prove del filo più volte di fila, per vedere se una corsa fra i flussi le fa cadere. */
class RipetutaTest {
    @Test
    fun ripeti() {
        val rotte = (1..12).flatMap { JUnitCore.runClasses(IlFiloTest::class.java).failures.map { f -> "$it ${f.description.methodName}: ${f.message?.take(300)}" } }
        if (rotte.isNotEmpty()) error(rotte.joinToString("\n"))
    }
}
