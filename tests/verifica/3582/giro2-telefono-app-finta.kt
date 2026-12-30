package red.filo.prova

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.TextView

/** Verifica di #3582, giro 2: un'app con un link toccato. «aparte»: lo apre in una finestra a sé, come fanno le notifiche. */
class ApreUnLink : Activity() {
    override fun onCreate(stato: Bundle?) {
        super.onCreate(stato)
        setContentView(TextView(this).apply { text = "Un messaggio con un link" })
        val link = intent.getStringExtra("link") ?: return
        val apri = Intent(Intent.ACTION_VIEW, Uri.parse(link)).addCategory(Intent.CATEGORY_BROWSABLE).setClassName("red.filo.app", "red.filo.app.aree.browser.AttivitaLink")
        if (intent.getBooleanExtra("aparte", false)) apri.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        window.decorView.postDelayed({ startActivity(apri) }, 1_000)
    }
}
