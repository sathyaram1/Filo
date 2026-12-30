package red.filo.app.aree.filtro

import android.app.Notification
import android.os.SystemClock
import android.service.notification.NotificationListenerService.REASON_CANCEL
import android.service.notification.NotificationListenerService.REASON_CANCEL_ALL
import android.service.notification.NotificationListenerService.REASON_CLICK
import android.service.notification.StatusBarNotification
import android.util.Log
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaFonte.Regola
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.archivio.RigaNotifica.Fine
import red.filo.app.comune.archivio.RigaNotifica.Giudizio
import red.filo.app.comune.archivio.improntaDellaChiave
import red.filo.app.comune.contratti.Arrivo
import red.filo.app.comune.contratti.Decisione
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.FiltroDelleNotifiche
import red.filo.app.comune.contratti.VoceDiMenu

/** [attesa]: quanto può tacere una notifica che forse conta, dall'arrivo al suono. Le altre si giudicano con calma, insieme. */
class Tempi(val raccolta: Long = 150, val attesa: Long = 5_000, val insieme: Long = 15_000, val limite: Long = 60_000)

/**
 * Il filtro acceso. Il telefono suona da sé: qui si ferma solo ciò che viene da una fonte già zittita, e per ognuna parte un
 * conto alla rovescia che la fa suonare se il giudizio non arriva. Ciò che si rompe lascia suonare.
 */
class Motore(
    private val servizi: Servizi,
    private val copie: Copie = Copie(servizi.contesto),
    private val tempi: Tempi = Tempi(),
    private val passaSempre: (StatusBarNotification) -> Boolean = { passaSempre(servizi.contesto, it) },
) : FiltroDelleNotifiche {
    private val giudice = Giudice(servizi)
    val fonti = Fonti(servizi)
    private val registro get() = servizi.aree.registroNotifiche

    /** Perché adesso il filtro lascia suonare tutto; nullo se lavora. Il primo giudizio che riesce in tempo lo rimette al lavoro. */
    private val _fermo = MutableStateFlow<String?>(null)
    val fermo: StateFlow<String?> = _fermo.asStateFlow()
    @Volatile private var guasto: String? = null
        set(perche) { field = perche; racconta() }

    /** Non c'è posto per altre copie: quelle che ci sono restano mute, le altre suonano. */
    @Volatile private var pieno = false
        set(vero) { field = vero; racconta() }

    private fun racconta() { _fermo.value = guasto ?: PIENO.takeIf { pieno } }

    @Volatile private var acceso = false
    private val regole = MutableStateFlow<Regole?>(null)

    /** Una copia nella tendina: [aspettano] quanti suoi arrivi non hanno ancora un esito, [resta] se uno di quelli decisi ci deve restare. */
    private class Copia(var messaggi: List<Copie.Messaggio>, var aspettano: Int = 0, var resta: Boolean = false)
    private val ferme = mutableMapOf<String, Copia>()

    private class Ultime<V> : LinkedHashMap<String, V>() {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, V>?) = size > 1000
    }
    private val tolte = Ultime<Boolean>()

    /** Quando si è fermata l'ultima di un gruppo: il suo riepilogo arriva subito dopo, e a volte è lui che suona. */
    private val gruppi = Ultime<Long>()

    /** Un arrivo trattenuto. Si decide una volta sola: vince chi arriva prima, il giudizio o il conto alla rovescia. */
    private class Trattenuto(val impronta: String, val da: Long) { var deciso = false }
    private val trattenuti = mutableMapOf<Arrivo, Trattenuto>()

    /** [insieme]: ha suonato perché è arrivata nella stessa notifica di una che suona. */
    private class InCoda(val arrivo: Arrivo, val righe: List<RigaNotifica>, val trattenuto: Trattenuto?, val insieme: Boolean)

    /** [stato]: com'era quando è toccato a lei; nullo se intanto non c'è più, o il filtro si è spento. */
    private class Giudicata(val riga: RigaNotifica, val stato: Stato?, val verdetto: Verdetto?) {
        val trattiene get() = stato?.trattiene == true
    }
    private val urgenti = Channel<InCoda>(Channel.UNLIMITED)
    private val lente = Channel<InCoda>(Channel.UNLIMITED)

    private fun ora() = SystemClock.elapsedRealtime()

    fun avvia() {
        servizi.ambito.launch { servizi.archivio.fonti().tutte().collect { regole.value = Regole(it) } }
        servizi.ambito.launch {
            regole.first { it != null }
            servizi.impostazioni.flusso(Filtro.ACCESO).collect { adesso ->
                val sue = copie.nellaTendina()
                // Prima di accendersi si riprende ciò che c'è già nella tendina: il messaggio dopo non deve prenderne il posto.
                val ignote = synchronized(ferme) { sue.keys.filter { ferme.putIfAbsent(it, Copia(copie.messaggi(it), resta = true)) == null } }
                acceso = adesso
                guasto = null
                // Spento, si dimenticano prima di farle suonare: un giudizio ancora in viaggio non lo fa una seconda volta.
                val appese = if (adesso) emptySet() else synchronized(ferme) { ferme.filterValues { it.aspettano > 0 }.keys.toSet().also { ferme.clear(); pieno = false } }
                // Spento, o ripartito dopo che Android l'ha chiuso: ciò che aspettava un giudizio non resta muto.
                for (impronta in appese + sue.filter { (chi, aspettava) -> aspettava && (!adesso || chi in ignote) }.keys) copie.suona(impronta)
            }
        }
        servizi.ambito.launch { raccogli(urgenti, tempi.raccolta) { gruppo -> servizi.ambito.launch { giudica(gruppo, urgente = true) } } }
        servizi.ambito.launch { raccogli(lente, tempi.insieme) { gruppo -> giudica(gruppo, urgente = false) } }
    }

    private suspend fun raccogli(da: Channel<InCoda>, quanto: Long, fai: suspend (List<InCoda>) -> Unit) {
        for (primo in da) {
            val gruppo = mutableListOf(primo)
            withTimeoutOrNull(quanto) { while (gruppo.sumOf { it.righe.size } < PER_VOLTA) gruppo += da.receive() }
            try {
                fai(gruppo)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                rotto(e)
            }
        }
    }

    /** Solo il tipo: il messaggio dell'errore può contenere il testo di una notifica. */
    private fun rotto(e: Throwable) {
        Log.w("Filo", "Filtro: ${e.javaClass.simpleName} in ${e.stackTrace.firstOrNull { it.className.startsWith("red.filo.") }?.let { "${it.fileName}:${it.lineNumber}" }}")
        guasto = NON_VA
    }

    // --- Quando arriva ---

    override fun riguarda(pacchetto: String) = acceso

    override fun subito(arrivo: Arrivo): Boolean = try {
        trattieni(arrivo)
    } catch (e: Exception) {
        rotto(e)
        false
    }

    private fun trattieni(arrivo: Arrivo): Boolean {
        val sbn = arrivo.sbn
        if (!acceso || guasto != null || !arrivo.disturba) return false
        if (sbn.notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return riepilogo(arrivo)
        val riga = arrivo.righe.lastOrNull() ?: return false
        if (regole.value?.stato(riga, System.currentTimeMillis())?.trattiene != true || passaSempre(sbn) || !copie.possono()) return false
        val impronta = improntaDellaChiave(sbn.key)
        val t = Trattenuto(impronta, ora())
        synchronized(ferme) {
            val copia = ferme[impronta]
            if (copia == null && ferme.size >= POSTI) { pieno = true; return false }
            val messaggi = copie.metti(arrivo, impronta, riga.app, copia?.messaggi.orEmpty())
            ferme.getOrPut(impronta) { Copia(messaggi) }.also { it.messaggi = messaggi; it.aspettano++ }
            tolte[impronta] = true
            gruppi[sbn.groupKey] = t.da
            trattenuti[arrivo] = t
        }
        arrivo.tendina.togli(sbn.key)
        servizi.ambito.launch {
            delay(tempi.attesa)
            // Non è arrivata nemmeno in archivio, o il giudizio è lento: suona, e finché non torna veloce suona tutto.
            if (decidi(t, Esito.SUONA)) guasto = LENTO
        }
        togliIlRiepilogoVuoto(arrivo)
        return true
    }

    /** Toglierlo porterebbe via anche le altre del gruppo: si toglie solo se è rimasto senza. */
    private fun riepilogo(arrivo: Arrivo): Boolean {
        val gruppo = arrivo.sbn.groupKey
        val fermata = synchronized(ferme) { gruppi[gruppo] } ?: return false
        if (ora() - fermata > tempi.attesa || arrivo.tendina.adesso().any { it.groupKey == gruppo && it.key != arrivo.sbn.key }) return false
        synchronized(ferme) { tolte[improntaDellaChiave(arrivo.sbn.key)] = true }
        arrivo.tendina.togli(arrivo.sbn.key)
        return true
    }

    private fun togliIlRiepilogoVuoto(arrivo: Arrivo) {
        val sue = arrivo.tendina.adesso().filter { it.groupKey == arrivo.sbn.groupKey && it.key != arrivo.sbn.key }
        val solo = sue.singleOrNull()?.takeIf { it.notification.flags and Notification.FLAG_GROUP_SUMMARY != 0 && it.isClearable } ?: return
        synchronized(ferme) { tolte[improntaDellaChiave(solo.key)] = true }
        arrivo.tendina.togli(solo.key)
    }

    override fun registrata(arrivo: Arrivo, nuove: List<RigaNotifica>?, tolta: Boolean) {
        val t = synchronized(ferme) { trattenuti.remove(arrivo) }
        if (nuove.isNullOrEmpty()) {
            if (t != null) servizi.ambito.launch {
                // Se non è rimasta scritta da nessuna parte suona. Un aggiornamento di ciò che è già deciso resta com'era, e non suona due volte.
                decidi(t, if (nuove == null) Esito.SUONA else if (altriDaLeggere(arrivo, emptyList())) Esito.SENZA_SUONO else Esito.DA_PARTE)
            }
            return
        }
        val passa = passaSempre(arrivo.sbn)
        val regole = regole.value ?: return
        // Ognuna ha chi l'ha scritta: ciò che è deciso per l'ultima di una chat non vale per quelle arrivate con lei.
        val stati = nuove.map { it to if (passa) Stato.Passa(null) else regole.stato(it, System.currentTimeMillis()) }
        val suona = stati.any { (_, stato) -> !stato.trattiene }
        val daGiudicare = stati.filter { (_, stato) -> stato.siChiede }.map { it.first }
        val urgente = t != null && !suona
        servizi.ambito.launch {
            val muta = t != null && (if (suona) decidi(t, Esito.SUONA) else daGiudicare.isNotEmpty() || decidi(t, Esito.SENZA_SUONO)) || !arrivo.disturba
            for ((riga, stato) in stati) when (stato) {
                is Stato.Muta -> scrivi(riga, Decisione(if (muta) Esito.SENZA_SUONO else Esito.SUONA, stato.perche))
                is Stato.Passa -> if (arrivo.disturba) scrivi(riga, Decisione(Esito.SUONA, stato.perche))
                is Stato.Giudica -> Unit
            }
            // Dopo aver scritto che suona: il giudizio, che arriva più tardi, ci aggiunge chi aspetta.
            if (!urgente && daGiudicare.isNotEmpty()) lente.trySend(InCoda(arrivo, daGiudicare, null, insieme = suona))
        }
        if (urgente && daGiudicare.isNotEmpty()) urgenti.trySend(InCoda(arrivo, daGiudicare, t, insieme = false))
    }

    /** Se quella notifica porta con sé altri messaggi, oltre ai [giudicati], che l'utente non ha ancora letto e che non sono da parte: toglierla porterebbe via anche loro. */
    private suspend fun altriDaLeggere(arrivo: Arrivo, giudicati: List<RigaNotifica>): Boolean {
        val impronta = improntaDellaChiave(arrivo.sbn.key)
        if (synchronized(ferme) { ferme[impronta]?.resta == true }) return true
        val ore = arrivo.righe.map { it.quando }
        return try {
            servizi.archivio.notifiche().dellaChiave(impronta, ore.min()).any { r ->
                giudicati.none { it.id == r.id } && r.esito != Esito.DA_PARTE && r.fine != Fine.APERTA && r.fine != Fine.TOLTA && (r.quando in ore || giudicati.isEmpty() && r.fine == null)
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            rotto(e)
            true
        }
    }

    // --- Il giudizio ---

    private suspend fun giudica(gruppo: List<InCoda>, urgente: Boolean) {
        var pronte = DaChiedere(emptyList(), emptyMap())
        var verdetti = emptyMap<Long, Verdetto>()
        try {
            val adesso = giudice.prepara(gruppo.flatMap { it.righe })
            if (servizi.impostazioni.leggi(Filtro.ACCESO)) pronte = adesso
            if (pronte.voci.isNotEmpty()) verdetti = chiedi(pronte.voci, if (urgente) tempi.attesa - (ora() - gruppo.minOf { it.trattenuto!!.da }) else tempi.limite, urgente)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            rotto(e)
        }
        for (g in gruppo) g.righe.map { Giudicata(it, pronte.stati[it.id], verdetti[it.id]) }.let { if (g.trattenuto != null) chiudi(g, it) else dopo(g, it) }
    }

    private suspend fun chiedi(voci: List<DaGiudicare>, limite: Long, urgente: Boolean): Map<Long, Verdetto> {
        val da = ora()
        val risposta = withTimeoutOrNull(limite) { giudice.giudica(voci) }
        // Un gruppo grande ci mette di più anche quando va tutto bene.
        val adagio = ora() - da > tempi.attesa + PER_OGNUNA * voci.size
        if (risposta != null) guasto = risposta.errore?.frase ?: guasto.takeIf { adagio }
        else if (!urgente) guasto = LENTO
        return risposta?.verdetti.orEmpty().mapKeys { voci[it.key].riga.id }
    }

    /** Il giudizio di una che si è fermata: se una sola delle sue conta, suona. */
    private suspend fun chiudi(g: InCoda, verdetti: List<Giudicata>) {
        val esito = verdetti.map { it.verdetto?.esito?.takeIf { _ -> it.stato !is Stato.Passa } ?: if (it.stato is Stato.Muta) Esito.SENZA_SUONO else Esito.SUONA }.minBy { it.ordinal }
        val messo = if (esito == Esito.DA_PARTE && altriDaLeggere(g.arrivo, verdetti.map { it.riga })) Esito.SENZA_SUONO else esito
        val inTempo = decidi(g.trattenuto!!, messo)
        val fatto = if (inTempo) messo else Esito.SUONA
        for (d in verdetti) scrivi(d.riga, when (d.stato) {
            is Stato.Giudica -> d.verdetto.let { v -> if (inTempo && v != null) Decisione(fatto, v.perche, v.aspetta, v.frase) else Decisione(Esito.SUONA, NON_IN_TEMPO, v?.aspetta, v?.frase) }
            is Stato.Muta -> Decisione(fatto, d.stato.perche)
            is Stato.Passa -> Decisione(fatto, d.stato.perche, d.verdetto?.aspetta, d.verdetto?.frase)
            null -> Decisione(fatto)
        })
    }

    /** Il giudizio di una che il telefono ha trattato da sé: serve alla prossima. Tolta dalla tendina solo se non aveva suonato e la fonte è già zittita. */
    private suspend fun dopo(g: InCoda, verdetti: List<Giudicata>) {
        val zitta = !g.arrivo.disturba && verdetti.all { it.trattiene }
        val tutte = verdetti.all { it.verdetto?.esito == Esito.DA_PARTE } && verdetti.size == g.arrivo.righe.size
        val sbn = g.arrivo.sbn
        val via = zitta && tutte && sbn.isClearable && acceso && g.arrivo.tendina.adesso().any { it.key == sbn.key && it.postTime == sbn.postTime }
        if (via) {
            synchronized(ferme) { tolte[improntaDellaChiave(sbn.key)] = true }
            g.arrivo.tendina.togli(sbn.key)
        }
        for (d in verdetti) {
            val v = d.verdetto ?: continue
            val esito = if (via) Esito.DA_PARTE else if (!g.arrivo.disturba) Esito.SENZA_SUONO else Esito.SUONA
            val perche = when {
                esito == Esito.SUONA && d.stato is Stato.Passa -> d.stato.perche
                via || v.esito == esito -> v.perche
                esito == Esito.SENZA_SUONO -> "la sua app non la fa suonare"
                g.insieme && d.trattiene -> "è arrivata insieme a un messaggio che suona"
                else -> "a questa fonte non avevo ancora tolto il suono"
            }
            scrivi(d.riga, Decisione(esito, perche, v.aspetta, v.frase))
            if (acceso && v.rumore && v.esito != Esito.SUONA && !v.aspetta && (d.stato as? Stato.Giudica)?.siZittisce == true) fonti.zittisci(d.riga, v.perche)
        }
    }

    /** Un esito che non si riesce a scrivere, a telefono pieno, non ferma l'app: il suono è già deciso. */
    private suspend fun scrivi(riga: RigaNotifica, decisione: Decisione) = try {
        registro?.decisa(riga.id, decisione) ?: Unit
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        rotto(e)
    }

    /** → se l'esito l'ha deciso questa chiamata. */
    private suspend fun decidi(t: Trattenuto, esito: Esito): Boolean {
        val copia = synchronized(ferme) {
            if (t.deciso) return false
            t.deciso = true
            val copia = ferme[t.impronta] ?: return true // L'utente l'ha già aperta o tolta.
            copia.aspettano--
            copia.resta = copia.resta || esito != Esito.DA_PARTE
            when {
                esito == Esito.SUONA -> Unit
                copia.aspettano > 0 -> return true
                copia.resta -> copie.lasciaMuta(t.impronta)
                else -> { ferme -= t.impronta; pieno = false; copie.togli(t.impronta) }
            }
            copia
        }
        if (esito == Esito.SUONA) copie.suona(t.impronta) { synchronized(ferme) { ferme[t.impronta] === copia } }
        return true
    }

    // --- La tendina ---

    override fun haTolto(impronta: String) = synchronized(ferme) { tolte.containsKey(impronta) }

    override fun sparita(sbn: StatusBarNotification, motivo: Int): String? {
        val impronta = Copie.improntaDi(sbn) ?: return null
        if (motivo != REASON_CLICK && motivo != REASON_CANCEL && motivo != REASON_CANCEL_ALL) return null
        synchronized(ferme) { ferme -= impronta; pieno = false }
        return impronta
    }

    override fun nellaTendina(): Set<String> = copie.nellaTendina().keys

    // --- Le correzioni ---

    override suspend fun giudicata(riga: RigaNotifica): Evento? = if (acceso) fonti.corretta(riga) else null

    override fun voci(riga: RigaNotifica, detto: (Evento) -> Unit): List<VoceDiMenu> = if (acceso) correzioni(riga, detto) else emptyList()

    /** Le stesse voci anche a filtro spento, dove si guarda cosa farebbe: valgono quando si accende. */
    fun correzioni(riga: RigaNotifica, detto: (Evento) -> Unit): List<VoceDiMenu> {
        if (riga.riservata != null || riga.coperta) return emptyList()
        val chi = fontiDi(riga).first()
        fun voce(testo: String, regola: Regola) = VoceDiMenu(testo) { servizi.ambito.launch { detto(fonti.correggi(chi, regola)) } }
        return listOf(voce("${chi.nome} suona sempre", Regola.SEMPRE), voce("Non mandarla fuori: ${chi.nome} suonerà sempre", Regola.FUORI))
    }

    override fun siPuoChiedere(riga: RigaNotifica) = regole.value?.restaQui(riga, System.currentTimeMillis()) == false

    override val lavora: Flow<Boolean> = servizi.impostazioni.flusso(Filtro.ACCESO)
    override fun giaNota(riga: RigaNotifica, prima: Long) = regole.value?.giaNota(riga, prima, System.currentTimeMillis()) == true

    companion object {
        /** Android ne tiene cinquanta per app, e quelle in più le scarta in silenzio. */
        private const val POSTI = 40
        const val PIENO = "Nella tendina ci sono già $POSTI notifiche senza suono: le altre suonano finché non ne apri qualcuna"
        private const val LENTO = "Le risposte arrivano tardi"
        private const val NON_VA = "Qualcosa non ha funzionato"
        private const val NON_IN_TEMPO = "non sono riuscito a giudicarla in tempo"
        private const val PER_OGNUNA = 400L
    }
}
