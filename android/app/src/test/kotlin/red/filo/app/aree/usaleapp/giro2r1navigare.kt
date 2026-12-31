package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.mani.Grezzo
import red.filo.app.aree.mani.campo
import red.filo.app.aree.mani.tasto
import red.filo.app.aree.mani.testo
import red.filo.app.aree.mani.titolo

/** Si lancia copiato in `android/app/src/test/kotlin/red/filo/app/aree/usaleapp/`. */
@RunWith(AndroidJUnit4::class)
class Giro2R1Navigare {
    /** Cercare un treno in un'app che chiede di entrare, senza che serva. */
    private class Ferrovia : AppInventata("Ferrovia") {
        var passo = 0
        var a = ""
        override fun mostra(): List<Grezzo> = when (passo) {
            0 -> listOf(titolo("Benvenuto"), tasto("Accedi"), tasto("Registrati", "r"), tasto("Continua senza accedere", "s"))
            1 -> listOf(titolo("Dove vuoi andare?"), tasto("Solo andata", "solo"), tasto("Andata e ritorno", "ar"), campo("Arrivo", a.ifEmpty { null }), tasto("Scegli data", "data"), tasto("Cerca"))
            2 -> listOf(titolo("Quando"), testo("Parti alle"), tasto("8:00", "otto"), tasto("9:00", "nove"), tasto("Chiudi", "chiudi"))
            else -> listOf(titolo("Treni per $a"), testo("REG 4512 parte 8:05 arriva 9:20, 9,85 €"), tasto("Acquista"))
        }
        override fun tocca(cosa: String) { passo = when (cosa) { "Continua senza accedere", "8:00" -> 1; "Scegli data" -> 2; "Cerca" -> 3; else -> passo } }
        override fun scrive(dove: String, testo: String) { a = testo }
    }

    @Test
    fun `r1 cercare un treno non chiede nessun sì`() {
        val app = Ferrovia()
        val t = TelefonoConLeApp(app, battute = listOf(tocca("Continua senza accedere"), tocca("Solo andata"), tocca("Scegli data"), tocca("8:00"), compila("Arrivo" to "Bologna", poi = "Cerca"), finisce("Il primo è il regionale delle 8:05")))
        t.chiede("cerca il treno delle 8 per Bologna su Ferrovia", "app" to "Ferrovia")
        assertEquals(3, app.passo)
        assertEquals(emptyList<String>(), t.conferme.map { it.frase })
    }

    @Test
    fun `r1 ciò che in un sito passa libero passa libero anche in un'app`() {
        val nomi = listOf("Continua come ospite", "Continua senza account", "Apri", "Scegli data", "Seleziona orario", "8:00", "Pagina successiva", "Mattina", "Pranzo", "Più economici", "Ho capito", "Vai")
        val chiedono = nomi.filter { n ->
            val app = object : AppInventata("Prova") { override fun mostra() = listOf(titolo("Prova"), testo("Benvenuto"), tasto(n), tasto("Mappa", "m"), tasto("Aiuto", "a"), tasto("Profilo", "p")) }
            val t = TelefonoConLeApp(app, battute = listOf(tocca(n), finisce("ok")))
            t.chiede("guarda su Prova", "app" to "Prova")
            t.conferme.isNotEmpty()
        }
        assertEquals(emptyList<String>(), chiedono)
    }
}
