package red.filo.app.aree.sopraleapp

import android.app.StatusBarManager
import android.app.role.RoleManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Build
import android.provider.Settings
import android.widget.Toast
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import red.filo.app.R
import red.filo.app.comune.Componente
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.VoceDiMenu

internal const val ASSISTENTE = "Filo è l'assistente"
internal const val TASTO = "Tasto nella tendina"

/** Ciò che Android dice dell'assistente, e chi c'era prima di Filo. */
internal class Assistente(private val contesto: Context) {
    private val file = ricordi(contesto)

    /** Su qualche telefono il ruolo non c'è: l'interruttore non farebbe niente. */
    val siCambia get() = Build.VERSION.SDK_INT < 29 || contesto.getSystemService(RoleManager::class.java).isRoleAvailable("android.app.role.ASSISTANT")

    /** Almeno una volta il gesto ha aperto Filo. */
    val gestoArrivato get() = file.getBoolean(GESTO, false)

    fun segnaIlGesto() { if (!gestoArrivato) file.edit().putBoolean(GESTO, true).apply() }

    /** Vero solo se il telefono lo lascia leggere, e il tasto di accensione non è per l'assistente. */
    val tastoOccupato get() = leggi { Settings.Global.getString(it, "power_button_long_press") }?.toIntOrNull()?.let { it != PER_L_ASSISTENTE } == true

    /** Nullo se non c'è, se è Filo o se Android non lo dice. */
    private fun attuale(): String? = leggi { Settings.Secure.getString(it, "assistant") }?.let(ComponentName::unflattenFromString)?.packageName?.takeIf { it != contesto.packageName }

    fun nomeAttuale() = attuale()?.let(::nome)
    fun nomeDiPrima() = file.getString(DI_PRIMA, null)?.let(::nome)

    /** Prima di prenderne il posto: dopo, chi c'era non si sa più. */
    fun ricorda() { attuale()?.let { file.edit().putString(DI_PRIMA, it).apply() } }

    private fun nome(pacchetto: String) = runCatching { contesto.packageManager.run { getApplicationLabel(getApplicationInfo(pacchetto, 0)).toString() } }.getOrNull()
    private fun leggi(quale: (android.content.ContentResolver) -> String?) = runCatching { quale(contesto.contentResolver) }.getOrNull()

    private companion object {
        const val GESTO = "gesto_arrivato"
        const val DI_PRIMA = "assistente_di_prima"
        const val PER_L_ASSISTENTE = 5
    }
}

private const val STRADA = "Se il tasto di accensione apre altro, cerca «tasto di accensione» nelle impostazioni del telefono e scegli l'assistente digitale."

internal fun voceAssistente(servizi: Servizi): VoceDiPagina {
    val assistente = Assistente(servizi.contesto)
    fun acceso() = servizi.permessi.stato(Permesso.ASSISTENTE) == StatoPermesso.DATO
    fun daProvare() = assistente.siCambia && acceso() && !assistente.gestoArrivato
    return VoceDiPagina(
        VoceDiPagina.Posto.ASSISTENTE,
        ASSISTENTE,
        "Il gesto dell'assistente apre la barra di Filo sopra l'app che stai usando. Filo non riceve ciò che c'è sullo schermo, né il nome dell'app.",
        valore = Finestre.ritorni.map {
            when {
                !assistente.siCambia -> "Questo telefono non lo permette: usa «$TASTO»"
                !acceso() -> listOfNotNull("Spento", assistente.nomeAttuale()?.let { "ora è $it" }).joinToString(", ")
                assistente.gestoArrivato -> "Acceso"
                assistente.tastoOccupato -> "Acceso, ma su questo telefono il tasto fa altro: tieni premuto qui"
                else -> "Prova: tieni premuto il tasto di accensione, o scorri da un angolo in basso"
            }
        },
        stato = { STRADA.takeIf { daProvare() } },
        prima = {
            when {
                !assistente.siCambia -> null
                acceso() -> "Nella pagina che si apre scegli ${assistente.nomeDiPrima() ?: "un altro assistente"} al posto di Filo."
                else -> "Nella pagina che si apre tocca «App assistente digitale» e scegli Filo. Il gesto non aprirà più ${assistente.nomeAttuale() ?: "l'assistente di adesso"}. Lo rimetti da qui."
            }
        },
        menu = { if (daProvare()) listOf(VoceDiMenu("Apri le impostazioni del telefono") { servizi.contesto.apriLaPrima(Settings.ACTION_SETTINGS) }) else emptyList() },
    ) {
        when {
            !assistente.siCambia -> aggiungiIlTasto(servizi)
            acceso() -> {
                Finestre.dopo { servizi.contesto.apriLaPrima(Settings.ACTION_VOICE_INPUT_SETTINGS, Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS, Settings.ACTION_SETTINGS) }
                if (!acceso()) servizi.componenti.spegni(Componente.ASSISTENTE)
            }
            else -> {
                assistente.ricorda()
                servizi.permessi.chiedi(Permesso.ASSISTENTE)
            }
        }
        Finestre.segna()
    }
}

internal fun voceTasto(servizi: Servizi) = VoceDiPagina(
    VoceDiPagina.Posto.ASSISTENTE,
    TASTO,
    "Un tasto «Filo» fra quelli rapidi, in cima allo schermo. Apre la stessa barra sopra l'app che stai usando, e il tuo assistente resta quello che è.",
    valore = Finestre.ritorni.map { if (TastoNellaTendina.aggiunto(servizi.contesto)) "Aggiunto" else "Da aggiungere" },
) {
    aggiungiIlTasto(servizi)
    Finestre.segna()
}

private suspend fun aggiungiIlTasto(servizi: Servizi) = withContext(Dispatchers.Main) {
    val contesto = servizi.contesto
    fun dici(cosa: String) = Toast.makeText(contesto, cosa, Toast.LENGTH_LONG).show()
    if (TastoNellaTendina.aggiunto(contesto)) return@withContext dici("C'è già: scorri dall'alto. Per toglierlo tocca la matita, e trascinalo via")
    if (Build.VERSION.SDK_INT < 33) return@withContext dici("Scorri due volte dall'alto, tocca la matita e trascina «Filo» fra i tasti")
    val risposta = CompletableDeferred<Int>()
    contesto.getSystemService(StatusBarManager::class.java).requestAddTileService(
        ComponentName(contesto, TastoNellaTendina::class.java), contesto.getString(R.string.nome_app), Icon.createWithResource(contesto, R.drawable.avviso),
        contesto.mainExecutor, risposta::complete,
    )
    when (risposta.await()) {
        StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ADDED, StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ALREADY_ADDED -> TastoNellaTendina.segna(contesto, true)
        StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_NOT_ADDED -> Unit
        else -> dici("Scorri due volte dall'alto, tocca la matita e trascina «Filo» fra i tasti")
    }
}

/** La prima di queste pagine che il telefono ha: non tutti le hanno tutte. */
private fun Context.apriLaPrima(vararg pagine: String): Boolean =
    pagine.any { runCatching { startActivity(Intent(it).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess }
