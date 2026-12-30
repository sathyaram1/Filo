package red.filo.app.comune

import android.os.Looper
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.job
import okhttp3.OkHttpClient
import org.robolectric.Shadows.shadowOf
import red.filo.app.FiloApp
import red.filo.app.aree.AREE
import red.filo.app.aree.ingresso.AreaIngresso
import red.filo.app.aree.ingresso.Attrezzi
import red.filo.app.aree.ingresso.Ingresso
import red.filo.app.aree.ingresso.attrezziVeri

/** L'app di tutte le prove (robolectric.properties). Chi ha bisogno di un'area se ne scrive una, come `ConAree`. */
class SenzaAree : FiloApp() {
    override val elenco = emptyList<Area>()
}

/** Le aree vere, ma chi dà i posti non si raggiunge: con la rete ogni prova ne chiederebbe uno vero, e lo occuperebbe. */
val AREE_SENZA_INTERNET = AREE.map { area ->
    if (area !== Ingresso) area else AreaIngresso { servizi ->
        val nessuno = OkHttpClient.Builder().addInterceptor { throw IOException("senza rete") }.build()
        attrezziVeri(servizi).run { Attrezzi(indirizzi, nessuno, versione, cifra, tornaLaRete, davanti, telefono, avvisa, sottofondo) }
    }
}

/** L'app com'è al primo avvio di chi non ha Internet. */
class SenzaInternet : FiloApp() {
    override val elenco = AREE_SENZA_INTERNET
}

/**
 * La stessa area senza i suoi lavori in sottofondo, per chi ne vuole solo le schermate e le voci. Il telefono inventato non
 * regge chi lo legge mentre la prova ci installa un'app, e l'errore cadrebbe su una prova dopo.
 */
fun Area.senzaAvvio(): Area = object : Area by this { override fun avvia(servizi: Servizi) {} }

/**
 * A fine prova, per chi fa partire davvero le aree: un lavoro lasciato a metà dà il suo errore alla prova che viene dopo.
 * Chi finisce sul filo principale ha bisogno che giri: aspettarlo da fermi non finisce mai.
 */
fun FiloApp.ferma() {
    val lavori = servizi.ambito.coroutineContext.job.apply { cancel() }
    val fine = System.nanoTime() + TimeUnit.SECONDS.toNanos(10)
    while (!lavori.isCompleted) {
        check(System.nanoTime() < fine) { "un lavoro in sottofondo non si ferma" }
        shadowOf(Looper.getMainLooper()).idle()
        Thread.sleep(2)
    }
}
