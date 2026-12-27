package red.filo.app.aree.filo

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import com.android.tools.screenshot.PreviewTest
import red.filo.app.AspettiInteri
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Cercata
import red.filo.app.comune.componenti.LocalCercata
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.contratti.CosaNelFilo

@PreviewTest
@AspettiInteri
@Composable
fun ParolaTrovata() {
    val bozza = remember { Bozza() }
    AmbienteFilo(bozza) {
        Column {
            for ((parole, cosa) in listOf(
                listOf("scuola", "giov") to CosaNelFilo.Gruppo("64 notifiche, fra cui WhatsApp e Scuola", 64, listOf("WhatsApp, Calcetto: chi c'è domani?", "Scuola: riunione giovedì alle 17", "Posta: la ricevuta del corso")),
                listOf("sonno") to CosaNelFilo.Risposta("Ecco:\n\n| Farmaco | Insieme |\n|---|---|\n| Primo | dà più sonno |\n\nPoi scrivi:\n```git status```\ne leggi con ```git log``` cosa c'è.", finita = true),
                listOf("consumare") to CosaNelFilo.Risposta("Sono 42 euro, di cui 30 di {{quota fissa|La parte che si paga anche senza consumare}}.", finita = true),
            )) CompositionLocalProvider(LocalCercata provides remember { Cercata(parole) { 0.22f }.dentro(cosa) }) { MessaggioDelFilo(cosa, giaAperto = true) }
        }
    }
}
