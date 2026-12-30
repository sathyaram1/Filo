package red.filo.app.aree.aggiornamenti

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import androidx.core.content.pm.PackageInfoCompat
import java.io.File
import java.security.MessageDigest
import kotlin.math.ceil
import org.json.JSONArray
import org.json.JSONObject

/** Una versione pubblicata, come la scrive `scripts/release-android.mjs`: i nomi dei campi sono un contratto. L'indirizzo che porta non si usa. */
data class Scheda(
    val versione: Int,
    val nome: String,
    val sha256: String,
    val dimensione: Long,
    val firma: String,
    val androidMinimo: Int,
    val novita: String,
) {
    val file get() = "Filo-$versione.apk"
    val peso get() = inMega(dimensione)

    fun inTesto(): String = JSONObject().put("versione", versione).put("nome", nome).put("sha256", sha256).put("dimensione", dimensione)
        .put("firma", firma).put("androidMinimo", androidMinimo).put("novita", novita).toString()

    companion object {
        /** Oltre un giga non è Filo: è un file sbagliato, e riempirebbe il telefono. */
        private const val TROPPO = 1L shl 30
        private val ESADECIMALE = Regex("[0-9a-f]{64}")
        private val NUMERI = Regex("""\d+(\.\d+){1,3}""")

        /** Nulla se manca qualcosa che serve a controllare il file. Con [ho] le novità sono quelle di ogni versione dopo quella. */
        fun daTesto(testo: String, ho: Long? = null): Scheda? = runCatching {
            val j = JSONObject(testo)
            val versione = j.getInt("versione")
            Scheda(
                versione, j.optString("nome").takeIf(NUMERI::matches) ?: "0.0.$versione", j.getString("sha256"), j.getLong("dimensione"),
                j.getString("firma"), j.optInt("androidMinimo", 0), (ho?.let { novitaDopo(j.optJSONArray("scritte"), it) } ?: j.optString("novita")).trim(),
            ).takeIf { it.versione > 0 && ESADECIMALE.matches(it.sha256) && ESADECIMALE.matches(it.firma) && it.dimensione in 1..TROPPO }
        }.getOrNull()

        private fun novitaDopo(scritte: JSONArray?, ho: Long): String? = List(scritte?.length() ?: 0) { scritte!!.optJSONObject(it) }
            .filter { it != null && it.optLong("versione") > ho }.map { it.optString("novita").trim() }.filter { it.isNotEmpty() }
            .joinToString("\n").takeIf { it.isNotEmpty() }
    }
}

/** Ciò che un file dichiara di essere, letto da Android. [firme]: le impronte dei certificati. */
data class Pacchetto(val nome: String, val versione: Long, val versioneScritta: String, val firme: Set<String>)

fun inMega(byte: Long) = "${ceil(byte / 1_000_000.0).toLong()} MB"

// GET_SIGNATURES accanto alla nuova: di un file non installato i telefoni più vecchi riempiono solo quella.
@Suppress("DEPRECATION")
private const val CON_LE_FIRME = PackageManager.GET_SIGNATURES or PackageManager.GET_SIGNING_CERTIFICATES

/** Il Filo installato. */
fun installato(contesto: Context): Pacchetto = contesto.packageManager.getPackageInfo(contesto.packageName, CON_LE_FIRME).leggi()

fun leggiPacchetto(contesto: Context, file: File): Pacchetto? =
    runCatching { contesto.packageManager.getPackageArchiveInfo(file.path, CON_LE_FIRME)?.leggi() }.getOrNull()

@Suppress("DEPRECATION")
private fun PackageInfo.leggi(): Pacchetto {
    val nuove = if (android.os.Build.VERSION.SDK_INT >= 28) signingInfo?.apkContentsSigners else null
    val firme = (nuove?.takeIf { it.isNotEmpty() } ?: signatures).orEmpty().filterNotNull()
    return Pacchetto(packageName, PackageInfoCompat.getLongVersionCode(this), versionName ?: "—", firme.map { it.toByteArray().impronta() }.toSet())
}

fun ByteArray.impronta(): String = MessageDigest.getInstance("SHA-256").digest(this).inEsadecimale()

fun File.impronta(): String {
    val conto = MessageDigest.getInstance("SHA-256")
    inputStream().use { da ->
        val pezzo = ByteArray(1 shl 16)
        while (true) conto.update(pezzo, 0, da.read(pezzo).takeIf { it >= 0 } ?: break)
    }
    return conto.digest().inEsadecimale()
}

private fun ByteArray.inEsadecimale() = joinToString("") { "%02x".format(it) }
