package red.filo.app.aree.file

import android.content.ContentUris
import android.net.Uri
import android.provider.MediaStore
import java.time.LocalDate
import red.filo.app.comune.normalizza

/** Un file del telefono, come lo conosce l'indice. [quando]: lo scatto di una foto, l'arrivo di un file; 0 se non si sa. */
internal class FileNoto(
    val id: Long,
    val aggiunto: Long,
    val modificato: Long,
    val dimensione: Long,
    val nome: String,
    /** Dalla radice della memoria, con la barra in fondo: «Download/». */
    val cartella: String,
    /** «external_primary», o il nome della scheda. */
    val volume: String,
    val tipo: String,
    val quando: Long,
    val giorno: LocalDate?,
    /** Da chi arriva, come si legge sotto il nome. */
    val da: String?,
    /** Le parole della cartella e di chi l'ha salvato, uguali per tutti quelli della stessa cartella. */
    val parolePosto: String,
) {
    val genere = genereDi(nome, tipo)
    val screenshot = genere == Genere.FOTO && ("screenshot" in cartella.lowercase() || nome.startsWith("Screenshot", ignoreCase = true))
    val scaricato = cartella.startsWith("Download", ignoreCase = true)
    val daVedere get() = genere == Genere.FOTO || genere == Genere.VIDEO

    /** Con uno spazio davanti a ogni parola: « pdf» trova una parola che comincia così. */
    val paroleNome = " " + normalizza(nome)

    /** Android ridà lo stesso numero a un altro file dopo aver rifatto il suo elenco, e a file diversi su due telefoni. */
    val chiave get() = "$id-$aggiunto"

    val siLegge get() = siLegge(nome, tipo, dimensione)

    /** Le gallerie aprono le foto e i video solo dai loro indirizzi. */
    val indirizzo: Uri
        get() = when (genere) {
            Genere.FOTO -> ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
            Genere.VIDEO -> ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, id)
            Genere.AUDIO -> ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, id)
            else -> ContentUris.withAppendedId(MediaStore.Files.getContentUri("external"), id)
        }

    fun eLoStessoDi(altro: FileNoto) = aggiunto == altro.aggiunto && modificato == altro.modificato && dimensione == altro.dimensione && nome == altro.nome && cartella == altro.cartella && quando == altro.quando
}

private val DOCUMENTI = setOf("doc", "docx", "odt", "rtf", "txt", "md", "xls", "xlsx", "ods", "csv", "ppt", "pptx", "odp", "epub", "html", "htm", "pages", "numbers", "key")

private fun genereDi(nome: String, tipo: String): Genere {
    val e = estensione(nome)
    return when {
        tipo.startsWith("image/") -> Genere.FOTO
        tipo.startsWith("video/") -> Genere.VIDEO
        tipo.startsWith("audio/") -> Genere.AUDIO
        tipo == "application/pdf" || e == "pdf" -> Genere.PDF
        tipo.startsWith("text/") || e in DOCUMENTI -> Genere.DOCUMENTO
        else -> Genere.ALTRO
    }
}
