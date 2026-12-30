package red.filo.app.aree.condividere

import android.content.ContentResolver
import android.graphics.Bitmap
import android.net.Uri
import android.provider.OpenableColumns
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.security.MessageDigest
import kotlin.coroutines.coroutineContext
import kotlinx.coroutines.ensureActive
import red.filo.app.comune.DocumentoPdf
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.LimitiDelModello
import red.filo.app.comune.contratti.StatoArgomento
import red.filo.app.comune.pesoInFrase
import red.filo.app.comune.pulito

/** Un file che non si può prendere: [stato] è ciò che si legge sotto il suo nome. */
internal class NonPreso(val stato: StatoArgomento) : Exception(stato.frase)

internal fun errore(frase: String, passa: Boolean = false) =
    StatoArgomento(frase, if (passa) StatoArgomento.Tipo.ERRORE_CHE_PASSA else StatoArgomento.Tipo.ERRORE)

internal val ROVINATO = errore("Questo file è rovinato, non si apre.")
internal val NON_ME_LO_LASCIA = errore("L'altra app non me lo lascia più leggere. Condividilo di nuovo.")
private val FOTO_SCONOSCIUTA = errore("Questa foto non la so leggere. Mandamela in JPEG.")
private val SENZA_MEMORIA = errore("È troppo grande per la memoria di questo telefono.", passa = true)
private val PASSWORD = errore("Questo PDF ha una password. Mandamelo senza.")
private val SENZA_SPAZIO = errore("Non c'è spazio sul telefono per tenerlo.", passa = true)
private val INTERROTTO = errore("La copia si è interrotta. Tocca per riprovare.", passa = true)

/** Ciò che sa fare solo un telefono: sul computer delle prove le foto e i PDF non si aprono. */
internal interface Officina {
    /** Vedi [preparaFoto]. */
    fun foto(da: File, a: File, limiti: LimitiDelModello): FotoPronta

    /** Le foto da mandare, dall'alto in basso: lei stessa, o le sue [strisce] scritte nei file che dà [dove]. */
    fun aPezzi(foto: File, limiti: LimitiDelModello, dove: (IntRange) -> File): List<File>

    /** Lancia `SecurityException` se vuole una password. */
    fun pagine(pdf: File): Int

    /** Vedi [ridisegnaPdf]. Senza [pagine], tutte. */
    fun ridisegna(da: File, pagine: IntRange?, a: File, fatte: (Int) -> Unit)
}

internal object OfficinaVera : Officina {
    override fun foto(da: File, a: File, limiti: LimitiDelModello) = preparaFoto(da, a, limiti)

    override fun aPezzi(foto: File, limiti: LimitiDelModello, dove: (IntRange) -> File): List<File> {
        val strisce = strisceDi(foto, limiti)
        if (strisce.size == 1) return listOf(foto)
        return strisce.map { righe ->
            dove(righe).also { pezzo ->
                if (pezzo.exists()) return@also
                val inCorso = File("${pezzo.path}.${System.nanoTime()}.parte")
                val scritto = righeDi(foto) { righe }.let { b -> inCorso.outputStream().use { b.compress(Bitmap.CompressFormat.JPEG, 90, it) }.also { b.recycle() } }
                if (!scritto || !inCorso.renameTo(pezzo)) { inCorso.delete(); throw IOException("pezzo non scritto") }
            }
        }
    }

    override fun pagine(pdf: File) = PagineDisegnate(pdf).use { it.quante }
    override fun ridisegna(da: File, pagine: IntRange?, a: File, fatte: (Int) -> Unit) = PagineDisegnate(da).use { aperto ->
        a.outputStream().buffered().use { ridisegnaPdf(aperto, pagine ?: 1..aperto.quante, it, fatte) }
    }
}

/** [impronta]: di ciò che ha dato l'altra app, per riconoscere la stessa cosa condivisa due volte. */
internal class Copiato(val allegato: Allegato, val impronta: String)

/**
 * Porta un file di un'altra app dentro [tenuto], pronto per il modello. [chi]: l'indirizzo della copia. [nome] si sa per
 * primo, [aChePunto] arriva solo se dura. Lancia [NonPreso].
 */
internal suspend fun copia(
    da: Uri, tenuto: File, chi: String, archivi: ContentResolver, officina: Officina, limiti: LimitiDelModello,
    nome: (String) -> Unit, aChePunto: (String) -> Unit,
): Copiato {
    val (detto, grande) = nomeEMisura(archivi, da)
    detto?.let(nome)
    if (grande != null && grande > MASSIMO) throw NonPreso(troppo(grande))
    if (grande != null && grande > tenuto.parentFile!!.usableSpace) throw NonPreso(SENZA_SPAZIO)
    val parte = File("${tenuto.path}.parte")
    val pronta = File("${tenuto.path}.pronta")
    try {
        val impronta = MessageDigest.getInstance("SHA-256")
        val apri = try {
            archivi.openInputStream(da) ?: throw NonPreso(NON_ME_LO_LASCIA)
        } catch (_: IOException) {
            throw NonPreso(NON_ME_LO_LASCIA)
        } catch (_: RuntimeException) {
            // Oltre al permesso ritirato: un guasto dell'altra app arriva qui com'è, e non deve chiudere Filo.
            throw NonPreso(NON_ME_LO_LASCIA)
        }
        val tipo = apri.use { porta(it, parte, impronta, grande, aChePunto) }
        val allegato = prepara(tipo, parte, pronta, tenuto, chi, detto, officina, limiti, aChePunto)
        return Copiato(allegato, impronta.digest().joinToString("") { "%02x".format(it) })
    } finally {
        parte.delete()
        pronta.delete()
    }
}

/** Lo stesso, di un testo che un'area di Filo ha già. */
internal fun daTesto(testo: String, tenuto: File, file: Allegato.File): Copiato {
    val byte = testo.toByteArray()
    scrivendo { tenuto.writeBytes(byte) }
    val impronta = MessageDigest.getInstance("SHA-256").digest(byte).joinToString("") { "%02x".format(it) }
    return Copiato(file.copy(tipo = "text/plain", dimensione = tenuto.length(), pagine = PagineDiTesto(tenuto).quante), impronta)
}

/** Il tipo vero si guarda prima di copiare: di un video non si copiano due giga per poi dire di no. */
private suspend fun porta(da: InputStream, a: File, impronta: MessageDigest, grande: Long?, aChePunto: (String) -> Unit): Tipo {
    val inizio = leggendo { da.primi(INIZIO) }
    val tipo = riconosci(inizio)
    tipo.frase?.let { throw NonPreso(errore(it)) }
    val cominciata = System.nanoTime()
    var detto = cominciata
    var copiati = 0L
    val uscita = scrivendo { a.outputStream() }
    try {
        var pezzo = inizio
        var n = inizio.size
        while (n >= 0) {
            coroutineContext.ensureActive()
            scrivendo { uscita.write(pezzo, 0, n) }
            impronta.update(pezzo, 0, n)
            copiati += n
            if (copiati > MASSIMO) throw NonPreso(troppo(copiati))
            val adesso = System.nanoTime()
            if (adesso - cominciata > SI_VEDE && adesso - detto > SI_VEDE / 3) {
                detto = adesso
                aChePunto(if (grande != null && grande >= copiati) "copio, ${copiati * 100 / grande}%" else "copio, ${pesoInFrase(copiati)}")
            }
            if (pezzo.size < PEZZO) pezzo = ByteArray(PEZZO)
            n = leggendo { da.read(pezzo) }
        }
    } finally {
        runCatching { uscita.close() }
    }
    return tipo
}

private suspend fun prepara(
    tipo: Tipo, parte: File, pronta: File, tenuto: File, chi: String, nome: String?, officina: Officina, limiti: LimitiDelModello, aChePunto: (String) -> Unit,
): Allegato = when (tipo) {
    Tipo.FOTO, Tipo.FOTO_GREZZA -> {
        val foto = aprendo(if (tipo == Tipo.FOTO) ROVINATO else FOTO_SCONOSCIUTA) { officina.foto(parte, pronta, limiti) }
        coroutineContext.ensureActive()
        metti(pronta, tenuto)
        Allegato.Immagine(chi, "image/jpeg", nome, foto.senzaPosizione, foto.pezzi)
    }
    Tipo.PDF -> {
        val pagine = aprendo { officina.pagine(parte) }
        if (pagine == 0) throw NonPreso(ROVINATO)
        // Si apre senza password ma è cifrato lo stesso: il modello lo rifiuta com'è.
        val protetto = runCatching { conIByte(parte) { DocumentoPdf(it).protetto } }.getOrDefault(false)
        if (protetto) {
            val cominciata = System.nanoTime()
            aprendo { officina.ridisegna(parte, null, pronta) { if (System.nanoTime() - cominciata > SI_VEDE) aChePunto("preparo, ${it * 100 / pagine}%") } }
        }
        coroutineContext.ensureActive()
        metti(if (protetto) pronta else parte, tenuto)
        Allegato.File(chi, nome ?: "Documento.pdf", PDF, tenuto.length(), pagine)
    }
    else -> {
        scrivendo { if (tipo == Tipo.RTF) rtfInTesto(parte, pronta) else inUtf8(parte, pronta) }
        coroutineContext.ensureActive()
        metti(pronta, tenuto)
        Allegato.File(chi, nome ?: "Testo.txt", "text/plain", tenuto.length(), PagineDiTesto(tenuto).quante)
    }
}

private fun metti(pronta: File, tenuto: File) {
    if (!pronta.renameTo(tenuto)) throw NonPreso(SENZA_SPAZIO)
}

private inline fun <T> leggendo(fai: () -> T): T = try {
    fai()
} catch (_: IOException) {
    throw NonPreso(INTERROTTO)
} catch (_: SecurityException) {
    throw NonPreso(NON_ME_LO_LASCIA)
}

private inline fun <T> scrivendo(fai: () -> T): T = try {
    fai()
} catch (_: IOException) {
    throw NonPreso(SENZA_SPAZIO)
}

private inline fun <T> aprendo(seNo: StatoArgomento = ROVINATO, fai: () -> T): T = try {
    fai()
} catch (_: SecurityException) {
    throw NonPreso(PASSWORD)
} catch (e: IOException) {
    throw NonPreso(if (e.cause?.message.orEmpty().contains("ENOSPC") || e.message.orEmpty().contains("ENOSPC")) SENZA_SPAZIO else seNo)
} catch (_: RuntimeException) {
    // Certi file rovinati fanno lanciare ad Android tutt'altro.
    throw NonPreso(seNo)
} catch (_: OutOfMemoryError) {
    throw NonPreso(SENZA_MEMORIA)
}

private fun nomeEMisura(archivi: ContentResolver, da: Uri): Pair<String?, Long?> {
    val scritto = runCatching {
        archivi.query(da, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { righe ->
            if (!righe.moveToFirst()) return@use null
            val nome = righe.getColumnIndex(OpenableColumns.DISPLAY_NAME).takeIf { it >= 0 }?.let(righe::getString)
            val misura = righe.getColumnIndex(OpenableColumns.SIZE).takeIf { it >= 0 && !righe.isNull(it) }?.let(righe::getLong)
            nome to misura?.takeIf { it > 0 }
        }
    }.getOrNull()
    return (scritto?.first ?: da.lastPathSegment?.substringAfterLast('/')?.takeIf { '.' in it })?.pulito()?.ifEmpty { null } to scritto?.second
}

private fun troppo(byte: Long) = errore("Pesa ${pesoInFrase(byte)}, ne prendo fino a ${pesoInFrase(MASSIMO)}.")

/** Oltre, un file non si legge più in un colpo solo. */
private const val MASSIMO = 2_000_000_000L
private const val PEZZO = 65_536

/** Un'attesa più corta non si annuncia. */
private const val SI_VEDE = 700_000_000L
