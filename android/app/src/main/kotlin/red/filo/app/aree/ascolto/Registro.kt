package red.filo.app.aree.ascolto

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.util.Log
import androidx.core.content.edit
import java.time.LocalDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.completeWith
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import red.filo.app.comune.Coperto
import red.filo.app.comune.Copertura
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaBuco
import red.filo.app.comune.archivio.RigaBuco.Causa
import red.filo.app.comune.archivio.RigaGiorno
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.archivio.RigaNotifica.Fine
import red.filo.app.comune.archivio.RigaNotifica.Giudizio
import red.filo.app.comune.archivio.RigaTempo
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Arrivo
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Decisione
import red.filo.app.comune.componenti.TestoToccato
import red.filo.app.comune.contratti.EsitoRisposta
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Porta
import red.filo.app.comune.contratti.RegistroDelleNotifiche
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.Strada
import red.filo.app.comune.inTesta

internal class Ultime<V> : LinkedHashMap<String, V>() {
    override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, V>?) = size > 1000
}

/**
 * Ciò che resta scritto delle notifiche. Tutto passa da una fila sola, nell'ordine in cui è successo. Non tocca mai una
 * notifica: la legge, e la passa a chi filtra. Le regole su cosa si copre stanno in [Copertura].
 */
class Registro(
    private val servizi: Servizi,
    private val adesso: () -> Long = System::currentTimeMillis,
    /** Quando e perché l'app si è fermata l'ultima volta, se Android lo ricorda. */
    private val ultimaFermata: (Context) -> Fermata? = ::fermataDiAndroid,
    /** Da quando il telefono è acceso. */
    private val acceso: () -> Long = { System.currentTimeMillis() - SystemClock.elapsedRealtime() },
) : RegistroDelleNotifiche {
    private val contesto = servizi.contesto
    private val notifiche by lazy { servizi.archivio.notifiche() }
    private val ascolto by lazy { servizi.archivio.ascolto() }
    private val copertura by lazy { Copertura.da(contesto) }
    private val memoria by lazy { contesto.getSharedPreferences("ascolto", Context.MODE_PRIVATE) }

    private val fila = Channel<suspend () -> Unit>(Channel.UNLIMITED)

    /** Vero mentre Android manda le notifiche a Filo. */
    @Volatile var agganciato = false
        private set

    /** Lo dà il servizio: una prova di quanto ci vuole a togliere una notifica, in coda a una vera. */
    @Volatile var dopoUnArrivo: ((schermoAcceso: Boolean) -> Unit)? = null

    private val aperture = Ultime<PendingIntent>()
    private val risposte = Risposte(contesto, adesso)

    /** Com'era ogni notifica l'ultima volta, senza i numeri: solo impronte, e solo in memoria. */
    private class Vista(val quando: Long, val siAggiorna: Boolean, titolo: String?, testo: String?) {
        private val titolo = senzaNumeri(titolo.orEmpty())
        private val righe = testo.orEmpty().lines().map(::senzaNumeri).filterTo(mutableSetOf()) { it != 0 }

        /** Cambiano i numeri, o si aggiungono righe a quelle di prima: è lo stesso discorso. */
        fun stessaCosa(altra: Vista) = titolo == altra.titolo && (righe.isEmpty() || altra.righe.isEmpty() || righe.any { it in altra.righe })
        private fun senzaNumeri(testo: String) = testo.filter(Char::isLetter).lowercase().hashCode()
    }
    private val viste = Ultime<Vista>()
    private val figli = mutableMapOf<String, MutableSet<String>>()
    private val riepiloghi = mutableMapOf<String, String>()
    private val motiviDeiGruppi = mutableMapOf<String, Int>()

    /** Ciò che si può ancora rimettere: le righe tolte dall'elenco aperto, e i giorni tolti dal filo, per evento. */
    private val rimettibili = mutableSetOf<Long>()
    private val giorniTolti = mutableMapOf<Long, Pair<RigaGiorno, List<Long>>>()
    private var guardaIlFilo = false

    init {
        servizi.ambito.launch {
            for (lavoro in fila) senzaFermare(lavoro)
        }
    }

    /** Una notifica storta non ferma le altre, nemmeno se è così grande da esaurire la memoria del filo. */
    private suspend fun senzaFermare(lavoro: suspend () -> Unit) = try {
        lavoro()
    } catch (e: CancellationException) {
        throw e
    } catch (e: Throwable) {
        annota(e)
    }

    /** Solo il tipo e il punto: il messaggio dell'errore può contenere il testo di una notifica. */
    private fun annota(e: Throwable) {
        val dove = e.stackTrace.firstOrNull { it.className.startsWith("red.filo.") }
        Log.w("Filo", "Ascolto: ${e.javaClass.simpleName} in ${dove?.fileName}:${dove?.lineNumber}")
    }

    private fun metti(lavoro: suspend () -> Unit) {
        fila.trySend(lavoro)
    }

    private suspend fun <T> inFila(lavoro: suspend () -> T): T {
        val esito = CompletableDeferred<T>()
        metti { esito.completeWith(runCatching { lavoro() }) }
        return esito.await()
    }

    /** Aspetta che sia finito tutto ciò che è già in fila. */
    suspend fun finito() = inFila {}

    // --- Acceso e fermo ---

    /** Agganciato vale quanto il permesso: Android lo scrive un attimo dopo aver cominciato a mandare. */
    fun attivo() = agganciato || servizi.permessi.stato(Permesso.NOTIFICHE) == StatoPermesso.DATO

    val primo: Long get() = memoria.getLong(PRIMO, 0)
    private var vivo: Long
        get() = memoria.getLong(VIVO, 0)
        set(quando) = memoria.edit { putLong(VIVO, quando) }

    /** Filo è appena partito. Ciò che si è perso fra l'ultimo segno di vita e adesso diventa un buco, che si chiude all'aggancio. */
    fun avvio() = metti {
        if (primo == 0L) return@metti
        seguiIlFilo()
        notifiche.svuotaNascoste(emptyList())
        ricontrolla()
        for (g in ascolto.giorni()) vediSeTolto(g.giorno)
        controlla()
    }

    /** Il segno di vita, ogni tanto: rimette a posto ciò che si è staccato. → se va chiesto ad Android di riagganciarsi. */
    suspend fun segno(): Boolean = inFila {
        controlla()
        attivo() && !agganciato
    }

    private suspend fun controlla() {
        if (primo == 0L) return
        val senza = servizi.permessi.stato(Permesso.NOTIFICHE) != StatoPermesso.DATO
        if (agganciato && !senza) { vivo = adesso(); return }
        val aperto = ascolto.aperto()
        when {
            aperto == null -> if (senza) apriBuco(Causa.PERMESSO, vivo) else fermata().let { apriBuco(it.causa, it.quando) }
            senza && aperto.causa != Causa.PERMESSO -> { ascolto.togliBuco(aperto.id); apriBuco(Causa.PERMESSO, aperto.da) }
        }
    }

    private fun fermata(): Fermata {
        val vista = ultimaFermata(contesto)?.takeIf { it.quando in vivo..adesso() }
        val riacceso = acceso()
        // Chiuso molto prima che il telefono si spegnesse: la causa è quella.
        if (riacceso > vivo && (vista == null || riacceso - vista.quando < RIAVVIO)) return Fermata(maxOf(vivo, vista?.quando ?: 0), Causa.TELEFONO_SPENTO)
        return vista ?: Fermata(vivo, Causa.CHIUSO)
    }

    private suspend fun apriBuco(causa: Causa, da: Long) {
        ascolto.aggiungi(RigaBuco(da = da, causa = causa))
        aggiornaGiorno(da.giorno().toString())
    }

    private suspend fun chiudiBuco() {
        val buco = ascolto.aperto() ?: return
        val ora = adesso()
        // Il tempo di riagganciarsi non è un buco: ciò che è arrivato è ancora nella tendina.
        if (ora - buco.da < UN_ATTIMO) ascolto.togliBuco(buco.id) else ascolto.chiudi(buco.id, ora)
        for (g in setOf(buco.da.giorno(), ora.giorno())) aggiornaGiorno(g.toString())
    }

    fun staccato() = metti {
        if (!agganciato) return@metti
        agganciato = false
        vivo = adesso()
        val senza = servizi.permessi.stato(Permesso.NOTIFICHE) != StatoPermesso.DATO
        if (ascolto.aperto() == null) apriBuco(if (senza) Causa.PERMESSO else Causa.NON_SI_SA, adesso())
    }

    /** [tendina]: ciò che c'è adesso, o nullo se Android non l'ha saputo dire. */
    fun aggancia(tendina: List<() -> Pair<Arrivata, PendingIntent?>>?) = metti {
        agganciato = true
        // Prima di adesso non c'è scritto niente: le regole di oggi valgono già per tutto.
        if (primo == 0L) memoria.edit { putLong(PRIMO, adesso()).putInt(REGOLE, copertura.versione) }
        seguiIlFilo()
        chiudiBuco()
        vivo = adesso()
        val lette = tendina.orEmpty().mapNotNull { runCatching(it).onFailure(::annota).getOrNull() }
        for ((a, apri) in lette.sortedBy { it.first.riepilogo }) senzaFermare { scrivi(a, apri) }
        if (tendina != null && lette.size == tendina.size) {
            val ciSono = lette.mapTo(mutableSetOf()) { it.first.chiave } + servizi.aree.filtro?.nellaTendina().orEmpty()
            notifiche.nellaTendina().filter { it.chiave !in ciSono }.forEach { risposte.sparita(it.chiave); notifiche.aggiorna(it.copy(fine = if (it.apertaIl != null) Fine.APERTA else Fine.NON_SI_SA)) }
        }
        notifiche.scioglieNascoste(adesso() - SETTE_GIORNI, inSospeso())
    }

    // --- Le notifiche ---

    /**
     * [ritardo]: quanto è passato da quando Android l'ha avuta. [arrivo]: c'è se qualcuno filtra, e allora sa sempre com'è
     * finita, anche se niente è nato; [tolta] se l'ha già tolta dalla tendina.
     */
    fun arriva(apri: PendingIntent?, ritardo: Long, schermoAcceso: Boolean, arrivo: Arrivo? = null, tolta: Boolean = false, leggi: () -> Arrivata) = metti {
        var nuove: List<RigaNotifica>? = null
        try {
            if (!agganciato) return@metti
            vivo = adesso()
            nuove = scrivi(leggi(), apri)
        } finally {
            if (arrivo != null) servizi.aree.filtro?.registrata(arrivo, nuove, tolta)
        }
        if (nuove.isNullOrEmpty()) return@metti
        ascolto.misura(RigaTempo.Cosa.ARRIVO, schermoAcceso, ritardo.coerceAtLeast(0))
        dopoUnArrivo?.invoke(schermoAcceso)
    }

    fun misuraTolta(schermoAcceso: Boolean, millis: Long) = metti { ascolto.misura(RigaTempo.Cosa.TOLTA, schermoAcceso, millis) }

    fun sparisce(chiave: String, motivo: Int, gruppo: String?, riepilogo: Boolean) = metti {
        if (riepilogo && gruppo != null) motiviDeiGruppi[gruppo] = motivo
        figli[gruppo]?.remove(chiave)
        risposte.sparita(chiave)
        val fine = fine(motivo, motiviDeiGruppi[gruppo])
        val ora = adesso()
        for (r in notifiche.dellaChiave(chiave, Long.MAX_VALUE)) {
            val come = if (r.apertaIl != null) Fine.APERTA else fine
            notifiche.aggiorna(r.copy(
                fine = come,
                apertaIl = r.apertaIl ?: ora.takeIf { come == Fine.APERTA },
                toltaIl = ora.takeIf { come == Fine.TOLTA || come == Fine.TOLTA_DALL_APP },
            ))
        }
    }

    /** → gli arrivi nuovi che c'erano dentro. Un aggiornamento della stessa notifica non lo è. */
    private suspend fun scrivi(a: Arrivata, apri: PendingIntent?): List<RigaNotifica> {
        if (a.pacchetto == contesto.packageName || a.diAndroid || a.pacchetto in escluse()) return emptyList()
        if (a.gruppo != null) {
            if (a.riepilogo) {
                if (!figli[a.gruppo].isNullOrEmpty()) return emptyList()
                riepiloghi[a.gruppo] = a.chiave
            } else {
                figli.getOrPut(a.gruppo) { mutableSetOf() } += a.chiave
                // Il riepilogo era arrivato da solo, prima della prima delle sue: non era un arrivo.
                riepiloghi.remove(a.gruppo)?.let { notifiche.ultima(it) }?.takeIf { it.fine == null }?.let { notifiche.togli(it.id); aggiornaGiorno(it.giorno) }
            }
        }
        if (apri != null) aperture[a.chiave] = apri
        risposte.arrivata(a)
        if (a.sms && a.pacchetto !in conSms()) memoria.edit { putStringSet(SMS, conSms() + a.pacchetto) }
        vediSeTolto(a.quando.giorno().toString())
        val nuove = if (a.chat) scriviChat(a) else listOfNotNull(scriviUna(a))
        for (g in nuove.map { it.giorno }.toSet()) aggiornaGiorno(g)
        return nuove
    }

    private val Arrivata.chat get() = messaggi.any { it.quando > 0 }

    /** Ciò che si può leggere di una notifica, coperto come lo sarà in archivio: vedi [Arrivo.righe]. */
    fun righe(a: Arrivata): List<RigaNotifica> {
        val ricevuti = a.messaggi.filter { it.da != null && !copertura.cancellato(it.testo) }.sortedBy { it.quando }
        return if (a.chat && ricevuti.isEmpty()) emptyList() else pronte(a, if (a.chat) ricevuti else emptyList()).map { it.riga }
    }

    private class Pronta(val messaggio: Arrivata.Messaggio?, val riga: RigaNotifica)

    /** Le righe come si possono scrivere. I messaggi si guardano insieme: chi annuncia il codice spesso lo manda in quello dopo. */
    private fun pronte(a: Arrivata, messaggi: List<Arrivata.Messaggio>): List<Pronta> {
        val riservata = copertura.riservata(
            a.pacchetto, a.app, listOf(a.mittente, a.titolo, a.conversazione) + a.messaggi.map { it.da },
            listOf(a.titolo, a.testo) + a.messaggi.map { it.testo }, a.sms,
        )
        fun riga(quando: Long) = RigaNotifica(
            chiave = a.chiave, pacchetto = a.pacchetto, app = a.app, canale = null, conversazione = null, mittente = null, titolo = null, testo = null,
            coperta = riservata != null, riservata = riservata, quando = quando, giorno = quando.giorno().toString(), suonata = a.suonata,
        )
        if (riservata != null) return if (messaggi.isEmpty()) listOf(Pronta(null, riga(a.quando))) else messaggi.map { Pronta(it, riga(it.quando)) }
        val (testi, nomi) = copertura.copri(listOf(a.titolo, a.testo) + messaggi.map { it.testo }, listOf(a.canale, a.conversazione, a.mittente) + messaggi.map { it.da })
        val (canale, conversazione, mittente) = nomi
        fun riga(quando: Long, chi: Coperto, titolo: Coperto?, testo: Coperto) = riga(quando).copy(
            canale = canale.testo, conversazione = conversazione.testo, mittente = chi.testo?.ifBlank { null }, titolo = titolo?.testo, testo = testo.testo,
            coperta = listOfNotNull(canale, conversazione, chi, titolo, testo).any { it.coperto },
        )
        if (messaggi.isEmpty()) return listOf(Pronta(null, riga(a.quando, mittente, testi[0], testi[1])))
        return messaggi.mapIndexed { i, m -> Pronta(m, riga(m.quando, nomi[3 + i], null, testi[2 + i])) }
    }

    private suspend fun scriviUna(a: Arrivata): RigaNotifica? {
        val prima = notifiche.ultima(a.chiave)?.takeIf { it.fine == null || it.quando == a.quando }
        if (copertura.cancellato(a.testo)) {
            if (prima == null) return null
            notifiche.togli(prima.id)
            aggiornaGiorno(prima.giorno)
            return null
        }
        val nuova = pronte(a, emptyList()).single().riga
        val altra = prima != null && altraCosa(prima, a, nuova)
        viste[a.chiave] = vista(a)
        if (prima != null && !altra) {
            riscrivi(prima, nuova)
            return null
        }
        // Quella di prima non c'è più, e nessuno l'ha aperta o tolta: ne ha preso il posto questa.
        if (prima != null && prima.fine == null) notifiche.aggiorna(prima.copy(fine = if (prima.apertaIl != null) Fine.APERTA else Fine.NON_SI_SA))
        return nuova.copy(id = notifiche.aggiungi(nuova))
    }

    private fun vista(a: Arrivata) = Vista(a.quando, a.siAggiorna, a.titolo, a.testo)

    /** Un'app riusa la stessa notifica per la notizia dopo: è un arrivo nuovo, con la sua ora e il suo giudizio. */
    private fun altraCosa(prima: RigaNotifica, a: Arrivata, nuova: RigaNotifica): Boolean {
        if (a.quando == prima.quando || a.siAggiorna) return false
        val vista = viste[a.chiave]
        return when {
            // Un download finito è ancora quel download; e chi riscrive dopo un attimo si sta correggendo.
            vista != null -> !vista.siAggiorna && a.quando - vista.quando >= UN_MOMENTO && !vista.stessaCosa(vista(a))
            // Dopo un riavvio resta solo ciò che è scritto, già coperto.
            prima.titolo == null && prima.testo == null -> true
            else -> !Vista(0, false, prima.titolo, prima.testo).stessaCosa(Vista(0, false, nuova.titolo, nuova.testo))
        }
    }

    private suspend fun riscrivi(prima: RigaNotifica, nuova: RigaNotifica) {
        if (prima.nascosta) return
        val dopo = prima.copy(
            app = nuova.app, canale = nuova.canale, conversazione = nuova.conversazione, mittente = nuova.mittente, titolo = nuova.titolo, testo = nuova.testo,
            coperta = nuova.coperta, riservata = nuova.riservata, frase = prima.frase.takeIf { nuova.testo == prima.testo },
        )
        if (dopo != prima) notifiche.aggiorna(dopo)
    }

    /**
     * Una chat riporta ogni volta anche i messaggi di prima: si riconoscono dall'ora. Uno che il mittente ha tolto si vede in
     * due modi: al suo posto c'è la frase dell'app, o manca. Il più vecchio può mancare anche perché ha fatto posto a uno nuovo;
     * se ne mancano tanti insieme sono stati letti altrove.
     */
    private suspend fun scriviChat(a: Arrivata): List<RigaNotifica> {
        val (tolti, vivi) = a.messaggi.partition { copertura.cancellato(it.testo) }
        val libere = notifiche.dellaChiave(a.chiave, a.messaggi.minOf { it.quando }).toMutableList()
        val ultimo = libere.maxOfOrNull { it.quando } ?: Long.MAX_VALUE
        val ricevuti = vivi.filter { it.da != null }
        val righe = if (ricevuti.isEmpty()) emptyList() else pronte(a, ricevuti).map { it.riga }
        val nuove = mutableListOf<RigaNotifica>()
        // Prima le uguali: due messaggi nello stesso secondo non si devono scambiare.
        val cambiate = righe.filterNot { r -> libere.find { it.quando == r.quando && it.testo == r.testo && it.mittente == r.mittente }?.also(libere::remove) != null }
        for (r in cambiate) {
            val prima = libere.find { it.quando == r.quando }
            if (prima == null) { nuove += r; continue }
            libere -= prima
            // Ciò che si è coperto una volta resta coperto, anche se le parole che lo annunciavano sono uscite dalla notifica.
            if (!prima.coperta || r.coperta) riscrivi(prima, r)
        }
        val conFrase = tolti.mapNotNull { t -> libere.find { it.quando == t.quando }?.also(libere::remove) }
        val (inMezzo, inTesta) = libere.filter { it.fine == null }.partition { r -> vivi.any { it.quando <= r.quando } }
        val haFattoPosto = a.messaggi.any { it.quando > ultimo }
        val via = conFrase + inMezzo + if (inTesta.size == 1 && vivi.isNotEmpty() && nuove.isEmpty() && !haFattoPosto) inTesta else emptyList()
        via.forEach { notifiche.togli(it.id) }
        for (g in via.map { it.giorno }.toSet()) aggiornaGiorno(g)
        val scritte = nuove.map { it.copy(id = notifiche.aggiungi(it)) }
        vivi.filter { it.da == null }.maxOfOrNull { it.quando }?.let { notifiche.risposto(a.chiave, pronte(a, emptyList()).single().riga.conversazione, it) }
        return scritte
    }

    /** Le app da cui sono arrivati SMS: quella scelta adesso, e quelle di prima. */
    private fun conSms(): Set<String> = memoria.getStringSet(SMS, null).orEmpty()

    /** Cambiate le regole, ciò che era già scritto si copre anche lui, con le stesse che valgono all'arrivo. */
    private suspend fun ricontrolla() {
        if (memoria.getInt(REGOLE, 0) == copertura.versione) return
        val conSms = conSms() + setOfNotNull(appDegliSms(contesto))
        var dopo = 0L
        val giorni = mutableSetOf<String>()
        while (true) {
            val pagina = notifiche.pagina(dopo, 500)
            if (pagina.isEmpty()) break
            dopo = pagina.last().id
            for (r in pagina) {
                if (r.riservata != null || r.nascosta) continue
                val quale = copertura.riservata(r.pacchetto, r.app, listOf(r.mittente, r.titolo, r.conversazione), listOf(r.titolo, r.testo), r.pacchetto in conSms)
                val (testi, nomi) = copertura.copri(listOf(r.titolo, r.testo), listOf(r.canale, r.conversazione, r.mittente), ripasso = r.coperta)
                val nuova = when {
                    quale != null -> r.copy(canale = null, conversazione = null, mittente = null, titolo = null, testo = null, coperta = true, riservata = quale)
                    (testi + nomi).none { it.coperto } -> continue
                    else -> r.copy(titolo = testi[0].testo, testo = testi[1].testo, canale = nomi[0].testo, conversazione = nomi[1].testo, mittente = nomi[2].testo, coperta = true)
                }
                if (nuova != r) { notifiche.aggiorna(nuova); giorni += r.giorno }
            }
        }
        giorni.forEach { aggiornaGiorno(it) }
        memoria.edit { putInt(REGOLE, copertura.versione) }
    }

    // --- La riga del giorno nel filo ---

    private suspend fun aggiornaGiorno(giorno: String) {
        val data = LocalDate.parse(giorno)
        val righe = notifiche.delGiorno(giorno).first()
        val buchi = ascolto.buchiFra(data.inizio(), data.plusDays(1).inizio()).first().filter { it.causa != Causa.SPENTO }
        val prima = ascolto.giorno(giorno)
        if (righe.isEmpty() && buchi.isEmpty()) {
            if (prima != null) { ascolto.togliGiorno(giorno); servizi.filo.togli(prima.evento) }
            return
        }
        val titolo = titoloDelGiorno(righe, buchi)
        if (prima?.titolo == titolo) return
        val gruppo = CosaNelFilo.Gruppo(titolo, righe.size, emptyList(), riferimento = giorno, schermata = Ascolto.ELENCO, soloQui = true)
        if (prima != null) {
            if (servizi.filo.aggiorna(prima.evento, gruppo)) ascolto.scrivi(prima.copy(titolo = titolo))
        } else {
            val quando = maxOf(data.inizio(), minOf(righe.firstOrNull()?.quando ?: Long.MAX_VALUE, buchi.firstOrNull()?.da ?: Long.MAX_VALUE))
            val evento = servizi.filo.aggiungi(gruppo, quando)
            ascolto.scrivi(RigaGiorno(giorno, evento.id, evento.quando, titolo))
        }
    }

    /** «Togli dal filo» lo fa chi mostra il filo, che non sa delle notifiche: qui si guarda se la riga c'è ancora, e si toglie il resto. */
    private fun seguiIlFilo() {
        if (guardaIlFilo) return
        guardaIlFilo = true
        servizi.ambito.launch {
            servizi.filo.flusso(ULTIMI).conflate().collect { eventi ->
                metti {
                    val ci = eventi.mapTo(mutableSetOf()) { it.id }
                    val prima = if (eventi.size < ULTIMI) Long.MIN_VALUE else eventi.first().quando
                    for (g in ascolto.giorni()) if (g.evento !in ci && g.quando >= prima) vediSeTolto(g.giorno)
                    for (e in giorniTolti.keys.filter { it in ci }) rimettiGiorno(e)
                }
            }
        }
    }

    private suspend fun vediSeTolto(giorno: String) {
        val riga = ascolto.giorno(giorno) ?: return
        if (servizi.filo.leggi(riga.evento) != null) return
        val tolte = notifiche.delGiorno(giorno).first().map { it.id }
        nascondi(tolte, true)
        ascolto.togliGiorno(giorno)
        giorniTolti[riga.evento] = riga to tolte
        notifiche.svuotaNascoste(inSospeso())
    }

    private suspend fun rimettiGiorno(evento: Long) {
        if (servizi.filo.leggi(evento) == null) return
        val (riga, tolte) = giorniTolti.remove(evento) ?: return
        nascondi(tolte, false)
        // Intanto ne era nata un'altra per lo stesso giorno: ne resta una.
        ascolto.giorno(riga.giorno)?.let { servizi.filo.togli(it.evento) }
        ascolto.scrivi(riga)
        aggiornaGiorno(riga.giorno)
    }

    private suspend fun nascondi(id: List<Long>, nascosta: Boolean) = id.chunked(500).forEach { notifiche.nascondi(it, nascosta) }
    private fun inSospeso() = (rimettibili + giorniTolti.values.flatMap { it.second }).toList()

    // --- Ciò che fa l'utente ---

    override suspend fun giudica(id: Long, giudizio: Giudizio): Evento? = inFila {
        notifiche.leggi(id)?.let { r -> r.copy(giudizio = giudizio.takeIf { it != r.giudizio }).also { notifiche.aggiorna(it) } }
    }?.let { servizi.aree.filtro?.giudicata(it) }

    override suspend fun decisa(id: Long, decisione: Decisione) = inFila {
        val riga = notifiche.leggi(id)?.takeIf { !it.nascosta } ?: return@inFila
        // Da parte: nella tendina non c'è più, e nessuno l'ha aperta o tolta.
        val fine = riga.fine ?: Fine.NON_SI_SA.takeIf { decisione.esito == Esito.DA_PARTE }
        notifiche.aggiorna(riga.copy(esito = decisione.esito, perche = decisione.perche, aspetta = decisione.aspetta, frase = decisione.frase, fine = fine))
    }

    override suspend fun comeSono(id: List<Long>) = inFila { escluse().let { fuori -> id.mapNotNull { notifiche.leggi(it) }.filter { !it.nascosta && it.pacchetto !in fuori } } }

    /** → la media, e su quanti giorni. */
    val media: Flow<Pair<Int, Int>?> by lazy {
        combine(notifiche.perGiorno(), ascolto.buchiFra(0, Long.MAX_VALUE)) { conti, buchi -> mediaAlGiorno(conti.associate { it.giorno to it.quante }, buchi, primo, adesso()) }
    }
    override val alGiorno: Flow<Int?> by lazy { media.map { it?.first } }

    override fun inUnaRiga(riga: RigaNotifica) = riga.inUnaRiga(dentro = false)
    override fun perIntero(riga: RigaNotifica) = riga.perIntero()
    override fun daChiedere(riga: RigaNotifica) = if (riga.riservata != null || riga.coperta || servizi.aree.filtro?.siPuoChiedere(riga) == false) null
    else CosaTrascinabile(riga.chi, Allegato.Testo("${riga.inUnaRiga(dentro = false)} (notifica di ${riga.nomeDellApp}, ${riga.quando.giorno().inTesta().lowercase()} alle ${ora(riga.quando)})"))

    suspend fun togli(id: List<Long>) = cambia(id, true)
    suspend fun rimetti(id: List<Long>) = cambia(id, false)

    private suspend fun cambia(id: List<Long>, via: Boolean) = inFila {
        if (via) rimettibili += id else rimettibili -= id.toSet()
        nascondi(id, via)
        for (g in id.mapNotNull { notifiche.leggi(it)?.giorno }.toSet()) aggiornaGiorno(g)
    }

    /** L'elenco si è chiuso: ciò che è stato tolto non si può più rimettere, e se ne va anche il testo. */
    fun elencoChiuso() = metti {
        rimettibili.clear()
        notifiche.svuotaNascoste(inSospeso())
    }

    fun escluse(): Set<String> = servizi.impostazioni.leggi(Ascolto.ESCLUSE).lines().filterTo(linkedSetOf()) { it.isNotBlank() }

    suspend fun quanteDi(pacchetto: String): Int = notifiche.quanteDi(pacchetto)

    suspend fun escludi(pacchetto: String) = inFila {
        segnaEsclusa(pacchetto, true)
        val giorni = notifiche.giorniDi(pacchetto)
        notifiche.togliApp(pacchetto)
        giorni.forEach { aggiornaGiorno(it) }
    }

    /** Vale da adesso in poi: ciò che è già scritto non si tocca. */
    fun segnaEsclusa(pacchetto: String, esclusa: Boolean) {
        servizi.impostazioni.scrivi(Ascolto.ESCLUSE, (if (esclusa) escluse() + pacchetto else escluse() - pacchetto).joinToString("\n"))
    }

    override suspend fun apri(riga: RigaNotifica): Boolean {
        val fatto = inFila { aperture[riga.chiave]?.takeIf { stessaChat(riga) } }?.let(::manda) == true || contesto.packageManager.getLaunchIntentForPackage(riga.pacchetto)
            ?.let { runCatching { contesto.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess } == true
        // Una già tolta senza aprirla resta così: è un esempio per il filtro.
        if (fatto) inFila { notifiche.leggi(riga.id)?.takeIf { it.fine == null && it.apertaIl == null }?.let { notifiche.aggiorna(it.copy(apertaIl = adesso())) } }
        return fatto
    }

    private fun manda(apri: PendingIntent): Boolean = runCatching { apri.spedisci(contesto, null) }.isSuccess

    override suspend fun strade(righe: List<RigaNotifica>) = inFila {
        righe.map { r ->
            val gestore = contesto.packageManager
            if (runCatching { gestore.getApplicationInfo(r.pacchetto, 0) }.isFailure) return@map Strada(Porta.NIENTE, siRisponde = false)
            val porta = if (r.chiave in aperture && stessaChat(r)) Porta.CHAT else if (gestore.getLaunchIntentForPackage(r.pacchetto) != null) Porta.APP else Porta.NIENTE
            Strada(porta, siRisponde(r))
        }
    }

    /** Un'app può riusare la stessa notifica per un'altra chat: da lì in poi porta, e risponde, a qualcun altro. */
    private suspend fun stessaChat(riga: RigaNotifica, chat: (RigaNotifica) -> String? = { it.conversazione ?: it.mittente }) =
        notifiche.ultima(riga.chiave)?.let { chat(it) == chat(riga) } == true

    private suspend fun siRisponde(riga: RigaNotifica) = risposte.ceLHa(riga.chiave) && stessaChat(riga) { it.conversazione ?: it.mittente ?: it.titolo }

    override suspend fun rispondi(riga: RigaNotifica, tocco: TestoToccato): EsitoRisposta = inFila { if (siRisponde(riga)) risposte.manda(riga.chiave, tocco) else EsitoRisposta.Sparita }

    private companion object {
        const val PRIMO = "primo"
        const val VIVO = "vivo"
        const val REGOLE = "regole"
        const val SMS = "app_degli_sms"
        const val ULTIMI = 200
        const val UN_MOMENTO = 10_000L
        const val UN_ATTIMO = 60_000L
        const val RIAVVIO = 5 * 60_000L
        const val SETTE_GIORNI = 7 * 86_400_000L
    }
}
