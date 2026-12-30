package red.filo.app.comune.archivio

import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Update
import java.security.MessageDigest
import kotlinx.coroutines.flow.Flow

/**
 * Le notifiche arrivate: una riga per arrivo, e in una chat una per messaggio. Il testo ci entra già [coperta] se porta un
 * codice di accesso o viene da una banca: qui non passa mai in chiaro. [esito] è quello di Filo, [giudizio] quello
 * dell'utente.
 */
@Entity(tableName = "notifiche", indices = [Index("quando"), Index("chiave"), Index("giorno")])
data class RigaNotifica(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    /** Per ritrovarla nella tendina finché c'è: l'[improntaDellaChiave] di Android, che dentro può avere un numero o un nome. */
    val chiave: String,
    val pacchetto: String,
    val canale: String?,
    /** Il nome della chat come lo mostra la sua app. In una chat a due può mancare, e vale [mittente]: da qui le chat recenti. */
    val conversazione: String?,
    val mittente: String?,
    val titolo: String?,
    val testo: String?,
    val coperta: Boolean,
    val quando: Long,
    val apertaIl: Long? = null,
    /** Quando è sparita dalla tendina senza essere aperta: [fine] dice per mano di chi. Nullo anche se non si sa. */
    val toltaIl: Long? = null,
    val esito: Esito? = null,
    val giudizio: Giudizio? = null,
    /** Il nome dell'app, che si legge anche dopo che è stata disinstallata. */
    val app: String? = null,
    /** `AAAA-MM-GG` dov'era il telefono in quel momento: non cambia viaggiando. */
    @ColumnInfo(defaultValue = "") val giorno: String = "",
    /** Nullo se non si può sapere. */
    val suonata: Boolean? = null,
    /** Nullo finché è nella tendina. */
    val fine: Fine? = null,
    /** Di queste si scrive solo di che tipo sono. */
    val riservata: Riservata? = null,
    /** Tolta dall'utente. Il testo se ne va poco dopo, la riga resta: se la notifica è ancora nella tendina non deve rientrare. */
    @ColumnInfo(defaultValue = "0") val nascosta: Boolean = false,
    /** Perché quell'[esito], detto a chi usa il telefono. */
    val perche: String? = null,
    /** Se qualcuno aspetta una risposta. Nullo se nessuno l'ha giudicata. */
    val aspetta: Boolean? = null,
    /** Cosa dice, in breve. */
    val frase: String? = null,
    /** L'ora della risposta che chi usa il telefono ha scritto dopo, se l'app la mostra fra i messaggi. */
    val rispostaIl: Long? = null,
) {
    /** L'ha mandata qualcuno, non un'app. */
    val daUnaPersona: Boolean get() = riservata == null && (conversazione != null || mittente != null)

    /** Una chat a due porta il nome di chi scrive. */
    val inPrivato: Boolean get() = conversazione != null && conversazione == mittente
    val inGruppo: Boolean get() = conversazione != null && !inPrivato

    /** Un'app può riusare la stessa notifica per un'altra chat, e certe scrivono il nome solo nel titolo. */
    fun stessaChat(altra: RigaNotifica): Boolean = (conversazione ?: mittente ?: titolo) == (altra.conversazione ?: altra.mittente ?: altra.titolo)

    // In tabella ci sono i nomi: non si cambiano più (InTestoTest).
    enum class Esito { SUONA, SENZA_SUONO, DA_PARTE }
    enum class Giudizio { DOVEVA_SUONARE, NON_DOVEVA_SUONARE }
    enum class Fine { APERTA, TOLTA, TOLTA_DALL_APP, NON_SI_SA }
    enum class Riservata { BANCA, PAGAMENTI, SALUTE }
}

fun improntaDellaChiave(chiave: String): String =
    MessageDigest.getInstance("SHA-256").digest(chiave.toByteArray()).take(16).joinToString("") { "%02x".format(it) }

data class ContoDelGiorno(val giorno: String, val quante: Int)

@Dao
interface TabellaNotifiche {
    @Insert
    suspend fun aggiungi(riga: RigaNotifica): Long

    @Update
    suspend fun aggiorna(riga: RigaNotifica): Int

    /**
     * L'ultima con quella chiave: Android la riusa quando la notifica cambia. Per ora e non per id: quelle rimesse da una
     * copia sono più vecchie e hanno gli id più alti.
     */
    @Query("SELECT * FROM notifiche WHERE chiave = :chiave ORDER BY quando DESC, id DESC LIMIT 1")
    suspend fun ultima(chiave: String): RigaNotifica?

    @Query("SELECT * FROM notifiche WHERE quando >= :da AND quando < :a AND nascosta = 0 ORDER BY quando, id")
    fun fra(da: Long, a: Long): Flow<List<RigaNotifica>>

    @Query("DELETE FROM notifiche WHERE id = :id")
    suspend fun togli(id: Long)

    @Query("SELECT * FROM notifiche WHERE id = :id")
    suspend fun leggi(id: Long): RigaNotifica?

    /** Anche le nascoste, come le due qui sotto: servono a riconoscere ciò che è già passato. */
    @Query("SELECT * FROM notifiche WHERE chiave = :chiave AND (quando >= :da OR fine IS NULL) ORDER BY quando, id")
    suspend fun dellaChiave(chiave: String, da: Long): List<RigaNotifica>

    @Query("SELECT * FROM notifiche WHERE fine IS NULL")
    suspend fun nellaTendina(): List<RigaNotifica>

    /** L'app mostra una risposta dell'utente: chi aveva scritto prima non aspetta più. */
    @Query("UPDATE notifiche SET rispostaIl = :quando WHERE chiave = :chiave AND conversazione IS :conversazione AND quando <= :quando AND rispostaIl IS NULL")
    suspend fun risposto(chiave: String, conversazione: String?, quando: Long)

    @Query("SELECT * FROM notifiche WHERE giorno = :giorno AND nascosta = 0 ORDER BY quando, id")
    fun delGiorno(giorno: String): Flow<List<RigaNotifica>>

    /** Anche le tolte dall'utente: sono arrivate, e il conto serve a sapere quante ne arrivano. */
    @Query("SELECT giorno, COUNT(*) AS quante FROM notifiche GROUP BY giorno")
    fun perGiorno(): Flow<List<ContoDelGiorno>>

    @Query("SELECT * FROM notifiche WHERE id > :dopo ORDER BY id LIMIT :quante")
    suspend fun pagina(dopo: Long, quante: Int): List<RigaNotifica>

    /** Dalla più recente. */
    @Query("SELECT * FROM notifiche WHERE pacchetto = :pacchetto AND nascosta = 0 ORDER BY quando DESC, id DESC LIMIT :quante")
    suspend fun ultimeDi(pacchetto: String, quante: Int): List<RigaNotifica>

    @Query("SELECT * FROM notifiche WHERE nascosta = 0 AND riservata IS NULL ORDER BY quando DESC, id DESC LIMIT :quante")
    fun ultime(quante: Int): Flow<List<RigaNotifica>>

    @Query("SELECT COALESCE(MAX(id), 0) FROM notifiche")
    suspend fun ultimoId(): Long

    @Query("SELECT COUNT(*) FROM notifiche WHERE pacchetto = :pacchetto AND nascosta = 0")
    suspend fun quanteDi(pacchetto: String): Int

    @Query("SELECT DISTINCT giorno FROM notifiche WHERE pacchetto = :pacchetto")
    suspend fun giorniDi(pacchetto: String): List<String>

    @Query("DELETE FROM notifiche WHERE pacchetto = :pacchetto")
    suspend fun togliApp(pacchetto: String)

    @Query("UPDATE notifiche SET nascosta = :nascosta WHERE id IN (:id)")
    suspend fun nascondi(id: List<Long>, nascosta: Boolean)

    /** Di ciò che l'utente ha tolto non resta niente da leggere, tranne quelle in [tranne], che può ancora rimettere. */
    @Query(
        "UPDATE notifiche SET canale = NULL, conversazione = NULL, mittente = NULL, titolo = NULL, testo = NULL, app = NULL, giudizio = NULL, perche = NULL, frase = NULL " +
            "WHERE nascosta = 1 AND id NOT IN (:tranne)",
    )
    suspend fun svuotaNascoste(tranne: List<Long>)

    /** Sparite dalla tendina da un pezzo, non possono più rientrare: non resta scritto nemmeno di che app erano, solo che è arrivata una notifica. */
    @Query("UPDATE notifiche SET pacchetto = '', chiave = '', riservata = NULL WHERE nascosta = 1 AND fine IS NOT NULL AND quando < :prima AND chiave != '' AND id NOT IN (:tranne)")
    suspend fun scioglieNascoste(prima: Long, tranne: List<Long>)
}
