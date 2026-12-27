package red.filo.app

import android.content.res.Configuration.UI_MODE_NIGHT_NO
import android.content.res.Configuration.UI_MODE_NIGHT_YES
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.Ambiente
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.Tema

/** Le quattro forme in cui si guarda ogni cosa: tema chiaro e scuro, caratteri normali e ingranditi al massimo del telefono. */
@Preview(name = "chiaro", widthDp = 411, uiMode = UI_MODE_NIGHT_NO)
@Preview(name = "scuro", widthDp = 411, uiMode = UI_MODE_NIGHT_YES)
@Preview(name = "chiaro-grande", widthDp = 411, uiMode = UI_MODE_NIGHT_NO, fontScale = 2f)
@Preview(name = "scuro-grande", widthDp = 411, uiMode = UI_MODE_NIGHT_YES, fontScale = 2f)
annotation class Aspetti

/** Come [Aspetti], su uno schermo intero. */
@Preview(name = "chiaro", widthDp = 411, heightDp = 891, uiMode = UI_MODE_NIGHT_NO)
@Preview(name = "scuro", widthDp = 411, heightDp = 891, uiMode = UI_MODE_NIGHT_YES)
@Preview(name = "chiaro-grande", widthDp = 411, heightDp = 891, uiMode = UI_MODE_NIGHT_NO, fontScale = 2f)
@Preview(name = "scuro-grande", widthDp = 411, heightDp = 891, uiMode = UI_MODE_NIGHT_YES, fontScale = 2f)
annotation class AspettiInteri

/** Attorno a un componente solo: l'immagine è grande quanto lui. Una schermata intera vuole `AmbienteFilo`. */
@Composable
fun Foglio(bozza: Bozza = remember { Bozza() }, contenuto: @Composable () -> Unit) {
    CompositionLocalProvider(LocalAmbiente provides remember { Ambiente(bozza) }) {
        Box(Modifier.background(Tema.sfondo)) { contenuto() }
    }
}
