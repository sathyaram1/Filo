package red.filo.app.aree.filtro

import android.content.Context
import androidx.core.content.edit
import java.time.LocalDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Decisione
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.RIMETTI
import red.filo.app.comune.contratti.Seguito

/** Cosa avrebbe fatto il filtro, una notifica dopo l'altra: anche qui la prima di ogni fonte suona. */
fun simula(righe: List<RigaNotifica>, verdetti: Map<Long, Verdetto>, stato: (RigaNotifica) -> Stato): Map<Long, Decisione> {
    val zittite = mutableSetOf<String>()
    return righe.sortedWith(compareBy({ it.quando }, { it.id })).associate { riga ->
        val decisa = when (val s = stato(riga)) {
            is Stato.Passa -> Decisione(Esito.SUONA, s.perche)
            is Stato.Muta -> Decisione(Esito.SENZA_SUONO, "hai detto che ${s.fonte.nome} non deve suonare")
            is Stato.Giudica -> {
                val v = verdetti[riga.id]
                val fonte = fonteDaZittire(riga).chiave
                val ferma = s.trattiene || fonte in zittite
                if (v != null && s.siZittisce && v.rumore && v.esito != Esito.SUONA && !v.aspetta) zittite += fonte
                when {
                    v == null -> Decisione(Esito.SUONA)
                    ferma || v.esito == Esito.SUONA -> Decisione(v.esito, v.perche)
                    else -> Decisione(Esito.SUONA, "è la prima di questa fonte: il suono lo tolgo da quella dopo")
                }
            }
        }
        riga.id to decisa
    }
}

/** «Guarda prima»: le notifiche di ieri giudicate senza toccare niente. Resta scritto, e la riga nel filo le riapre. */
class Guarda(private val servizi: Servizi, private val giudice: Giudice = Giudice(servizi)) {
    /** [esiti]: solo a lavoro finito. */
    data class Vista(val giorno: String, val totale: Int, val fatte: Int = 0, val esiti: Map<Long, Decisione>? = null, val errore: ErroreModello? = null)

    private val memoria by lazy { servizi.contesto.getSharedPreferences("filtro", Context.MODE_PRIVATE) }
    private val _vista = MutableStateFlow<Vista?>(null)
    val vista: StateFlow<Vista?> = _vista.asStateFlow()
    private val verdetti = java.util.concurrent.ConcurrentHashMap<Long, Verdetto>()

    /** Quella già fatta per ieri, o quella in corso. */
    fun riprendi() {
        if (_vista.value != null) return
        val salvata = memoria.getString(FATTA, null)?.let(::JSONObject) ?: return
        val esiti = salvata.getJSONObject("esiti").let { o -> o.keys().asSequence().associate { id -> id.toLong() to o.getJSONObject(id).let { d -> Decisione(Esito.valueOf(d.getString("e")), if (d.isNull("p")) null else d.getString("p")) } } }
        _vista.value = Vista(salvata.getString("giorno"), esiti.size, esiti.size, esiti)
    }

    /** Dopo un errore riparte da ciò che manca: quelle già pagate non si rifanno. */
    fun comincia(ieri: LocalDate = LocalDate.now().minusDays(1)) {
        val giorno = ieri.toString()
        val prima = _vista.value
        if (prima != null && prima.esiti == null && prima.errore == null) return
        if (prima?.giorno != giorno) verdetti.clear()
        _vista.value = Vista(giorno, 0)
        servizi.ambito.launch {
            try {
                guarda(giorno)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                _vista.update { it?.copy(errore = ErroreModello.ALTRO) }
            }
        }
    }

    private suspend fun guarda(giorno: String) {
        val righe = servizi.archivio.notifiche().delGiorno(giorno).first()
        suspend fun stati(): Map<RigaNotifica, Stato> {
            val regole = Regole(servizi.archivio.fonti().tutte().first())
            return righe.associateWith { r -> if (suonaSempre(servizi.contesto, r.pacchetto)) Stato.Passa(null) else regole.stato(r, System.currentTimeMillis()) }
        }
        val daFare = stati().filter { (r, s) -> s is Stato.Giudica && !verdetti.containsKey(r.id) }.keys.toList()
        _vista.value = Vista(giorno, righe.size, righe.size - daFare.size)
        val insieme = Semaphore(IN_PARALLELO)
        val errori = coroutineScope {
            daFare.chunked(PER_VOLTA).map { gruppo ->
                async {
                    insieme.withPermit {
                        val voci = giudice.prepara(gruppo).voci
                        val risposta = if (voci.isEmpty()) Giudicate(emptyMap(), null) else giudice.giudica(voci)
                        risposta.verdetti.forEach { (i, v) -> verdetti[voci[i].riga.id] = v }
                        _vista.update { it?.copy(fatte = it.fatte + gruppo.size - voci.size + risposta.verdetti.size) }
                        risposta.errore ?: ErroreModello.ALTRO.takeIf { risposta.verdetti.size < voci.size }
                    }
                }
            }.awaitAll().filterNotNull()
        }
        if (errori.isNotEmpty()) return _vista.update { it?.copy(errore = errori.first()) }
        // Una regola detta mentre guardava vale già qui.
        val adesso = stati()
        val esiti = simula(righe, verdetti) { adesso.getValue(it) }.mapValues { (id, d) ->
            // Il telefono non l'ha fatta suonare: il filtro non l'avrebbe riaccesa.
            if (d.esito == Esito.SUONA && righe.find { it.id == id }?.suonata == false) Decisione(Esito.SENZA_SUONO, "la sua app non la fa suonare") else d
        }
        val scritti = JSONObject().apply { esiti.forEach { (id, d) -> put("$id", JSONObject().put("e", d.esito.name).put("p", d.perche)) } }
        memoria.edit { putString(FATTA, JSONObject().put("giorno", giorno).put("esiti", scritti).toString()) }
        racconta(righe, esiti)
        _vista.value = Vista(giorno, righe.size, righe.size, esiti)
    }

    private suspend fun racconta(righe: List<RigaNotifica>, esiti: Map<Long, Decisione>) {
        val riga = CosaNelFilo.Azione(
            frase(righe, esiti), soloQui = true, perche = "Ho solo guardato: non ho tolto il suono a niente.",
            tocco = Seguito("Vedi", FiltroPerche.NOME, JSONObject().put("apri", Filtro.GUARDA).toString(), resta = true),
            seguiti = if (servizi.impostazioni.leggi(Filtro.ACCESO)) emptyList() else listOf(Seguito("Accendi", FiltroNotifiche.NOME, JSONObject().put("acceso", true).put(FiltroNotifiche.SUBITO, Filtro.codiceDelSi(servizi.contesto)).toString())),
        )
        val prima = memoria.getLong(RIGA, 0)
        if (prima == 0L || (servizi.filo.leggi(prima)?.cosa as? CosaNelFilo.Azione)?.testo?.startsWith(IERI) != true || !servizi.filo.aggiorna(prima, riga)) {
            memoria.edit { putLong(RIGA, 0L + servizi.filo.aggiungi(riga).id) }
        }
    }

    companion object {
        private const val FATTA = "guardata"
        private const val RIGA = "guardata_riga"
        private const val IN_PARALLELO = 4
        private const val IERI = "Ieri "

        fun frase(righe: List<RigaNotifica>, esiti: Map<Long, Decisione>): String {
            val daParte = esiti.values.count { it.esito == Esito.DA_PARTE }
            val zitte = righe.count { it.suonata != false && esiti[it.id]?.esito == Esito.SENZA_SUONO }
            fun quante(n: Int) = if (n == 1) "1 notifica" else "$n notifiche"
            return IERI + when {
                righe.isEmpty() -> "non ho visto notifiche"
                daParte == 0 && zitte == 0 -> "avrei lasciato suonare tutto"
                zitte == 0 -> "avrei messo da parte ${quante(daParte)}"
                daParte == 0 -> "avrei tolto il suono a ${quante(zitte)}"
                else -> "avrei messo da parte ${quante(daParte)} e tolto il suono ${if (zitte == 1) "a un'altra" else "ad altre $zitte"}"
            }
        }
    }
}
