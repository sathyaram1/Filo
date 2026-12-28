package red.filo.app.comune.componenti

import android.app.WallpaperColors
import android.app.WallpaperManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.text.TextStyle
import androidx.core.graphics.ColorUtils
import androidx.core.view.WindowCompat

// Un testo appoggiato sullo sfondo del telefono, che può essere una foto qualunque: il colore lo decide lo sfondo, non il
// tema, e un'ombra lo stacca dove la foto cambia.

/** Vero se lo sfondo è scuro, falso se è chiaro, nullo dove dietro c'è il colore di Filo. */
val LocalSfondoScuro = compositionLocalOf<Boolean?> { null }

@Composable
internal fun TextStyle.sulloSfondo(): TextStyle = when (LocalSfondoScuro.current) {
    null -> this
    true -> copy(color = Color.White, shadow = Shadow(Color.Black.copy(alpha = 0.75f), Offset(0f, 1f), 8f))
    false -> copy(color = Color(0xFF1B1611), shadow = Shadow(Color.White.copy(alpha = 0.75f), Offset(0f, 1f), 8f))
}

/** Segue lo sfondo quando l'utente lo cambia. Quando Android non lo dice vale scuro: il bianco con l'ombra si legge quasi ovunque. */
@Composable
fun sfondoDelTelefonoScuro(): Boolean {
    if (LocalInspectionMode.current || Build.VERSION.SDK_INT < 27) return true
    val sfondi = WallpaperManager.getInstance(LocalContext.current)
    var scuro by remember { mutableStateOf(runCatching { sfondi.getWallpaperColors(WallpaperManager.FLAG_SYSTEM) }.getOrNull().scuro()) }
    DisposableEffect(sfondi) {
        val ascolto = WallpaperManager.OnColorsChangedListener { colori, quale -> if (quale and WallpaperManager.FLAG_SYSTEM != 0) scuro = colori.scuro() }
        sfondi.addOnColorsChangedListener(ascolto, Handler(Looper.getMainLooper()))
        onDispose { sfondi.removeOnColorsChangedListener(ascolto) }
    }
    return scuro
}

private fun WallpaperColors?.scuro(): Boolean = when {
    this == null -> true
    Build.VERSION.SDK_INT >= 31 -> colorHints and WallpaperColors.HINT_SUPPORTS_DARK_TEXT == 0
    Build.VERSION.SDK_INT >= 27 -> ColorUtils.calculateLuminance(primaryColor.toArgb()) < 0.6
    else -> true
}

/** Ora e batteria seguono ciò che hanno dietro finché questa schermata si vede, poi tornano come le vuole il tema. */
@Composable
fun BarreDiAndroid(sfondoScuro: Boolean) {
    val finestra = LocalActivity.current?.window ?: return
    val temaScuro = isSystemInDarkTheme()
    DisposableEffect(finestra, sfondoScuro, temaScuro) {
        val barre = WindowCompat.getInsetsController(finestra, finestra.decorView)
        fun chiare(si: Boolean) { barre.isAppearanceLightStatusBars = si; barre.isAppearanceLightNavigationBars = si }
        chiare(!sfondoScuro)
        onDispose { chiare(!temaScuro) }
    }
}
