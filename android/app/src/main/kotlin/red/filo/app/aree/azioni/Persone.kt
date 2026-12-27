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

internal class Rubrica(private val telefono: Telefono) {
    private val sim get() = telefono.contesto.getSystemService(TelephonyManager::class.java)?.simCountryIso.orEmpty()

    /** Quello della SIM e non della rete: all'estero le persone in rubrica restano dov'erano. */
    private val paese get() = sim.ifEmpty { Locale.getDefault().country }.uppercase(Locale.ROOT)

    suspend fun tutte(): List<Persona> = withContext(Dispatchers.IO) {
        val campi = arrayOf(Phone.LOOKUP_KEY, Phone.DISPLAY_NAME, Phone.NUMBER, Phone.TYPE, Phone.IS_SUPER_PRIMARY)
        val righe = mutableListOf<Triple<String, String, Numero>>()
        telefono.contesto.contentResolver.query(Phone.CONTENT_URI, campi, null, null, null)?.use {
            while (it.moveToNext()) {
                val numero = it.getString(2)?.takeIf(::eUnNumero) ?: continue
                righe += Triple(it.getString(0) ?: continue, it.getString(1) ?: continue, Numero(completa(numero), it.getInt(3), it.getInt(4) != 0))
            }
        }
        righe.groupBy { it.first }.map { (chiave, sue) -> Persona(chiave, sue[0].second, sue.map { it.third }.distinctBy { it.numero }) }
            // La stessa persona salvata due volte, sul telefono e nell'account, non è un omonimo.
            .distinctBy { p -> chiave(p.nome) to p.numeri.map { it.numero }.toSet() }
    }

    fun completa(numero: String): String {
        val pulito = PhoneNumberUtils.stripSeparators(numero)
        return if (pulito.length <= BREVE) pulito else PhoneNumberUtils.formatNumberToE164(pulito, paese) ?: pulito
    }

    /** Senza SIM il paese è quello scelto nel telefono, e chi legge la riga deve saperlo. */
    fun nota(scritto: String): String {
        val giaIntero = scritto.trim().let { it.startsWith("+") || it.startsWith("00") }
        return if (sim.isEmpty() && !giaIntero && completa(scritto).startsWith("+")) " (prefisso del paese scelto nel telefono)" else ""
    }

    fun leggibile(numero: String): String = PhoneNumberUtils.formatNumber(numero, paese) ?: numero

    companion object {
        /** 112, 118 e i numeri dei servizi: un prefisso li romperebbe. */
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
        // Una parola corta da sola somiglia a troppi nomi («ana» ad Ada e Anna): si perdona se c'è anche il cognome.
        .ifEmpty { conParole { d, v -> d == v || d.length >= (if (parole.size > 1) 3 else 4) && unaLetteraDiDifferenza(d, v) } }
}

private val TITOLI = setOf("signor", "signora", "sig", "il", "la", "lo", "l")

/** Quante volte un'azione è andata a ognuno. Uno sbaglio corretto con «Cambia» toglie la sua volta. */
internal class Uso(private val telefono: Telefono) {
    private suspend fun righe(cosa: String) = telefono.servizi.archivio.scelte().di(Dove.AZIONI).first().filter { it.cosa == cosa }

    suspend fun di(cosa: String): Int = righe(cosa).let { righe -> righe.size - 2 * righe.count { it.scelta == Gesto.SBAGLIATA } }
    suspend fun ultimoModo(cosa: String): String? = righe(cosa).lastOrNull { it.scelta == Gesto.APERTA && it.tipo != null }?.tipo
    suspend fun segna(cosa: String, modo: String? = null, gesto: Gesto = Gesto.APERTA) {
        telefono.servizi.archivio.scelte().aggiungi(RigaScelta(quando = telefono.adesso(), dove = Dove.AZIONI, scelta = gesto, cosa = cosa, tipo = modo))
    }
}

/** Il più usato, se ce n'è uno: fra due alla pari sceglierebbe il caso, e allora si chiede. */
internal suspend fun <T> List<T>.piuUsato(uso: suspend (T) -> Int): T? {
    if (size < 2) return firstOrNull()
    val conti = map { it to uso(it) }.sortedByDescending { it.second }
    return conti[0].first.takeIf { conti[0].second > conti[1].second }
}

/** [chiave] nulla per un numero scritto a mano. [indovinato]: fra più omonimi l'ha scelto Filo, e la riga lo dice. */
internal data class Destinatario(
    val nome: String?,
    val numero: String,
    val chiave: String?,
    val nota: String = "",
    val altriNumeri: Boolean = false,
    val omonimi: Boolean = false,
    val indovinato: Boolean = false,
) {
    val uso get() = "persona ${chiave ?: numero}"
    val usoDelNumero get() = "numero $numero"
}

internal sealed interface Trovato {
    data class Uno(val chi: Destinatario) : Trovato

    /** Non si sa ancora a chi: la riga chiede, o dice cosa manca. */
    data class No(val esito: EsitoAzione) : Trovato
}

/** Un'azione che va a una persona. Fra gli argomenti di nascosto tiene chi è stato scelto, così un tocco dopo va alla stessa. */
internal abstract class AzioneVersoQualcuno(telefono: Telefono) : AzioneDelTelefono(telefono) {
    protected val rubrica = Rubrica(telefono)
    protected val uso = Uso(telefono)

    /** L'altra strada quando la persona non si trova: sceglierla a mano. */
    protected abstract fun aMano(argomenti: JSONObject): Seguito

    protected fun JSONObject.fissato(chi: Destinatario) = con(
        NUMERO to chi.numero, NOME to chi.nome, CHIAVE to chi.chiave, NOTA to chi.nota, OMONIMI to chi.omonimi, ALTRI_NUMERI to chi.altriNumeri,
        CAMBIA to null, CHIEDI to null,
    )

    protected suspend fun trova(argomenti: JSONObject): Trovato {
        argomenti.testo(NUMERO)?.let {
            return Trovato.Uno(
                Destinatario(
                    argomenti.testo(NOME), it, argomenti.testo(CHIAVE), argomenti.optString(NOTA),
                    altriNumeri = argomenti.siNo(ALTRI_NUMERI) == true, omonimi = argomenti.siNo(OMONIMI) == true,
                ),
            )
        }
        val detto = argomenti.testo("persona") ?: return Trovato.No(EsitoAzione.NonRiuscita("A chi? Scrivi il nome o il numero"))
        if (Rubrica.eUnNumero(detto)) return Trovato.Uno(Destinatario(null, rubrica.completa(detto), null, rubrica.nota(detto)))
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
        if (trovate.isEmpty()) return Trovato.No(EsitoAzione.NonRiuscita("In rubrica non trovo $detto", listOf(aMano(argomenti))))
        val cambia = argomenti.siNo(CAMBIA) == true
        val scelta = if (trovate.size > 1 && cambia) null else trovate.piuUsato { uso.di("persona ${it.chiave}") }
        if (scelta != null && !cambia) return Trovato.Uno(scelta.con(numeroDi(scelta), trovate.size > 1).copy(indovinato = trovate.size > 1))
        // Con «Cambia» su una persona sola si sceglie fra i suoi numeri.
        val scelte = if (scelta != null) scelta.numeri.map { scelta.con(it, false) } else trovate.map { it.con(numeroDi(it), true) }
        val altre = scelte.filterNot { it.uso == argomenti.testo(AL_POSTO_DI) || it.usoDelNumero == argomenti.testo(AL_POSTO_DI) }
        if (altre.size > TROPPI) return Trovato.No(EsitoAzione.NonRiuscita("In rubrica ci sono ${altre.size} persone per «$detto»: scrivi anche il cognome", listOf(aMano(argomenti))))
        return Trovato.No(
            EsitoAzione.NonRiuscita(
                if (scelta != null) "Quale numero di ${scelta.nome}?" else "Quale $detto?",
                altre.map { Seguito("${it.nome}, ${rubrica.leggibile(it.numero)}", nome, argomenti.fissato(it).toString()) },
                daScegliere = true,
            ),
        )
    }

    /** Il più usato, poi quello segnato come principale in rubrica, poi un cellulare. */
    private suspend fun numeroDi(p: Persona): Numero =
        p.numeri.piuUsato { uso.di("numero ${it.numero}") } ?: p.numeri.find { it.principale } ?: p.numeri.find { it.cellulare } ?: p.numeri.first()

    private fun Persona.con(numero: Numero, omonimi: Boolean) = Destinatario(nome, numero.numero, chiave, altriNumeri = numeri.size > 1, omonimi = omonimi)

    /** «Cambia», se c'è qualcun altro o un altro numero: rifà la domanda con lo stesso testo. */
    protected fun cambia(argomenti: JSONObject, chi: Destinatario): List<Seguito> {
        val alPostoDi = if (chi.omonimi) chi.uso else if (chi.altriNumeri) chi.usoDelNumero else return emptyList()
        return listOf(argomenti.seguito("Cambia", CAMBIA to true, AL_POSTO_DI to alPostoDi, NUMERO to null))
    }

    /** Solo la prima volta: riaprire la stessa cosa non è usarla di più. */
    protected suspend fun segna(argomenti: JSONObject, chi: Destinatario, modo: String) {
        if (argomenti.siNo(RIAPRI) == true) return
        argomenti.testo(AL_POSTO_DI)?.let { uso.segna(it, gesto = Gesto.SBAGLIATA) }
        uso.segna(chi.uso, modo)
        uso.segna(chi.usoDelNumero)
    }

    protected fun JSONObject.riapri(chi: Destinatario) = fissato(chi).seguito("Apri", RIAPRI to true, AL_POSTO_DI to null, resta = true)

    protected companion object {
        const val NUMERO = "_numero"
        const val NOME = "_nome"
        const val CHIAVE = "_chiave"
        const val NOTA = "_nota"
        const val OMONIMI = "_omonimi"
        const val ALTRI_NUMERI = "_altri_numeri"
        const val CAMBIA = "_cambia"
        const val CHIEDI = "_chiedi"
        const val RIAPRI = "_riapri"
        const val A_MANO = "_a_mano"
        const val AL_POSTO_DI = "_al_posto_di"
        const val TROPPI = 8
    }
}
