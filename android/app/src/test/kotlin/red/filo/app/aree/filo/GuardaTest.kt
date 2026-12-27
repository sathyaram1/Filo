package red.filo.app.aree.filo

import android.graphics.Bitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onRoot
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.CosaNelFilo

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(application = ConIlFilo::class, qualifiers = "w411dp-h891dp-xhdpi")
class GuardaTest {
    init {
        org.robolectric.nativeruntime.DefaultNativeRuntimeLoader.injectAndLoad()
        println("FONT " + System.getProperty("robolectric.nativeruntime.fontdir"))
        System.getProperties().keys.filter { "robolectric" in it.toString() }.forEach { println("P $it=${System.getProperty(it.toString())}") }
    }

    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    @Test
    fun `guarda`() {
        val servizi = (schermo.activity.application as FiloApp).servizi
        fun metti(c: CosaNelFilo) = runBlocking { servizi.filo.aggiungi(c) }
        metti(CosaNelFilo.Gruppo("90 notifiche, fra cui Scuola", 90, (1..90).map { if (it == 80) "Scuola: riunione per il campeggio" else "Scuola: messaggio numero $it" }))
        val parti = (1..12).map { p -> "## Parte $p\n" + "- una riga di testo che va avanti un po' e poi si ferma\n".repeat(6) + "\n| Luogo | Orario di partenza della mattina | Quanto costa il biglietto |\n|---|---|---|\n| Porto | alle otto | ${if (p == 8) "traghetto da 12 euro" else "altro"} |" }
        metti(CosaNelFilo.Risposta(parti.joinToString("\n\n"), finita = true))
        metti(CosaNelFilo.Risposta("Il viaggio:\n" + "Una frase lunga che prende più di una riga e racconta come si arriva fin laggiù. \n".repeat(40) + "e in fondo c'è il {{molo|dove attracca la nave}}, da cui si parte. ```git status``` su una riga\n```git pull```\nfine", finita = true))
        repeat(30) { metti(CosaNelFilo.Nota("dopo $it")) }
        schermo.mainClock.autoAdvance = false
        for ((i, frase) in listOf("scuola campeggio", "traghetto", "attracca").withIndex()) {
            val dove = runBlocking { servizi.aree.fonti.single { it.nome == "filo" }.cerca(frase) }.single().apri as Apertura.Schermata
            schermo.runOnUiThread { servizi.navigazione.apri(dove.nome, dove.argomento) }
            for (ms in listOf(100L, 800L)) {
                repeat(20) { Thread.sleep(20); schermo.mainClock.advanceTimeBy(ms / 20) }
                val f = File("/tmp/claude-0/-home-user-Filo/4be6e5de-dbdc-56e1-b1ba-36e1b55df634/scratchpad/g$i-$ms.png")
                f.outputStream().use { schermo.onRoot().captureToImage().asAndroidBitmap().compress(Bitmap.CompressFormat.PNG, 90, it) }
            }
        }
    }
}
