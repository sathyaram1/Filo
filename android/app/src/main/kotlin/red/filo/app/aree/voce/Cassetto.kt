package red.filo.app.aree.voce

import android.content.Context
import androidx.core.content.edit
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.archivio.allegatiDaTesto
import red.filo.app.comune.archivio.allegatiInTesto
import red.filo.app.comune.contratti.Allegato

/** Una frase detta e non ancora arrivata a chi la aspetta. */
internal data class Detta(
    val id: String,
    /** Quando si è cominciato a dirla. */
    val quando: Long,
    val campioni: Int = 0,
    /** Se, trascritta, parte da sé: altrimenti si ritrova fra le frasi a metà. */
    val parte: Boolean = false,
    /** Ciò che era già scritto attorno, e le cose che erano nella barra. */
    val prima: String = "",
    val dopo: String = "",
    val allegati: List<Allegato> = emptyList(),
    /** Già trascritta: l'audio non c'è più. */
    val testo: String? = null,
    val causa: Causa? = null,
    /** La sua riga nel filo. */
    val evento: Long? = null,
)

/**
 * Gli audio che aspettano, uno per file, e l'elenco che dice cosa sono. Stanno nella cartella che Android non copia altrove.
 * Sul disco dal primo istante: se il telefono si spegne mentre si parla, il detto c'è.
 */
internal class Cassetto(contesto: Context) {
    private val cartella = File(contesto.noBackupFilesDir, "voce").apply { mkdirs() }
    private val elenco = contesto.getSharedPreferences("voce", Context.MODE_PRIVATE)
    private val _dette = MutableStateFlow(leggi())
    val dette: StateFlow<List<Detta>> = _dette.asStateFlow()

    operator fun get(id: String) = dette.value.find { it.id == id }

    fun metti(detta: Detta) = cambia { tutte -> tutte.filter { it.id != detta.id } + detta }

    /** Nullo se nel frattempo è stata tolta. */
    fun cambia(id: String, come: (Detta) -> Detta): Detta? {
        cambia { tutte -> tutte.map { if (it.id == id) come(it) else it } }
        return this[id]
    }

    fun togli(id: String) {
        file(id).delete()
        cambia { tutte -> tutte.filter { it.id != id } }
    }

    fun buttaLAudio(id: String) { file(id).delete() }

    /** Ciò che resta di un ascolto in cui nessuno ha parlato, quando Android ha chiuso l'app. */
    fun buttaGliOrfani() {
        val buoni = dette.value.map { file(it.id).name }.toSet()
        cartella.listFiles()?.filter { it.name !in buoni }?.forEach { it.delete() }
    }

    fun scrivi(id: String) = FileOutputStream(file(id))

    fun audio(id: String): ShortArray? = runCatching {
        val byte = ByteBuffer.wrap(file(id).readBytes()).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
        ShortArray(byte.remaining()).also { byte.get(it) }
    }.getOrNull()?.takeIf { it.isNotEmpty() }

    private fun file(id: String) = File(cartella, "$id.pcm")

    @Synchronized
    private fun cambia(come: (List<Detta>) -> List<Detta>) {
        _dette.value = come(_dette.value)
        elenco.edit { putString("dette", JSONArray(_dette.value.map(::inJson)).toString()) }
    }

    private fun leggi(): List<Detta> = runCatching {
        JSONArray(elenco.getString("dette", null) ?: "[]").let { a -> List(a.length()) { a.getJSONObject(it) } }.map(::daJson)
    }.getOrDefault(emptyList())

    /** I messaggi del filo nati da una frase detta: sotto la loro risposta c'è «Ascolta». */
    private val _aVoce = MutableStateFlow(elenco.getString("a_voce", null).orEmpty().split(' ').mapNotNull { it.toLongOrNull() })
    val aVoce: StateFlow<List<Long>> = _aVoce.asStateFlow()

    @Synchronized
    fun dettaAVoce(evento: Long) {
        // Più di quante se ne rileggano: serve solo a non far crescere l'elenco per sempre.
        _aVoce.value = (_aVoce.value + evento).takeLast(500)
        elenco.edit { putString("a_voce", _aVoce.value.joinToString(" ")) }
    }

    private fun inJson(d: Detta) = JSONObject().put("id", d.id).put("quando", d.quando).put("campioni", d.campioni).put("parte", d.parte)
        .put("prima", d.prima).put("dopo", d.dopo).put("allegati", allegatiInTesto(d.allegati))
        .putOpt("testo", d.testo).putOpt("causa", d.causa?.name).putOpt("evento", d.evento)

    private fun daJson(o: JSONObject) = Detta(
        o.getString("id"), o.getLong("quando"), o.getInt("campioni"), o.getBoolean("parte"), o.getString("prima"), o.getString("dopo"),
        runCatching { allegatiDaTesto(o.getString("allegati")) }.getOrDefault(emptyList()),
        if (o.isNull("testo")) null else o.getString("testo"),
        Causa.entries.find { it.name == o.optString("causa") },
        if (o.isNull("evento")) null else o.getLong("evento"),
    )
}

/** Quanto è durata, come la direbbe chi l'ha detta. */
internal fun Detta.durata(): String {
    val secondi = ((campioni + AL_SECONDO / 2) / AL_SECONDO).coerceAtLeast(1)
    val minuti = secondi / 60
    return when {
        secondi == 1 -> "un secondo"
        secondi < 60 -> "$secondi secondi"
        else -> listOfNotNull(if (minuti == 1) "un minuto" else "$minuti minuti", (secondi % 60).takeIf { it > 0 }?.let { if (it == 1) "un secondo" else "$it secondi" }).joinToString(" e ")
    }
}
