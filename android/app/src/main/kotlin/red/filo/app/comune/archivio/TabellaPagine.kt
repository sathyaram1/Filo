package red.filo.app.comune.archivio

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Fts4
import androidx.room.FtsOptions
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

/**
 * Una pagina web vista. Di una [delicata] ci sono solo titolo e indirizzo. [punto]: dove si stava leggendo, e [storia] gli
 * indirizzi per tornare indietro, tutti e due in JSON. [giorno]: `AAAA-MM-GG`. Una pagina in incognito qui non arriva mai.
 */
@Entity(tableName = "pagine", indices = [Index("giorno"), Index("quando"), Index("indirizzo")])
data class RigaPagina(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val quando: Long,
    val giorno: String,
    val indirizzo: String,
    val sito: String,
    val titolo: String,
    val testo: String = "",
    val punto: String? = null,
    val storia: String? = null,
    val delicata: Boolean = false,
)

/** Ciò che serve a mostrarne la riga: il testo di cento pagine riempirebbe la memoria per niente. */
data class PaginaBreve(val id: Long, val quando: Long, val giorno: String, val indirizzo: String, val sito: String, val titolo: String, val delicata: Boolean)

/** Ciò che si era scritto in un modulo e non inviato: torna nei campi se Android ha chiuso Filo. Dura una settimana. */
@Entity(tableName = "campi_a_meta")
data class RigaCampi(@PrimaryKey val pagina: Long, val quando: Long, val campi: String)

/** La riga del filo con le pagine di un giorno. */
@Entity(tableName = "giorni_pagine")
data class RigaGiornoPagine(@PrimaryKey val giorno: String, val evento: Long? = null)

private const val BREVE = "pagine.id, pagine.quando, pagine.giorno, pagine.indirizzo, pagine.sito, pagine.titolo, pagine.delicata"

@Dao
interface TabellaPagine {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun metti(riga: RigaPagina)

    @Query("SELECT * FROM pagine WHERE id = :id")
    suspend fun leggi(id: Long): RigaPagina?

    @Query("SELECT * FROM pagine WHERE indirizzo = :indirizzo ORDER BY quando DESC LIMIT 1")
    suspend fun conIndirizzo(indirizzo: String): RigaPagina?

    /** Le altre volte che si è vista la stessa pagina. Una con un modulo a metà non è un doppione. */
    @Query("SELECT id FROM pagine WHERE indirizzo = :indirizzo AND id <> :id AND id NOT IN (SELECT pagina FROM campi_a_meta)")
    suspend fun doppie(indirizzo: String, id: Long): List<Long>

    @Query("DELETE FROM pagine WHERE id = :id")
    suspend fun togli(id: Long)

    @Query("SELECT $BREVE FROM pagine WHERE giorno = :giorno ORDER BY quando DESC, id DESC")
    fun delGiorno(giorno: String): Flow<List<PaginaBreve>>

    @Query("SELECT * FROM pagine WHERE giorno = :giorno")
    suspend fun intere(giorno: String): List<RigaPagina>

    @Query("SELECT $BREVE FROM pagine ORDER BY quando DESC, id DESC LIMIT :quante")
    fun ultime(quante: Int): Flow<List<PaginaBreve>>

    @Query("SELECT testo FROM pagine WHERE testo <> '' ORDER BY quando DESC LIMIT :quante")
    suspend fun testi(quante: Int): List<String>

    @Query("SELECT $BREVE FROM pagine JOIN pagine_cercate ON pagine.id = pagine_cercate.rowid WHERE pagine_cercate MATCH :parole ORDER BY pagine.quando DESC LIMIT :quante")
    suspend fun cerca(parole: String, quante: Int): List<PaginaBreve>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun mettiCampi(riga: RigaCampi)

    @Query("SELECT * FROM campi_a_meta WHERE pagina = :pagina")
    suspend fun campi(pagina: Long): RigaCampi?

    @Query("DELETE FROM campi_a_meta WHERE pagina = :pagina")
    suspend fun togliCampi(pagina: Long)

    /** I moduli lasciati prima di [prima], e quelli di pagine che non ci sono più. */
    @Query("DELETE FROM campi_a_meta WHERE quando < :prima OR pagina NOT IN (SELECT id FROM pagine)")
    suspend fun togliCampiVecchi(prima: Long)

    @Query("SELECT $BREVE FROM pagine JOIN campi_a_meta ON pagine.id = campi_a_meta.pagina ORDER BY campi_a_meta.quando DESC")
    fun aMeta(): Flow<List<PaginaBreve>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun scriviGiorno(riga: RigaGiornoPagine)

    @Query("SELECT * FROM giorni_pagine WHERE evento IS NOT NULL ORDER BY giorno DESC")
    suspend fun giorni(): List<RigaGiornoPagine>
}

/** L'indice delle parole delle pagine, come quello del filo ([RigaCercata]). */
@Fts4(contentEntity = RigaPagina::class, tokenizer = FtsOptions.TOKENIZER_UNICODE61, tokenizerArgs = ["remove_diacritics=2"])
@Entity(tableName = "pagine_cercate")
data class RigaPaginaCercata(val indirizzo: String, val titolo: String, val testo: String)
