package red.filo.app.comune.archivio

import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import red.filo.app.comune.contratti.Parola

/** Le voci di ricerca, riscritte dalle loro fonti: vedi `TabellaDiRicerca`. */
@Entity(tableName = "voci_di_ricerca", primaryKeys = ["fonte", "chiave"])
data class RigaRicerca(
    val fonte: String,
    val chiave: String,
    val tipo: String,
    val nome: String,
    val sottotitolo: String?,
    val icona: String?,
    val peso: Double,
    val apri: String,
)

/** Le parole a cui una voce risponde. Stanno a parte perché quelle imparate restano quando la fonte riscrive le voci. */
@Entity(tableName = "parole", primaryKeys = ["fonte", "chiave", "testo", "origine"])
data class RigaParola(
    val fonte: String,
    val chiave: String,
    val testo: String,
    val origine: String,
    @ColumnInfo(defaultValue = "2") val peso: Int = Parola.PESO,
)

@Dao
interface TabellaRicerca {
    @Query("SELECT * FROM voci_di_ricerca")
    suspend fun voci(): List<RigaRicerca>

    @Query("SELECT * FROM parole")
    suspend fun parole(): List<RigaParola>

    @Transaction
    suspend fun tutto(): Pair<List<RigaRicerca>, List<RigaParola>> = voci() to parole()

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun metti(voci: List<RigaRicerca>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun mettiParole(parole: List<RigaParola>)

    @Query("DELETE FROM voci_di_ricerca WHERE fonte = :fonte")
    suspend fun togliVoci(fonte: String)

    @Query("DELETE FROM parole WHERE fonte = :fonte AND origine = :origine")
    suspend fun togliParole(fonte: String, origine: String)

    @Query("DELETE FROM parole WHERE fonte = :fonte AND chiave = :chiave AND testo = :testo AND origine = :origine")
    suspend fun dimentica(fonte: String, chiave: String, testo: String, origine: String)

    @Transaction
    suspend fun riscrivi(fonte: String, voci: List<RigaRicerca>, parole: List<RigaParola>, origineDelNome: String) {
        togliVoci(fonte)
        togliParole(fonte, origineDelNome)
        metti(voci)
        mettiParole(parole)
    }
}
