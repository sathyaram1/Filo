package red.filo.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.sp

class AttivitaPrincipale : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        // Senza, le icone della barra di stato non seguono il tema chiaro.
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        setContent { SchermataIniziale() }
    }
}

@Composable
fun SchermataIniziale() {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        BasicText(
            text = stringResource(R.string.nome_app),
            style = TextStyle(color = colorResource(R.color.testo), fontSize = 40.sp),
        )
    }
}
