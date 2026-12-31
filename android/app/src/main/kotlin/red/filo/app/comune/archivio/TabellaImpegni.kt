package red.filo.app.comune.archivio

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

/**
 * Gli impegni trovati nei messaggi e i promemoria messi dall'utente. Senza [suona] è solo una proposta. Un'ora è un istante:
 * viaggiando cambia come si scrive, non quando suona.
 */
@Entity(tableName = "impegni", indices = [Index("quando")])
data class RigaImpegno(
    /** A caso, e non un numero in fila: sta nelle righe del filo, che rientrano dal file dei dati su un altro telefono. */
    @PrimaryKey val chiave: String,
    val cosa: String,
    val quando: Long,
    val luogo: String? = null,
    /** Come il messaggio diceva l'ora, se non era un numero: «dopo pranzo». */
    val parole: String? = null,
    /** L'ora o il giorno li ha ricavati Filo. */
    val dedotta: Boolean = false,
    /** Le altre ore, e l'altro giorno, che poteva voler dire: «04:00 2027-01-07». */
    val altre: String = "",
    /** L'altro fuso nominato dal messaggio e come lo chiama: «Europe/Lisbon Lisbona». */
    val zona: String? = null,
    /** I messaggi da cui viene, in JSON: per ognuno `chiave` e `quando` della sua notifica, che valgono anche dopo un rientro. */
    val fonti: String = "[]",
    /** Le conversazioni che ne hanno parlato, una per riga: solo da lì lo si può spostare o disdire. */
    val chat: String? = null,
    /** L'ora che aveva prima che un messaggio la cambiasse. */
    val prima: Long? = null,
    /** Quando avvisare. */
    val suona: Long? = null,
    /** Quando ha suonato, o quando ci si è accorti che non aveva potuto. */
    val suonato: Long? = null,
    /** Un messaggio ne ha spostato l'ora, e l'utente non ha ancora detto sì. */
    val nuovo: Long? = null,
    /** Un messaggio l'ha disdetto: il promemoria, se c'è, aspetta che l'utente lo tolga; se no non si propone più niente. */
    val saltato: Boolean = false,
    /** L'utente non ne vuole il promemoria. */
    val via: Boolean = false,
    /** La sua riga nel filo. */
    val evento: Long? = null,
)

@Dao
interface TabellaImpegni {
    @Upsert
    suspend fun scrivi(riga: RigaImpegno)

    @Query("DELETE FROM impegni WHERE chiave = :chiave")
    suspend fun togli(chiave: String)

    @Query("SELECT * FROM impegni WHERE chiave = :chiave")
    suspend fun leggi(chiave: String): RigaImpegno?

    /** Tutti: sono pochi, e le proposte passate si tolgono. */
    @Query("SELECT * FROM impegni ORDER BY quando, chiave")
    fun tutti(): Flow<List<RigaImpegno>>
}
