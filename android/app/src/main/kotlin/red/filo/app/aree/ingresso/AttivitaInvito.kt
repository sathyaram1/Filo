package red.filo.app.aree.ingresso

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import kotlinx.coroutines.launch
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.servizi

/**
 * Il link dell'owner: apre Filo e salta la fila. Com'è andata si legge nella riga. Un'altra app può aprirlo al posto
 * dell'utente: il più che ottiene è un invito usato, e con una chiave propria decide un tocco.
 */
class AttivitaInvito : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Con la casa di riserva accesa le aree non sono partite: si apre lei, e il link si può ritoccare.
        if (savedInstanceState == null && !(application as FiloApp).riserva.accesa) {
            val inviti = invitoEvidente(intent.dataString.orEmpty().take(2_000))
            servizi.navigazione.allaBase()
            servizi.ambito.launch { if (inviti.isEmpty()) servizi.posto.nonLoConosco() else servizi.posto.entra(inviti, nellaRiga = true) }
        }
        startActivity(Intent(this, AttivitaPrincipale::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        finish()
    }
}
