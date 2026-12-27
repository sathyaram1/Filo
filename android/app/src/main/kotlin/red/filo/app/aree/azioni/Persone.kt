package red.filo.app.aree.azioni

import android.provider.ContactsContract.CommonDataKinds.Phone
import android.telephony.PhoneNumberUtils
import android.telephony.TelephonyManager
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import org.json.JSONObject
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.archivio.RigaScelta.Dove
import red.filo.app.comune.archivio.RigaScelta.Gesto
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.StatoPermesso

internal data class Numero(val numero: String, val tipo: Int, val principale: Boolean) {
    val cellulare get() = tipo == Phone.TYPE_MOBILE || tipo == Phone.TYPE_WORK_MOBILE
}

internal data class Persona(val chiave: String, val nome: String, val numeri: List<Numero>)

/** [nota]: ciò che chi legge la riga deve sapere del prefisso messo da Filo. */
internal data class Completo(val numero: String, val nota: String = "")

internal class Rubrica(private val telefono: Telefono) {
    suspend fun tutte(): List<Persona> = withContext(Dispatchers.IO) {
        val campi = arrayOf(Phone.LOOKUP_KEY, Phone.DISPLAY_NAME, Phone.NUMBER, Phone.TYPE, Phone.IS_SUPER_PRIMARY)
        val righe = mutableListOf<Triple<String, String, Numero>>()
        telefono.contesto.contentResolver.query(Phone.CONTENT_URI, campi, null, null, null)?.use {
            while (it.moveToNext()) {
                val numero = it.getString(2)?.takeIf(::eUnNumero) ?: continue
                righe += Triple(it.getString(0) ?: continue, it.getString(1) ?: continue, Numero(numero, it.getInt(3), it.getInt(4) != 0))
            }
        }
        righe.groupBy { it.first }.map { (chiave, sue) -> Persona(chiave, sue[0].second, sue.map { it.third }.distinctBy { completa(it.numero).numero }) }
            // La stessa persona salvata due volte, sul telefono e nell'account, non è un omonimo.
            .distinctBy { p -> chiave(p.nome) to p.numeri.map { completa(it.numero).numero }.toSet() }
    }

    /** Col paese della SIM, non con quello della rete: all'estero le persone in rubrica restano dov'erano. */
    fun completa(numero: String): Completo {
        val pulito = PhoneNumberUtils.stripSeparators(numero)
        if (pulito.length <= BREVE) return Completo(pulito) // 112, 118 e i numeri dei servizi: un prefisso li romperebbe.
        val sim = telefono.contesto.getSystemService(TelephonyManager::class.java)?.simCountryIso.orEmpty()
        val paese = sim.ifEmpty { Locale.getDefault().country }.uppercase(Locale.ROOT)
        val intero = PhoneNumberUtils.formatNumberToE164(pulito, paese) ?: return Completo(pulito)
        val messoDaNoi = !pulito.startsWith("+") && !pulito.startsWith("00")
        return Completo(intero, if (messoDaNoi && sim.isEmpty()) ", col prefisso del paese scelto nel telefono" else "")
    }

    companion object {
        private const val BREVE = 6

        /** Anche «*» e «#» comporrebbero: ma un codice come `*#06#` certi telefoni lo eseguono appena scritto. */
        fun eUnNumero(testo: String) = testo.count(Char::isDigit) >= 3 && testo.all { it.isDigit() || it in "+ ()-./\u00a0" }
    }
}

/** Chi risponde a [detto]: il nome intero vince su un pezzo, e un errore di battitura vale solo se nessuno si chiama così. */
internal fun List<Persona>.che(detto: String): List<Persona> {
    val parole = chiave(detto).split(" ").filter { it.isNotEmpty() }.let { tutte -> tutte.filterNot { it in TITOLI }.ifEmpty { tutte } }
    if (parole.isEmpty()) return emptyList()
    fun conParole(uguale: (scritta: String, vera: String) -> Boolean) = filter { p -> chiave(p.nome).split(" ").let { sue -> parole.all { d -> sue.any { uguale(d, it) } } } }
    return filter { chiave(it.nome) == parole.joinToString(" ") }
        .ifEmpty { conParole { d, v -> d == v } }
        .ifEmpty { conParole { d, v -> d.length >= 3 && v.startsWith(d) } }
        .ifEmpty { conParole { d, v -> d == v || d.length >= 4 && unaLetteraDiDifferenza(d, v) } }
}

private val TITOLI = setOf("signor", "signora", "sig", "il", "la", "lo", "l")

/** Quante volte un'azione è andata a ognuno. Uno sbaglio corretto con «Cambia» toglie la sua volta. */
internal class Uso(private val telefono: Telefono) {
    private val scelte get() = telefono.servizi.archivio.scelte()

    suspend fun di(cosa: String): Int = scelte.di(Dove.AZIONI).first().filter { it.cosa == cosa }.sumOf { (if (it.scelta == Gesto.SBAGLIATA) -1 else 1).toInt() }
    suspend fun ultimoModo(cosa: String): String? = scelte.di(Dove.AZIONI).first().lastOrNull { it.cosa == cosa && it.scelta == Gesto.APERTA && it.tipo != null }?.tipo
    suspend fun segna(cosa: String, modo: String? = null, gesto: Gesto = Gesto.APERTA) {
        scelte.aggiungi(RigaScelta(quando = telefono.adesso(), dove = Dove.AZIONI, scelta = gesto, cosa = cosa, tipo = modo))
    }
}

/** Il più usato, se ce n'è uno: fra due alla pari sceglierebbe il caso, e allora si chiede. */
internal suspend fun <T> List<T>.piuUsato(uso: suspend (T) -> Int): T? {
    if (size < 2) return firstOrNull()
    val conti = map { it to uso(it) }.sortedByDescending { it.second }
    return conti[0].first.takeIf { conti[0].second > conti[1].second }
}

/** A chi va un messaggio o una chiamata, col numero già completo. [chiave] nulla per un numero scritto a mano. */
internal data class Destinatario(val nome: String?, val numero: String, val chiave: String?, val nota: String = "", val altriNumeri: Boolean = false, val omonimi: Boolean = false) {
    val uso get() = "persona ${chiave ?: numero}"
}

internal sealed interface Trovato {
    data class Uno(val destinatario: Destinatario) : Trovato

    /** Non si sa ancora a chi: la riga chiede, o dice cosa manca. */
    data class No(val esito: EsitoAzione) : Trovato
}

/** Un'azione che va a una persona. Fra gli argomenti di nascosto tiene chi è stato scelto, così un tocco dopo va alla stessa. */
internal abstract class AzioneVersoQualcuno(telefono: Telefono) : AzioneDelTelefono(telefono) {
    protected val rubrica = Rubrica(telefono)
    protected val uso = Uso(telefono)

    /** L'altra strada quando la persona non si trova: sceglierla a mano. */
    protected abstract fun aMano(argomenti: JSONObject): Seguito

    /** Fra i numeri di una persona, quello da usare se non ne dice uno come principale. */
    protected abstract fun preferito(numeri: List<Numero>): Numero

    protected fun JSONObject.fissato(chi: Destinatario) = con(NUMERO to chi.numero, NOME to chi.nome, CHIAVE to chi.chiave, CAMBIA to null, CHIEDI to null)

    protected suspend fun trova(argomenti: JSONObject): Trovato {
        argomenti.testo(NUMERO)?.let {
            val chi = Destinatario(argomenti.testo(NOME), it, argomenti.testo(CHIAVE))
            argomenti.testo(AL_POSTO_DI)?.let { sbagliata -> uso.segna(sbagliata, gesto = Gesto.SBAGLIATA) }
            return Trovato.Uno(chi)
        }
        val detto = argomenti.testo("persona") ?: return Trovato.No(EsitoAzione.NonRiuscita("A chi? Scrivi il nome o il numero"))
        if (Rubrica.eUnNumero(detto)) return Trovato.Uno(rubrica.completa(detto).let { Destinatario(null, it.numero, null, it.nota) })
        if (servizi.permessi.stato(Permesso.PERSONE) != StatoPermesso.DATO) {
            if (argomenti.siNo(CHIEDI) != true) {
                val si = argomenti.seguito(Permesso.PERSONE.motivo, CHIEDI to true)
                return Trovato.No(EsitoAzione.NonRiuscita("Per trovare $detto devo vedere le persone in rubrica", listOf(si, aMano(argomenti)), daScegliere = true))
            }
            if (servizi.permessi.chiedi(Permesso.PERSONE) != StatoPermesso.DATO) {
                return Trovato.No(EsitoAzione.NonRiuscita("Senza vedere la rubrica non trovo $detto", listOf(aMano(argomenti))))
            }
        }
        val trovate = rubrica.tutte().che(detto)
        val cambia = argomenti.siNo(CAMBIA) == true
        if (trovate.isEmpty()) return Trovato.No(EsitoAzione.NonRiuscita("In rubrica non trovo $detto", listOf(aMano(argomenti))))
        val scelta = if (cambia && trovate.size > 1) null else trovate.piuUsato { uso.di("persona ${it.chiave}") }
        if (scelta != null && !cambia) return Trovato.Uno(scelta.con(scelta.numeri.find { it.principale } ?: preferito(scelta.numeri), trovate.size > 1))
        // Con «Cambia» su una persona sola si sceglie fra i suoi numeri.
        val scelte = if (scelta != null) scelta.numeri.map { scelta.con(it, false) }
        else trovate.map { p -> p.con(p.numeri.find { it.principale } ?: preferito(p.numeri), true) }.filterNot { it.uso == argomenti.testo(AL_POSTO_DI) }
        if (scelte.size > TROPPI) return Trovato.No(EsitoAzione.NonRiuscita("In rubrica ci sono ${scelte.size} persone per «$detto»: scrivi anche il cognome", listOf(aMano(argomenti))))
        return Trovato.No(
            EsitoAzione.NonRiuscita(
                if (scelta != null) "Quale numero di ${scelta.nome}?" else "Quale $detto?",
                scelte.map { Seguito("${it.nome}, ${it.numero}", nome, argomenti.fissato(it).toString()) },
                daScegliere = true,
            ),
        )
    }

    private fun Persona.con(numero: Numero, omonimi: Boolean): Destinatario =
        rubrica.completa(numero.numero).let { Destinatario(nome, it.numero, chiave, it.nota, numeri.size > 1, omonimi) }

    /** «Cambia», se c'è qualcun altro o un altro numero: rifà la domanda con lo stesso testo. */
    protected fun cambia(argomenti: JSONObject, chi: Destinatario): List<Seguito> = when {
        chi.omonimi -> listOf(argomenti.seguito("Cambia", CAMBIA to true, AL_POSTO_DI to chi.uso))
        chi.altriNumeri -> listOf(argomenti.seguito("Cambia", CAMBIA to true))
        else -> emptyList()
    }

    protected companion object {
        const val NUMERO = "_numero"
        const val NOME = "_nome"
        const val CHIAVE = "_chiave"
        const val CAMBIA = "_cambia"
        const val CHIEDI = "_chiedi"
        const val AL_POSTO_DI = "_al_posto_di"
        const val TROPPI = 8
    }
}
