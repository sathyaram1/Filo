package red.filo.app.aree.file

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.provider.MediaStore.MediaColumns
import org.json.JSONObject

/** Il nome di un file, cambiato in Android e disfatto. Non sovrascrive mai: un nome già preso riceve un numero. */
internal object Rinomina {
    /** Prima di Android 11 servirebbe il permesso di scrivere ovunque, che Filo non chiede. */
    val siPuo get() = Build.VERSION.SDK_INT >= 30

    sealed interface Esito {
        /** [nome]: quello che ha adesso davvero. */
        class Fatto(val nome: String) : Esito

        /** Android vuole il sì dell'utente per questo file. */
        data object ServeUnSi : Esito
        data object Sparito : Esito
        class No(val perche: String) : Esito
    }

    /** Quanti byte sta in un nome sulla memoria di un telefono. */
    private const val PIU_LUNGO = 250
    private const val NUMERI = 50
    private val VIETATI = Regex("[\\\\/:*?\"<>|\\u0000-\\u001f]+")

    fun senzaEstensione(nome: String) = if (nome.lastIndexOf('.') > 0) nome.substringBeforeLast('.') else nome
    fun estensioneDi(nome: String) = if (nome.lastIndexOf('.') > 0) nome.substring(nome.lastIndexOf('.')) else ""

    /** [scritto] senza ciò che un nome non può avere, con l'estensione di prima. Nullo se non resta niente. */
    fun pulito(scritto: String, prima: String): String? {
        val fine = estensioneDi(prima)
        val nome = scritto.replace(VIETATI, " ").replace(Regex("\\s+"), " ").trim().trimStart('.').trimEnd('.', ' ')
        return (if (fine.isNotEmpty() && nome.endsWith(fine, ignoreCase = true)) nome.dropLast(fine.length).trim() else nome).ifEmpty { null }?.plus(fine)
    }

    fun rinomina(contesto: Context, file: FileNoto, scritto: String, vicini: Set<String>): Esito {
        val nome = pulito(scritto, file.nome) ?: return Esito.No("Scrivi un nome")
        val lungo = nome.toByteArray().size
        if (lungo > PIU_LUNGO) return Esito.No("È troppo lungo: $lungo lettere, e una con l'accento vale due. Ci stanno in $PIU_LUNGO")
        if (nome == file.nome) return Esito.Fatto(nome)
        val presi = vicini.mapTo(HashSet()) { it.lowercase() } - file.nome.lowercase()
        for (numero in 0..NUMERI) {
            val prova = if (numero == 0) nome else "${senzaEstensione(nome)} ($numero)${estensioneDi(nome)}"
            if (prova.lowercase() in presi) continue
            when (val esito = metti(contesto, file, prova)) {
                // Può esserci un file che Filo non vede: Android rifiuta, e si passa al numero dopo.
                null -> continue
                else -> return esito
            }
        }
        return Esito.No("Ce ne sono già troppi con questo nome: scrivine un altro")
    }

    /** Rimette [prima] solo se è libero: un numero in più non sarebbe il nome di prima. */
    fun rimetti(contesto: Context, file: FileNoto, prima: String): Boolean = metti(contesto, file, prima).let { it is Esito.Fatto && it.nome == prima }

    /** Nullo se il nome è preso. */
    private fun metti(contesto: Context, file: FileNoto, nome: String): Esito? = try {
        val toccati = contesto.contentResolver.update(file.indirizzo, ContentValues().apply { put(MediaColumns.DISPLAY_NAME, nome) }, null, null)
        if (toccati == 0) Esito.Sparito else Esito.Fatto(nomeAdesso(contesto, file) ?: nome)
    } catch (_: SecurityException) {
        Esito.ServeUnSi
    } catch (_: IllegalStateException) {
        null
    } catch (_: android.database.sqlite.SQLiteConstraintException) {
        null
    } catch (_: IllegalArgumentException) {
        Esito.No("Android non accetta questo nome: scrivine un altro")
    }

    private fun nomeAdesso(contesto: Context, file: FileNoto) = runCatching {
        contesto.contentResolver.query(file.indirizzo, arrayOf(MediaColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
    }.getOrNull()

    fun detto(file: FileNoto, dopo: String) = "Rinominato ${file.nome} in $dopo"

    /** Ciò che serve a disfarlo. L'id resta quello: cambia solo il nome. */
    fun ricevuta(file: FileNoto, dopo: String): String = JSONObject().put("file", file.chiave).put("prima", file.nome).put("dopo", dopo).toString()
}
