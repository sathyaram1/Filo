package red.filo.app.aree.browser

import android.net.Uri
import android.net.http.SslCertificate
import android.net.http.SslError
import android.webkit.SslErrorHandler
import android.webkit.WebResourceRequest
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.shadow.api.Shadow
import red.filo.app.aree.chiedi.conBanco

private class Richiesta(private val indirizzo: String, private val intera: Boolean = true, private val rimando: Boolean = false) : WebResourceRequest {
    override fun getUrl(): Uri = Uri.parse(indirizzo)
    override fun isForMainFrame() = intera
    override fun isRedirect() = rimando
    override fun hasGesture() = false
    override fun getMethod() = "GET"
    override fun getRequestHeaders() = emptyMap<String, String>()
}

/** Le chiamate sono nell'ordine in cui le fa Android: di un rimando non passa da `shouldInterceptRequest`. */
@RunWith(AndroidJUnit4::class)
class VerificaGiro5Certificato {
    private fun dopo(prima: String, poi: (Cliente, Pagina) -> Unit): Errore? {
        var errore: Errore? = null
        conBanco {
            spegni()
            inPiu = listOf(Browser)
            accendi()
            servizi.impostazioni.scrivi(Browser.BLOCCA, false)
            val pagina = Browser.di(servizi).pagine.apri(prima)
            val cliente = Cliente(pagina)
            cliente.shouldInterceptRequest(pagina.vista.value!!, Richiesta(prima))
            poi(cliente, pagina)
            errore = pagina.come.value.errore
        }
        return errore
    }

    private fun Cliente.nonValido(pagina: Pagina, indirizzo: String) {
        @Suppress("DEPRECATION")
        onReceivedSslError(pagina.vista.value!!, Shadow.newInstanceOf(SslErrorHandler::class.java), SslError(SslError.SSL_UNTRUSTED, SslCertificate("CN=a", "CN=b", "", ""), indirizzo))
    }

    @Test
    fun `r2 il certificato non valido si legge anche dopo un rimando`() = assertEquals(
        Errore.NonSicuro("https://banca.it/", truffa = false),
        dopo("https://corto.it/x") { cliente, pagina ->
            cliente.shouldOverrideUrlLoading(pagina.vista.value!!, Richiesta("https://banca.it/", rimando = true))
            cliente.nonValido(pagina, "https://banca.it/")
        },
    )

    @Test
    fun `r2 il pezzo di un altro sito col certificato non valido non copre la pagina`() = assertNull(
        dopo("https://giornale.it/") { cliente, pagina ->
            cliente.shouldInterceptRequest(pagina.vista.value!!, Richiesta("https://immagini.it/a.png", intera = false))
            cliente.nonValido(pagina, "https://immagini.it/a.png")
        },
    )
}
