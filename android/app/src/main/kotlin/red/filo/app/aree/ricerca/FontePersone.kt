package red.filo.app.aree.ricerca

import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.ContactsContract.CommonDataKinds
import android.provider.ContactsContract.Data
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Icona
import red.filo.app.comune.contratti.Permessi
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.comune.normalizza

/** Una strada per arrivare a una persona. [id] resta scritto fra le scelte (`RigaScelta.tipo`): è così che la prossima volta si riapre quella. */
class Modo(val id: String, val nome: String, val intento: Intent, val pacchetto: String? = null)

/** [distingue]: la ditta o le ultime cifre, solo se un'altra persona ha lo stesso nome. */
class Persona(val nome: String, val modi: List<Modo>, val distingue: String?) {
    val chiama get() = modi.find { it.id == TELEFONO }
    val scrivi get() = modi.firstOrNull { it.id != TELEFONO }
}

const val TELEFONO = "telefono"
private const val MESSAGGI = "messaggi"
private const val POSTA = "email"

/**
 * Le app di chat che lasciano nei contatti la loro riga, e quale. Solo quelle che aprono la conversazione: le stesse app ne
 * mettono altre che fanno partire la chiamata, e da un tocco sul nome una chiamata non deve partire mai.
 */
private val CHAT = listOf(
    Triple("vnd.android.cursor.item/vnd.com.whatsapp.profile", "WhatsApp", "com.whatsapp"),
    Triple("vnd.android.cursor.item/vnd.com.whatsapp.w4b.profile", "WhatsApp Business", "com.whatsapp.w4b"),
    Triple("vnd.android.cursor.item/vnd.org.telegram.messenger.android.profile", "Telegram", "org.telegram.messenger"),
    Triple("vnd.android.cursor.item/vnd.org.thoughtcrime.securesms.contact", "Signal", "org.thoughtcrime.securesms"),
    Triple("vnd.android.cursor.item/vnd.com.viber.voip.viber_number_message", "Viber", "com.viber.voip"),
    Triple("vnd.android.cursor.item/vnd.ch.threema.app.profile", "Threema", "ch.threema.app"),
)

/** [ultimiModi]: come si è aperta l'ultima volta ogni persona, dalla sua chiave. */
class FontePersone(private val contesto: Context, private val permessi: Permessi, private val ultimiModi: suspend () -> Map<String, String>) : FonteDiRicerca {
    override val nome = NOME
    override val permesso = Permesso.PERSONE

    /** Vuota finché i contatti non si sono letti almeno una volta da quando l'app è partita. */
    @Volatile
    var persone: Map<String, Persona> = emptyMap()
        private set

    override suspend fun aggiorna(tabella: TabellaDiRicerca) {
        val righe = if (permessi.stato(Permesso.PERSONE) == StatoPermesso.DATO) leggi() ?: return else emptyList()
        val ultimi = ultimiModi()
        val lette = persone(righe)
        persone = lette.mapValues { it.value.first }
        tabella.scrivi(NOME, lette.map { (chiave, letta) ->
            val (persona, foto) = letta
            // Mai usata: la chat, se ce n'è una; altrimenti i messaggi del telefono, e la chiamata per ultima.
            val modo = persona.modi.find { it.id == ultimi[chiave] } ?: persona.modi.first()
            VoceDiRicerca(
                NOME, chiave, TipoDiVoce.PERSONA, persona.nome, listOfNotNull(modo.nome, persona.distingue).joinToString(" · "), foto?.let(Icona::Immagine),
                apri = Apertura.Intento(modo.intento.toUri(Intent.URI_INTENT_SCHEME)),
            )
        })
    }

    internal class Riga(val chiave: String, val nome: String, val foto: String?, val tipo: String, val id: Long, val valore: String?)

    /** Nullo se i contatti non rispondono: si tengono quelli di prima. */
    private fun leggi(): List<Riga>? = runCatching {
        val colonne = arrayOf(Data.LOOKUP_KEY, Data.DISPLAY_NAME_PRIMARY, Data.PHOTO_THUMBNAIL_URI, Data.MIMETYPE, Data._ID, Data.DATA1)
        val tipi = CHAT.map { it.first } + listOf(CommonDataKinds.Phone.CONTENT_ITEM_TYPE, CommonDataKinds.Email.CONTENT_ITEM_TYPE, CommonDataKinds.Organization.CONTENT_ITEM_TYPE)
        contesto.contentResolver.query(
            Data.CONTENT_URI, colonne, "${Data.MIMETYPE} IN (${tipi.joinToString { "?" }})", tipi.toTypedArray(),
            // Il numero e l'indirizzo scelti come principali vengono prima.
            "${Data.IS_SUPER_PRIMARY} DESC, ${Data.IS_PRIMARY} DESC, ${Data._ID}",
        )?.use { c ->
            buildList {
                while (c.moveToNext()) {
                    val chiave = c.getString(0) ?: continue
                    val nome = c.getString(1)?.takeIf { it.isNotBlank() } ?: continue
                    add(Riga(chiave, nome, c.getString(2), c.getString(3).orEmpty(), c.getLong(4), c.getString(5)))
                }
            }
        }
    }.getOrNull()

    companion object {
        const val NOME = "persone"

        /** Dalle righe dei contatti alle persone, con la foto. Chi non si può raggiungere in nessun modo non compare. */
        internal fun persone(righe: List<Riga>): Map<String, Pair<Persona, String?>> {
            val perPersona = righe.groupBy { it.chiave }
            val conLoStessoNome = perPersona.values.groupingBy { normalizza(it[0].nome) }.eachCount()
            return perPersona.mapNotNull { (chiave, sue) ->
                val numeri = sue.filter { it.tipo == CommonDataKinds.Phone.CONTENT_ITEM_TYPE }.mapNotNull { it.valore }.filter { cifre(it).length > 2 }.distinctBy { cifre(it).takeLast(9) }
                val modi = chat(sue) + numeri.flatMapIndexed { i, n -> perNumero(MESSAGGI, "Messaggi", Intent.ACTION_SENDTO, "smsto", n, i) } +
                    sue.filter { it.tipo == CommonDataKinds.Email.CONTENT_ITEM_TYPE }.mapNotNull { it.valore?.trim()?.ifEmpty { null } }.distinct()
                        .mapIndexed { i, e -> Modo(conNumero(POSTA, i, e), if (i == 0) "Email" else "Email · $e", Intent(Intent.ACTION_SENDTO, Uri.fromParts("mailto", e, null))) } +
                    numeri.flatMapIndexed { i, n -> perNumero(TELEFONO, "Telefono", Intent.ACTION_DIAL, "tel", n, i) }
                if (modi.isEmpty()) return@mapNotNull null
                val nome = sue[0].nome
                val distingue = if (conLoStessoNome.getValue(normalizza(nome)) < 2) null else
                    sue.firstOrNull { it.tipo == CommonDataKinds.Organization.CONTENT_ITEM_TYPE && !it.valore.isNullOrBlank() }?.valore ?: numeri.firstOrNull()?.let { "…${cifre(it).takeLast(4)}" }
                chiave to (Persona(nome, modi, distingue) to sue.firstNotNullOfOrNull { it.foto })
            }.toMap()
        }

        private fun chat(sue: List<Riga>) = CHAT.mapNotNull { (tipo, nome, pacchetto) ->
            sue.firstOrNull { it.tipo == tipo }?.let {
                Modo(tipo, nome, Intent(Intent.ACTION_VIEW).setDataAndType(ContentUris.withAppendedId(Data.CONTENT_URI, it.id), tipo).setPackage(pacchetto), pacchetto)
            }
        }

        /** Il primo numero ha un id senza cifre: cambiato il numero, resta il modo di prima. */
        private fun perNumero(id: String, nome: String, azione: String, schema: String, numero: String, quale: Int) =
            listOf(Modo(conNumero(id, quale, cifre(numero).takeLast(4)), if (quale == 0) nome else "$nome · $numero", Intent(azione, Uri.fromParts(schema, numero, null))))

        private fun conNumero(id: String, quale: Int, chi: String) = if (quale == 0) id else "$id/$chi"
        private fun cifre(numero: String) = numero.filter(Char::isDigit)
    }
}
