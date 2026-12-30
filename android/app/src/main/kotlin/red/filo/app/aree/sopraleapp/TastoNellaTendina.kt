package red.filo.app.aree.sopraleapp

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import androidx.activity.ComponentActivity
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Navigazione

/** Il tasto «Filo» fra quelli rapidi: la stessa barra, per chi tiene il suo assistente. */
class TastoNellaTendina : TileService() {
    override fun onTileAdded() = segna(this, true)
    override fun onTileRemoved() = segna(this, false)

    override fun onStartListening() {
        // Android lo chiede solo se il tasto c'è: vale più di ciò che Filo ricorda.
        segna(this, true)
        qsTile?.run { state = Tile.STATE_INACTIVE; updateTile() }
    }

    @SuppressLint("StartActivityAndCollapseDeprecated") // Quella nuova c'è da Android 14.
    override fun onClick() {
        val barra = Intent(this, AttivitaSopra::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (Build.VERSION.SDK_INT >= 34) startActivityAndCollapse(PendingIntent.getActivity(this, 0, barra, PendingIntent.FLAG_IMMUTABLE))
        else @Suppress("DEPRECATION") startActivityAndCollapse(barra)
    }

    companion object {
        private const val AGGIUNTO = "tasto_aggiunto"

        fun aggiunto(contesto: Context) = ricordi(contesto).getBoolean(AGGIUNTO, false)

        fun segna(contesto: Context, aggiunto: Boolean) = ricordi(contesto).edit().putBoolean(AGGIUNTO, aggiunto).apply()
    }
}

/** La pressione lunga sul tasto: la pagina di Filo, dove si aggiunge e si toglie. */
class PaginaDelTasto : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        startActivity(AttivitaPrincipale.su(this, Navigazione.PAGINA_DI_FILO).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        finish()
    }
}

internal fun ricordi(contesto: Context) = contesto.getSharedPreferences("sopraleapp", Context.MODE_PRIVATE)
