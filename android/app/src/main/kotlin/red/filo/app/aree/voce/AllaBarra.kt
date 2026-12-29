package red.filo.app.aree.voce

import android.util.Log
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import red.filo.app.comune.Bozza
import red.filo.app.comune.FrasiAMeta
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Ascolto
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Microfono
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.attivo

/** Perché si è smesso di ascoltare. */
private enum class Fine {
    SILENZIO,
    TOCCO,

    /** «Indietro», o la croce: si tiene il detto, e non parte. */
    TRATTIENI,

    /** Un'altra app ha preso il microfono. */
    PRESO,

    /** Si è usciti da Filo. */
    USCITO,
    TROPPO,

    /** Nessuno ha parlato. */
    MUTO,
}

/** Ciò che succede mentre si parla, nell'ordine in cui succede: lo legge una coroutine sola. */
private sealed interface Passo {
    class Sentito(val campioni: ShortArray) : Passo
    class Ferma(val come: Fine) : Passo
    class Provvisorio(val esito: Trascritto) : Passo
    class Definitivo(val esito: Trascritto) : Passo
}

/** Il microfono della barra: ascolta, trascrive, aspetta che l'utente possa fermarla e manda la frase come se fosse scritta (6.15). */
@OptIn(ExperimentalCoroutinesApi::class)
internal class AllaBarra(val servizi: Servizi, val attrezzi: Attrezzi) : Microfono {
    val impostazioni = servizi.impostazioni
    val chiave = Chiave(impostazioni, attrezzi.cifra, attrezzi.router)
    val trascrittore = Trascrittore(attrezzi.router, impostazioni, chiave::leggi, servizi.ambito, attrezzi.adesso)
    val cassetto = Cassetto(servizi.contesto)
    val riga = Riga(attrezzi.adesso)
    val ritardi = Ritardi(this)
    val lettore = Lettore(servizi, attrezzi.parlante, cassetto)

    private val uno = Dispatchers.Default.limitedParallelism(1)
    private val giro = MutableStateFlow<Ascolto>(Ascolto.Riposo)
    private var corrente: Job? = null
    @Volatile private var passi = Channel<Passo>(Channel.UNLIMITED)

    override val stato: StateFlow<Ascolto> = combine(giro, chiave.cE) { g, cE -> if (g.attivo || cE) g else Ascolto.Assente }
        // Subito quello vero: un microfono che compare un attimo dopo la barra sposterebbe il tocco.
        .stateIn(servizi.ambito, SharingStarted.Eagerly, if (impostazioni.leggi(CHIAVE).isEmpty()) Ascolto.Assente else Ascolto.Riposo)
    override val livello = MutableStateFlow(0f)
    override val menu: Flow<Menu> = menuDelMicrofono()
    override val sotto: Flow<Map<Long, SottoIlMessaggio>> = combine(ritardi.sotto, lettore.sotto) { a, b -> a + b }

    override fun tocca() {
        when (giro.value) {
            is Ascolto.InAscolto -> passi.trySend(Passo.Ferma(Fine.TOCCO))
            is Ascolto.Trascrive, is Ascolto.InAttesa -> trattieni()
            else -> comincia("", "")
        }
    }

    override fun trattieni() { passi.trySend(Passo.Ferma(Fine.TRATTIENI)) }

    override fun continua(dove: Int) {
        val scritto = servizi.bozza.contenuto.value.testo
        val qui = dove.coerceIn(0, scritto.length)
        comincia(scritto.take(qui), scritto.drop(qui))
    }

    override fun nataAVoce(domanda: Long) = cassetto.dettaAVoce(domanda)

    @Synchronized
    private fun comincia(prima: String, dopo: String) {
        if (corrente?.isActive == true) return
        passi = Channel(Channel.UNLIMITED)
        riga.zitta()
        // Filo che legge ad alta voce trascriverebbe sé stesso.
        lettore.ferma()
        if (dato()) giro.value = Ascolto.InAscolto(false, componi(prima, "", dopo))
        corrente = servizi.ambito.launch(uno) {
            val questo = Giro(passi, prima, dopo)
            try {
                if (permesso()) questo.fai()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w("Filo", "L'ascolto si è rotto", e)
                questo.rotto()
            } finally {
                riposa()
            }
        }
    }

    private fun riposa() {
        livello.value = 0f
        giro.value = Ascolto.Riposo
    }

    // ---- Il permesso

    private fun dato() = servizi.permessi.stato(Permesso.MICROFONO) == StatoPermesso.DATO

    private suspend fun permesso(): Boolean {
        if (dato()) return true
        val giaNegato = servizi.permessi.stato(Permesso.MICROFONO) == StatoPermesso.NEGATO
        withTimeoutOrNull(1_500) { trascrittore.prepara() }
        riga.di("Ascolto solo quando tocchi. L'audio va a ${chiTrascrive()} e poi si cancella", COME_ASCOLTO, ferma = true)
        val stato = servizi.permessi.chiedi(Permesso.MICROFONO)
        riga.zitta()
        if (stato == StatoPermesso.DATO) {
            // Dalla pagina di Android si torna prima che Filo sia davvero davanti, e da dietro il microfono è muto.
            withTimeoutOrNull(3_000) { attrezzi.davanti.first { it } }
            return true
        }
        if (giaNegato) riga.di("Per parlarmi serve il microfono · Consenti", COME_ASCOLTO) { tocca() }
        return false
    }

    /** I nomi veri, o chi li sceglie se non si sono ancora potuti chiedere. */
    fun chiTrascrive(): String = trascrittore.nomi.let { nomi ->
        when (nomi.size) { 0 -> "un servizio scelto da OpenRouter"; 1 -> nomi.first(); else -> nomi.dropLast(1).joinToString(", ") + " o " + nomi.last() }
    }

    // ---- Trascrivere, e dire perché no

    suspend fun trascrivi(audio: ShortArray, fino: Int): Trascritto {
        val esito = trascrittore.trascrivi(wav(audio, fino))
        when (esito) {
            is Trascritto.Testo -> {
                if (impostazioni.leggi(RIFIUTATA)) impostazioni.scrivi(RIFIUTATA, false)
                servizi.ambito.launch { if (esito.diUnEscluso.await()) riga.di("Ha trascritto un servizio che Filo esclude", "Da adesso non lo uso più.") }
            }
            is Trascritto.No -> if (esito.causa == Causa.CHIAVE) impostazioni.scrivi(RIFIUTATA, true)
        }
        return esito
    }

    /** Ciò che si legge sopra la barra. Senza rete lo dice la riga nel filo, che si è appena aperto. */
    fun avvisa(causa: Causa, id: String) {
        val riprova: suspend () -> Unit = { ritardi.riprova(id, col = true) }
        when (causa) {
            Causa.RETE -> riga.di("Senza rete non posso trascrivere", TIENI)
            Causa.NON_RISPONDE -> riga.di("Non riesco a trascrivere · Riprova", TIENI, alTocco = riprova)
            Causa.CHIAVE -> riga.di("La chiave della voce non va · Cambia", TIENI) { servizi.navigazione.apri(Navigazione.PAGINA_DI_FILO) }
            Causa.CREDITI -> riga.di("Finiti i crediti della voce · Ricarica", "$TIENI Quando li hai ricaricati, tocca la frase nel filo.") { attrezzi.telefono.apriPagina(RICARICA) }
            Causa.ESCLUSO -> riga.di("Non ho mandato l'audio: lo avrebbe trascritto un servizio che Filo esclude", TIENI)
            Causa.NON_SO_CHI -> riga.di("Non ho mandato l'audio: non so chi lo trascriverebbe · Riprova", TIENI, alTocco = riprova)
        }
    }

    /** Una frase, dal tocco a quando parte o resta nella barra. */
    private inner class Giro(private val passi: Channel<Passo>, private val prima: String, private val dopo: String) {
        private val id = UUID.randomUUID().toString()
        private var quando = 0L
        private val silenzio = Silenzio()
        private var audio = ShortArray(AL_SECONDO * 10)
        private var provvisorio = ""

        /** La barra com'era l'ultima volta che si è vista: uscendo da Filo qualcun altro la svuota. */
        private var laBarra = servizi.bozza.contenuto.value

        private fun guardaLaBarra() {
            if (attrezzi.davanti.value) laBarra = servizi.bozza.contenuto.value
        }

        suspend fun fai() = coroutineScope {
            quando = attrezzi.adesso()
            guardaLaBarra()
            giro.value = Ascolto.InAscolto(false, componi(prima, "", dopo))
            launch { trascrittore.prepara() }
            launch { attrezzi.davanti.first { !it }; passi.send(Passo.Ferma(Fine.USCITO)) }
            fraseIntera(this)
            // L'ascolto e l'uscita da Filo non finiscono da sé.
            coroutineContext[Job]!!.children.forEach { it.cancel() }
        }

        /** Un guasto non previsto non deve costare la frase. */
        suspend fun rotto() {
            riga.di("Non riesco a trascrivere", TIENI)
            val detta = cassetto[id] ?: return cassetto.togli(id)
            if (detta.testo == null) ritardi.parcheggia(id, Causa.NON_RISPONDE, parte = false) else nellaBarra(detta.testo)
        }

        private suspend fun fraseIntera(qui: CoroutineScope) {
            val (fine, volo) = ascolta(qui)
            if (silenzio.ultimaVoce == 0) return senzaParole(fine)
            cassetto.cambia(id) { it.copy(campioni = silenzio.campioni) }
            livello.value = 0f
            giro.value = Ascolto.Trascrive(componi(prima, provvisorio, dopo))
            var parte = impostazioni.leggi(PARTE_DA_SOLA) && (fine == Fine.SILENZIO || fine == Fine.TOCCO)
            qui.launch {
                val esito = withTimeoutOrNull(PAZIENZA + silenzio.campioni / 80L) {
                    // Quella partita all'ultima pausa ha già tutte le parole: aspettarla costa meno che rifarla.
                    volo?.takeIf { it.fino == silenzio.ultimaVoce }?.esito?.await() as? Trascritto.Testo ?: trascrivi(audio, silenzio.finoAllaVoce)
                }
                passi.send(Passo.Definitivo(esito ?: Trascritto.No(Causa.NON_RISPONDE)))
            }
            var esito: Trascritto? = null
            while (esito == null) when (val p = passi.receive()) {
                is Passo.Definitivo -> esito = p.esito
                is Passo.Ferma -> if (p.come != Fine.USCITO) parte = false
                else -> Unit
            }
            guardaLaBarra()
            when (esito) {
                is Trascritto.No -> parcheggia(esito.causa, parte)
                is Trascritto.Testo -> {
                    val detto = pulisci(esito.testo)
                    if (detto.isEmpty()) return senzaParole(fine)
                    val testo = componi(prima, detto, dopo)
                    cassetto.cambia(id) { it.copy(testo = testo) }
                    cassetto.buttaLAudio(id)
                    if (parte && attendi(testo, esito.diUnEscluso)) manda(testo) else nellaBarra(testo)
                    if (fine == Fine.TROPPO) riga.di("Mi sono fermato a cinque minuti", "Una frase può durare cinque minuti. Tieni premuto l'invio e scegli «Continua a voce» per aggiungere il resto.")
                }
            }
        }

        private inner class Volo(val fino: Int, val esito: Deferred<Trascritto>)

        private suspend fun ascolta(qui: CoroutineScope): Pair<Fine, Volo?> {
            val orecchio = qui.launch {
                attrezzi.orecchio.ascolta().collect { passi.send(if (it is Suono.Pezzo) Passo.Sentito(it.campioni) else Passo.Ferma(Fine.PRESO)) }
            }
            val pausa = impostazioni.leggi(SILENZIO) * AL_SECONDO
            var coperto = 0
            var volo: Volo? = null
            val fine = cassetto.scrivi(id).use { file ->
                var fine: Fine? = null
                while (fine == null) when (val p = passi.receive()) {
                    is Passo.Ferma -> fine = p.come
                    is Passo.Provvisorio -> (p.esito as? Trascritto.Testo)?.let { pulisci(it.testo) }?.takeIf { it.isNotEmpty() }?.let {
                        provvisorio = it
                        giro.value = Ascolto.InAscolto(true, componi(prima, it, dopo))
                    }
                    is Passo.Sentito -> {
                        if (silenzio.campioni == 0) giro.value = Ascolto.InAscolto(true, componi(prima, "", dopo))
                        tieni(p.campioni, file)
                        livello.value = silenzio.livello
                        guardaLaBarra()
                        val zitto = silenzio.campioni - silenzio.ultimaVoce
                        fine = when {
                            silenzio.ultimaVoce == 0 -> if (silenzio.campioni >= MUTO) Fine.MUTO else null
                            zitto >= pausa -> Fine.SILENZIO
                            silenzio.campioni >= TROPPO -> Fine.TROPPO
                            else -> null
                        }
                        // Ogni volta si rimanda tutto da capo, perché il testo nasca dalla frase intera: solo se c'è di che.
                        val nuovo = silenzio.ultimaVoce - coperto
                        if (zitto >= AL_SECONDO / 2 && nuovo > coperto / 5 && volo?.esito?.isActive != true) {
                            coperto = silenzio.ultimaVoce
                            val fin = silenzio.finoAllaVoce
                            val copia = audio.copyOf(fin)
                            volo = Volo(coperto, qui.async { trascrivi(copia, fin) }).also { v -> qui.launch { passi.send(Passo.Provvisorio(v.esito.await())) } }
                        }
                    }
                    is Passo.Definitivo -> Unit
                }
                fine
            }
            orecchio.cancel()
            return fine to volo
        }

        private fun tieni(campioni: ShortArray, file: FileOutputStream) {
            val gia = silenzio.campioni
            if (gia + campioni.size > audio.size) audio = audio.copyOf((audio.size * 2).coerceAtLeast(gia + campioni.size))
            campioni.copyInto(audio, gia)
            val eraMuto = silenzio.ultimaVoce == 0
            silenzio.senti(campioni)
            file.write(ByteBuffer.allocate(campioni.size * 2).order(ByteOrder.LITTLE_ENDIAN).apply { asShortBuffer().put(campioni) }.array())
            // Da qui, se il telefono si spegne, c'è qualcosa da ritrovare.
            if (eraMuto && silenzio.ultimaVoce > 0) cassetto.metti(Detta(id, quando))
        }

        private fun senzaParole(fine: Fine) {
            cassetto.togli(id)
            // Chi ha già detto qualcosa non ci ha ripensato: aspetta la sua frase.
            val ripensato = silenzio.ultimaVoce == 0 && (fine == Fine.TRATTIENI || fine == Fine.USCITO || fine == Fine.TOCCO && silenzio.campioni < 2 * AL_SECONDO)
            when {
                fine == Fine.PRESO -> riga.di("Un'altra app sta usando il microfono · Riprova", PERCHE_NO) { tocca() }
                !ripensato -> riga.di("Non ho sentito parole · Riprova", PERCHE_NO) { tocca() }
            }
        }

        /** Il momento in cui si legge ciò che Filo ha capito. → vero se la richiesta parte. */
        private suspend fun attendi(testo: String, diUnEscluso: Deferred<Boolean>): Boolean {
            val quanto = impostazioni.leggi(ATTESA) * 1_000_000_000L
            val inizio = System.nanoTime()
            livello.value = 1f
            if (quanto > 0) giro.value = Ascolto.InAttesa(testo)
            while (true) {
                if (diUnEscluso.isCompleted && diUnEscluso.await()) return false
                val passato = System.nanoTime() - inizio
                // Chi mette il telefono in tasca si aspetta che parta.
                if (passato >= quanto || !attrezzi.davanti.value) return true
                guardaLaBarra()
                livello.value = 1 - passato.toFloat() / quanto
                (passi.tryReceive().getOrNull() as? Passo.Ferma)?.let { if (it.come != Fine.USCITO) return false }
                delay(33)
            }
        }

        /** → vero se si è usciti da Filo, dopo che chi mette da parte la barra ha finito. */
        private suspend fun usciti(): Boolean = !attrezzi.davanti.value.also { if (!it) withContext(Dispatchers.Main) {} }

        /** Ciò che era nella barra, tolto da lì: da adesso va con la frase. */
        private suspend fun prendiLaBarra(): Bozza.Contenuto {
            val usciti = usciti()
            val presa = servizi.bozza.prendi()
            servizi.bozza.tastieraAperta()
            if (!usciti || !presa.vuoto || laBarra.vuoto) return presa
            FrasiAMeta(servizi.contesto).togli(laBarra)
            return laBarra
        }

        private suspend fun manda(testo: String) {
            val domande = servizi.aree.domande ?: return nellaBarra(testo)
            val presa = prendiLaBarra()
            apriIlFilo()
            // Per conto suo: finché questo giro non finisce, un altro tocco sul microfono non farebbe niente.
            servizi.ambito.launch {
                domande.manda(presa.copy(testo = testo, aVoce = true))
                cassetto.togli(id)
            }
        }

        private suspend fun nellaBarra(testo: String) {
            val usciti = usciti()
            val bozza = servizi.bozza
            val adesso = bozza.contenuto.value
            when {
                usciti && adesso.vuoto && !laBarra.vuoto -> {
                    FrasiAMeta(servizi.contesto).togli(laBarra)
                    laBarra.allegati.forEach(bozza::allega)
                    bozza.tastieraAperta()
                    bozza.scrivi(testo, aVoce = true)
                }
                adesso.testo.isBlank() || adesso.testo == prima + dopo -> bozza.scrivi(testo, aVoce = true)
                // Intanto nella barra è arrivato altro: nessuno dei due si perde.
                else -> FrasiAMeta(servizi.contesto).lascia(Bozza.Contenuto(testo, aVoce = true), lettere = false)
            }
            cassetto.togli(id)
        }

        private suspend fun parcheggia(causa: Causa, parte: Boolean) {
            // Se non parte da sé, ciò che era scritto resta dov'era: ce l'ha davanti chi lo sta scrivendo.
            if (parte) ritardi.parcheggia(id, causa, true, prima, dopo, prendiLaBarra()) else ritardi.parcheggia(id, causa, false)
            apriIlFilo()
            if (causa != Causa.RETE) avvisa(causa, id)
        }

        private fun apriIlFilo() {
            if (attrezzi.davanti.value && servizi.aree.schermate.any { it.nome == Navigazione.FILO }) servizi.navigazione.apri(Navigazione.FILO)
        }
    }

    private companion object {
        /** Quanti campioni senza una voce prima di spegnersi, e quanti in tutto: come sul PC. */
        const val MUTO = 8 * AL_SECONDO
        const val TROPPO = 5 * 60 * AL_SECONDO

        /** Quanto si aspetta il testo prima di tenere l'audio per dopo; con cinque minuti di voce il triplo. */
        const val PAZIENZA = 30_000L

        const val RICARICA = "https://openrouter.ai/settings/credits"
        const val TIENI = "L'audio resta su questo telefono, nel filo, e si cancella appena diventa testo."
    }
}

internal const val COME_ASCOLTO = "Il microfono si accende solo quando lo tocchi. L'audio si trasforma in testo e si cancella; non passa dal riconoscimento vocale del telefono."

/** Ciò che si è detto, al suo posto fra ciò che era già scritto. */
internal fun componi(prima: String, detto: String, dopo: String): String {
    if (detto.isEmpty()) return prima + dopo
    val spazio = if (prima.isEmpty() || prima.last().isWhitespace()) "" else " "
    val altro = if (dopo.isEmpty() || dopo.first().isWhitespace() || dopo.first() in ".,;:!?)") "" else " "
    return prima + spazio + detto + altro + dopo
}

/** Come sul PC (`dettaturaPulita.js`), più «mmh». «eh», «em» e «mm» no: sono anche parole. */
private val ESITAZIONE = Regex("e+h+m+h*|e+m{2,}h*|e+m+h+|e+h{2,}|ee+h+|u+h+m*h*|u+m{2,}h*|m{3,}h*|h+m+|erm+|euh+|ä+h+m*|m+h+m*", RegexOption.IGNORE_CASE)

/** «um» in portoghese vuol dire «uno». */
private val UM = Regex("u+m+", RegexOption.IGNORE_CASE)
private val PAROLA = Regex("""([«"'(]*)(.*?)([.,;:!?…»"')]*)""", RegexOption.DOT_MATCHES_ALL)

/** Senza gli «ehm», che farebbero mancare a «timer dieci minuti» la strada senza modello. Una frase di soli segni non ha parole. */
internal fun pulisci(testo: String): String {
    val parole = testo.trim().split(Regex("\\s+"))
    val restano = mutableListOf<String>()
    for (parola in parole) {
        val (_, detta, segni) = PAROLA.matchEntire(parola)!!.destructured
        if (!ESITAZIONE.matches(detta) && (Locale.getDefault().language == "pt" || !UM.matches(detta))) { restano += parola; continue }
        // Il punto che chiudeva la frase resta: senza, le due frasi attorno diventerebbero una.
        val chiude = segni.filterNot { it in ",;:" }
        val prima = restano.lastOrNull() ?: continue
        if (chiude.isNotEmpty() && prima.last() !in ".!?…") restano[restano.lastIndex] = prima.trimEnd(',', ';', ':') + chiude
    }
    val pulito = restano.joinToString(" ").trimStart(' ', ',', ';', ':', '.', '…')
    return when {
        pulito.none(Char::isLetterOrDigit) -> ""
        // «Ehm, ciao»: la maiuscola d'inizio la dava la frase.
        restano.size < parole.size && parole.first().firstOrNull(Char::isLetter)?.isUpperCase() == true -> pulito.replaceFirstChar { it.uppercase() }
        else -> pulito
    }
}
