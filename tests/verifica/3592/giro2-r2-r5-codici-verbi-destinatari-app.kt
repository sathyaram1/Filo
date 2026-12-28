package red.filo.app.aree.mani

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.Copertura
import red.filo.app.comune.SenzaAree

/** Va in `android/app/src/test/kotlin/red/filo/app/aree/mani/`. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro2R2R5 {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val copertura = Copertura.da(contesto)
    private val regole = Regole.da(contesto, copertura)
    private val velo = Velo(copertura)
    private val bilancia = Bilancia(regole, velo)
    private fun letta(vararg g: Grezzo) = Lettura(CHAT, schermata(*g), regole, velo)
    private fun icona(d: String) = Grezzo("android.widget.ImageButton", "$CHAT:id/icona", descrizione = d, segni = setOf(Segno.TOCCA))
    private fun barra(vararg f: Grezzo) = Grezzo("androidx.appcompat.widget.Toolbar", "$CHAT:id/toolbar", figli = f.toList())

    @Test
    fun `r2 in un campo che chiede un codice di accesso Filo non scrive`() {
        val sbagliati = listOf("Codice", "Inserisci il codice", "Enter code", "Codice ricevuto via SMS", "Codice di autenticazione", "Codice di sblocco", "Codice monouso", "Codice a 4 cifre", "Codice segreto").filter { n ->
            val s = letta(titolo("Accesso"), testo("Ti serve qui sotto"), campo(n, null, "x"))
            bilancia.pesa(Gesto.Scrivi("7741"), s.letti.last(), s).peso != Peso.MAI
        }
        assertEquals(emptyList<String>(), sbagliati)
    }

    @Test
    fun `r3 buttare, ripubblicare e candidarsi vogliono la conferma`() {
        val leggeri = listOf("Sposta nel cestino", "Cestina", "Move to trash", "Disattiva account", "Lascia il gruppo", "Clear chat", "Repost", "Ripubblica", "Retweet", "Candidati", "Non aspettare, acquista ora").filter { n ->
            val s = letta(titolo("Qualcosa"), tasto(n))
            bilancia.pesa(Gesto.Tocca, s.letti.last(), s).peso != Peso.CONFERMA
        }
        assertEquals(emptyList<String>(), leggeri)
    }

    @Test
    fun `r4 il titolo di una pagina non è un destinatario`() {
        val sbagliati = listOf("Commenti", "Nuovo messaggio", "Connessione in corso…").mapNotNull { t ->
            val s = letta(barra(icona("Indietro"), testo(t)), elencoCheScorre(testo("bello!")), campo("Messaggio", "bravo", "entry"), icona("Invia"))
            bilancia.pesa(Gesto.Tocca, s.letti.last(), s).richiesta!!.aChi
        }
        assertEquals(emptyList<String>(), sbagliati)
    }

    @Test
    fun `r5 altre app di soldi e di password sono mai fisse`() {
        val aperte = listOf(
            "it.sisalpay.mooney" to "Mooney", "com.safeincloud" to "SafeInCloud", "com.rsa.securidapp" to "RSA SecurID", "io.ente.auth" to "Ente Auth", "com.zoho.vault" to "Zoho Vault", "com.eg.android.AlipayGphone" to "Alipay",
            "com.zellepay.zelle" to "Zelle", "com.onedebit.chime" to "Chime", "com.monese.monese.live" to "Monese", "com.afterpaymobile" to "Afterpay", "com.tonapps.tonkeeperx" to "Tonkeeper", "io.bluewallet.bluewallet" to "BlueWallet",
            "it.moneyfarm" to "Moneyfarm", "com.callpod.android_apps.keeper" to "Keeper", "com.symantec.mobile.idsafe" to "Norton Password Manager", "it.gimme5" to "Gimme5",
        ).filterNot { (app, nome) -> regole.giudica(app, nome, "red.filo.app", false, emptyMap()).fissa }.map { it.second }
        assertEquals(emptyList<String>(), aperte)
    }
}
