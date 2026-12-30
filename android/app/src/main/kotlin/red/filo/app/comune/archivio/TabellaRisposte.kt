package red.filo.app.comune.archivio

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

/**
 * Le risposte ai messaggi: quella scritta da Filo, quella dell'utente, e com'è finita. Con un sì e un no sono due righe. Una
 * riga [Stato.NIENTE] dice solo che quei messaggi sono già stati letti dal modello, e tiene la loro [frase].
 */
@Entity(tableName = "risposte_pronte", indices = [Index("conversazione"), Index("cambiata")])
data class RigaRisposta(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    /** L'app e il nome della chat: resta la stessa quando la notifica cambia. */
    val conversazione: String,
    val pacchetto: String,
    val app: String?,
    /** A chi: la persona, o il gruppo. */
    val nome: String,
    /** L'id dell'ultimo messaggio a cui risponde, e l'impronta di tutti: cambiano se la persona scrive ancora o corregge. */
    val fino: Long,
    val impronta: String,
    val frase: String? = null,
    val testo: String = "",
    /** Il testo di prima di una riscrittura. */
    val prima: String? = null,
    val tipo: Tipo = Tipo.UNA,
    /** L'utente ci ha messo mano: Filo non la cambia e non la toglie più. */
    val sua: Boolean = false,
    /** Filo ha lasciato uno spazio per un dato che sa solo l'utente. */
    val manca: Boolean = false,
    /** Chi l'ha scritta. Nullo: l'utente. */
    val modello: String? = null,
    val stato: Stato = Stato.PRONTA,
    /** Quando Filo ne ha scritto il testo. */
    val scritta: Long,
    /** Quando è cambiato lo [stato]. */
    val cambiata: Long,
    /** La sua riga nel filo. */
    val evento: Long? = null,
) {
    // In tabella ci sono i nomi: non si cambiano più (InTestoTest).
    enum class Tipo { UNA, SI, NO, TUA }
    enum class Stato {
        NIENTE, PRONTA, RIFIUTATA,

        /** Il tocco c'è stato, e non si sa ancora com'è andata. */
        IN_MANO,

        /** L'ha presa l'app, e non ha detto se è partita. */
        AFFIDATA,
        MANDATA,

        /** L'app aperta col testo dentro, o col testo negli appunti. */
        PREPARATA, COPIATA,
        NON_PARTITA,
    }

    /** Si può ancora scriverci e mandarla. */
    val aperta get() = stato == Stato.PRONTA || stato == Stato.NON_PARTITA
}

@Dao
interface TabellaRisposte {
    @Insert
    suspend fun aggiungi(riga: RigaRisposta): Long

    @Query("SELECT * FROM risposte_pronte WHERE id = :id")
    suspend fun leggi(id: Long): RigaRisposta?

    @Query("SELECT * FROM risposte_pronte WHERE cambiata >= :da OR sua = 1 ORDER BY id")
    fun da(da: Long): Flow<List<RigaRisposta>>

    @Query("SELECT * FROM risposte_pronte WHERE conversazione = :conversazione ORDER BY id")
    suspend fun di(conversazione: String): List<RigaRisposta>

    /** Il tocco su «Manda»: il controllo e la scrittura sono un comando solo, e due tocchi non la mandano due volte. → 1 se tocca a chi chiama. */
    @Query("UPDATE risposte_pronte SET stato = 'IN_MANO', testo = :testo, cambiata = :adesso WHERE id = :id AND stato IN ('PRONTA', 'NON_PARTITA')")
    suspend fun prendi(id: Long, testo: String, adesso: Long): Int

    @Query("UPDATE risposte_pronte SET stato = :stato, cambiata = :adesso WHERE id = :id")
    suspend fun segna(id: Long, stato: RigaRisposta.Stato, adesso: Long)

    @Query("UPDATE risposte_pronte SET evento = :evento WHERE id = :id")
    suspend fun nelFilo(id: Long, evento: Long)

    /** Ciò che scrive l'utente. */
    @Query("UPDATE risposte_pronte SET testo = :testo, sua = 1 WHERE id = :id AND stato IN ('PRONTA', 'NON_PARTITA')")
    suspend fun scrivi(id: Long, testo: String)

    /** Riscritta su richiesta, solo se intanto il testo non è cambiato. [fino] e [impronta]: i messaggi a cui risponde adesso. → 1 se è riuscito. */
    @Query(
        "UPDATE risposte_pronte SET testo = :testo, prima = :prima, manca = :manca, modello = :modello, sua = 1, scritta = :adesso, " +
            "fino = :fino, impronta = :impronta, frase = CASE WHEN impronta = :impronta THEN frase END " +
            "WHERE id = :id AND testo = :daCuiParte AND stato IN ('PRONTA', 'NON_PARTITA')",
    )
    suspend fun riscrivi(id: Long, daCuiParte: String, testo: String, prima: String?, manca: Boolean, modello: String?, fino: Long, impronta: String, adesso: Long): Int

    @Query("DELETE FROM risposte_pronte WHERE id = :id")
    suspend fun togli(id: Long)

    @Query("DELETE FROM risposte_pronte WHERE conversazione = :conversazione AND stato = 'RIFIUTATA'")
    suspend fun togliRifiutate(conversazione: String)

    @Query("DELETE FROM risposte_pronte WHERE sua = 0 AND stato = 'PRONTA'")
    suspend fun togliNonToccate()

    /** Il messaggio non c'è più: ciò che Filo ne aveva scritto se ne va con lui, tranne dove l'utente ha messo mano. */
    @Query(
        "DELETE FROM risposte_pronte WHERE (stato = 'RIFIUTATA' OR sua = 0 AND stato IN ('PRONTA', 'NIENTE')) " +
            "AND fino NOT IN (SELECT id FROM notifiche WHERE nascosta = 0)",
    )
    suspend fun togliSenzaMessaggio()

    /** [vive]: le impronte di chi aspetta ancora. Una frase su altri messaggi non si mostra più, e uno può averlo cancellato chi l'ha scritto. */
    @Query("UPDATE risposte_pronte SET frase = NULL WHERE frase IS NOT NULL AND impronta NOT IN (:vive)")
    suspend fun togliFrasi(vive: List<String>)

    /** Di una chiusa a metà di un invio non si sa se è partita. */
    @Query("UPDATE risposte_pronte SET stato = 'AFFIDATA' WHERE stato = 'IN_MANO'")
    suspend fun chiudiInMano()

    @Query("DELETE FROM risposte_pronte WHERE cambiata < :prima AND (sua = 0 OR stato NOT IN ('PRONTA', 'NON_PARTITA'))")
    suspend fun togliVecchie(prima: Long)
}
