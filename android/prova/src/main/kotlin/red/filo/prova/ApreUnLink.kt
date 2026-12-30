package red.filo.prova

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.TextView

/** Un'app in cui si tocca un link: si apre in Filo, in una finestra a sé come fanno le notifiche. */
class ApreUnLink : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(TextView(this).apply { text = "Un messaggio con un link" })
        val link = intent.getStringExtra("link")?.takeIf { savedInstanceState == null } ?: return
        val apri = Intent(Intent.ACTION_VIEW, Uri.parse(link)).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        window.decorView.postDelayed({ startActivity(apri.setClassName("red.filo.app", "red.filo.app.aree.browser.AttivitaLink")) }, 1_000)
    }
}
