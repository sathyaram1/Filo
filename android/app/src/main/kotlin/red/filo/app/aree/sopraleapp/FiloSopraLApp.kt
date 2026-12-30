package red.filo.app.aree.sopraleapp

import android.os.Bundle
import red.filo.app.comune.DentroUnAltraApp

/** Ciò che non sta nello spazio sopra la barra: una risposta lunga nel filo, tutte le app, la pagina di Filo. */
class FiloSopraLApp : DentroUnAltraApp() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        chiudiTornandoAllaBase()
    }
}
