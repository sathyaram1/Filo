package red.filo.app.comune.archivio

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

/**
 * Cosa ha scelto l'utente, e da lì Filo impara: il risultato aperto, quello da cui è tornato indietro, la proposta mandata
 * via, l'app tenuta o esclusa. [cosa] è ciò che ha scelto, [frase] cosa aveva scritto. Di una proposta [cosa] è la
 * `chiave`, per non rifarla, e [tipo] il suo `tipo`, per contare i rifiuti. Di una persona aperta dalla ricerca [tipo] è il
 * modo («vnd…» o «telefono»), per riaprirla in quello. CHIESTA e ABBANDONATA sono le ricerche andate a vuoto: [cosa] è
 * vuota e [frase] è il testo, finito a Filo o lasciato lì.
 */
@Entity(tableName = "scelte", indices = [Index("dove", "scelta", "cosa"), Index("quando")])
data class RigaScelta(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val quando: Long,
    val dove: Dove,
    val scelta: Gesto,
    val cosa: String,
    val tipo: String? = null,
    val frase: String? = null,
) {
    // In tabella ci sono i nomi: non si cambiano più (InTestoTest).
    // AZIONI: la persona o l'app a cui è andata un'azione, e da lì si sceglie fra due con lo stesso nome.
    enum class Dove { RICERCA, QUATTRO_APP, RIGA, AZIONI }
    enum class Gesto { APERTA, SBAGLIATA, RIFIUTATA, TIENILA, ESCLUSA, CHIESTA, ABBANDONATA }

    companion object {
        /** Quanti no servono perché Filo smetta di proporre una cosa, in ogni posto in cui propone. */
        const val RIFIUTI = 2

        // La [cosa] di un'azione andata a una persona o a un'app, con la chiave che ha nella ricerca. Non si cambiano.
        fun persona(chiave: String) = "persona $chiave"
        fun app(chiave: String) = "app $chiave"
    }
}

/** Le aperture in ordine, senza quelle da cui si è tornati indietro per sceglierne un'altra. */
fun List<RigaScelta>.aperte(): List<RigaScelta> = buildList {
    for (s in this@aperte) if (s.scelta == RigaScelta.Gesto.APERTA) add(s) else if (s.scelta == RigaScelta.Gesto.SBAGLIATA) indexOfLast { it.cosa == s.cosa }.let { if (it >= 0) removeAt(it) }
}

@Dao
interface TabellaScelte {
    @Insert
    suspend fun aggiungi(riga: RigaScelta): Long

    @Query("SELECT * FROM scelte WHERE dove = :dove ORDER BY quando, id")
    fun di(dove: RigaScelta.Dove): Flow<List<RigaScelta>>

    /** Una scelta si disfa: l'app che torna fra le quattro. */
    @Query("DELETE FROM scelte WHERE dove = :dove AND scelta = :scelta AND cosa = :cosa")
    suspend fun togli(dove: RigaScelta.Dove, scelta: RigaScelta.Gesto, cosa: String)

    /** «Rimetti» su un tipo di proposta: i rifiuti ripartono da zero. */
    @Query("DELETE FROM scelte WHERE scelta = 'RIFIUTATA' AND tipo = :tipo")
    suspend fun togliRifiuti(tipo: String)
}
