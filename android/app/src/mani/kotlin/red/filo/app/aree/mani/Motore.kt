package red.filo.app.aree.mani

import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.minutes
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import red.filo.app.comune.contratti.Foto
import red.filo.app.comune.contratti.SulGesto
import red.filo.app.comune.contratti.TipoDiPasso

/** Cosa dice la striscia. */
sealed interface Stato {
    /** Nessun compito: Filo non guarda. */
    data object Fermo : Stato

    /** [passo]: cosa sta facendo, se il compito lo racconta. */
    data class Lavora(val app: String?, val passo: String? = null) : Stato
    data class Domanda(val app: String, val richiesta: Richiesta, val da: Long) : Stato
    data class AppNuova(val app: String, val pacchetto: String) : Stato

    /** Un'app che la richiesta non nomina, in un compito che ne sta usando un'altra. */
    data class AltraApp(val app: String) : Stato
    data class Ancora(val passi: Int) : Stato

    /** L'utente sta rispondendo altrove: lo schermo è suo, e la striscia non si vede. */
    data object Aspetta : Stato

    /** Fermo, ma si può riprendere. [cambia]: l'app che si può sbloccare dall'elenco. [app]: quella in cui era. */
    data class Pausa(val perche: String, val cambia: String? = null, val app: String? = null) : Stato
    data class Finito(val frase: String) : Stato
}

/** Un compito raccontato nel filo. [nominata] e [mostra]: vedi `AppGuidate.guida`. */
class Guidato(val nominata: (String) -> Boolean, val mostra: () -> Unit)

enum class Interruzione(val frase: String) {
    TOCCO("Fermo: hai toccato lo schermo"),
    CHIAMATA("Fermo: c'è una chiamata"),
    SCHERMO("Fermo: lo schermo si è spento"),
}

/** I passi di un compito restano in memoria: su disco non ci vanno mai. */
data class Registro(val id: String, val nome: String, val passi: List<Passo>) {
    val app get() = passi.map { it.app }.distinct()
}

/** L'app davanti: chi è, senza niente di ciò che c'è scritto. */
data class Davanti(val pacchetto: String, val finestra: Int)

sealed interface Contenuto {
    class Aperto(val radice: Grezzo, val tagliato: Boolean = false) : Contenuto
    data object Protetto : Contenuto
    data object NonSiLegge : Contenuto
}

enum class Riuscita { SI, CAMBIATO, NO }

/** Gli occhi e le mani, senza regole. Li usa solo il [Motore], fra [collega] e [scollega]. */
interface Telefono {
    fun collega(alSuccedere: (Interruzione) -> Unit)
    fun scollega()
    fun davanti(): Davanti?

    /** [vivo] lancia un'eccezione se intanto il compito è stato fermato: lo si chiama a ogni elemento. */
    suspend fun leggi(davanti: Davanti, vivo: () -> Unit): Contenuto

    /** Rilegge quell'elemento un'ultima volta, e lo tocca solo se è rimasto com'era. */
    fun fai(elemento: Grezzo, gesto: Gesto): Riuscita
    fun indietro(): Boolean
    fun apri(pacchetto: String): Boolean

    /** L'immagine di quella finestra, o del pezzo [dove], con un riquadro pieno su ogni zona di [coperte]. */
    suspend fun fotografa(davanti: Davanti, dove: Zona?, coperte: List<Zona>): Foto?
}

/** La striscia sopra le app. Senza, un compito non parte. */
interface Insegna {
    suspend fun mostra(): Boolean
    fun togli()
}

/** Cosa sa Filo di un'app, e cosa ha scelto l'utente. */
interface Portiere {
    fun nome(pacchetto: String): String
    fun giudizio(pacchetto: String): Giudizio
    fun scegli(pacchetto: String, scelta: Scelta)

    /** La casa del telefono, o Filo: lì non c'è nessuna app davanti. */
    fun casa(pacchetto: String): Boolean = false

    /** Perché un'app con [Scelta.MAI] non si apre, detto a chi legge. */
    fun perche(pacchetto: String): String {
        val g = giudizio(pacchetto)
        val motivo = g.motivo?.let { "${nome(pacchetto)}: ${it.replaceFirstChar(Char::lowercase)}" }
        return if (motivo == null) "Hai scelto di non farmi usare ${nome(pacchetto)}" else if (g.fissa) "$motivo. Qui fai tu" else "$motivo. Di partenza non la apro"
    }
}

/** Un compito alla volta, con tutte le difese: chi lo guida può solo chiedere, e qui si decide se succede. */
class Motore internal constructor(
    private val telefono: Telefono,
    private val insegna: Insegna,
    private val portiere: Portiere,
    private val regole: Regole,
    private val velo: Velo,
    private val ambito: CoroutineScope,
    private val adesso: () -> Long = System::currentTimeMillis,
    private val allaFine: suspend (Registro) -> Unit = {},
) {
    private val bilancia = Bilancia(regole, velo)
    private val occupato = AtomicBoolean(false)

    /** Cresce a ogni fermata e a ogni ripresa: ciò che era cominciato prima non arriva in fondo. */
    private val turno = AtomicInteger()
    private val _stato = MutableStateFlow<Stato>(Stato.Fermo)
    val stato: StateFlow<Stato> = _stato

    /** Se la striscia deve stare in basso: in alto coprirebbe l'elemento toccato. */
    private val _inBasso = MutableStateFlow(false)
    val inBasso: StateFlow<Boolean> = _inBasso

    /** I passi fatti finora, o quelli dell'ultimo compito. */
    private val _passi = MutableStateFlow<List<Passo>>(emptyList())
    val passi: StateFlow<List<Passo>> = _passi

    @Volatile private var lavoro: Job? = null
    @Volatile private var attesa: CompletableDeferred<Any?>? = null
    @Volatile private var ultima: Lettura? = null
    @Volatile private var frase: String? = null

    /** Il gesto che pesa affidato ad Android in questo istante: se ci si ferma qui, può essere partito. */
    @Volatile private var inVolo: String? = null

    /** L'app del compito: alla ripresa ci si torna, anche se intanto l'utente ne ha aperta un'altra. */
    @Volatile private var sua: String? = null
    @Volatile private var tornaA: String? = null
    @Volatile private var guidato: Guidato? = null
    @Volatile private var passo: String? = null

    /** Perché un compito guidato è fermo: lo guarda chi lo guida. */
    private val _fermo = MutableStateFlow<String?>(null)

    private fun lavora(app: String?) = Stato.Lavora(app, passo)

    /** Ciò che resta di una lettura: fuori da un compito, niente. */
    internal val tieneQualcosa get() = ultima != null || attesa != null

    /** → ciò che dà [guida], o nullo se il compito è stato fermato o non è potuto partire. */
    suspend fun <T : Any> compito(nome: String, guidato: Guidato? = null, guida: suspend Compito.() -> T): T? {
        if (!occupato.compareAndSet(false, true)) return null
        this.guidato = guidato
        passo = if (guidato == null) null else "comincio"
        frase = null
        _fermo.value = null
        _passi.value = emptyList()
        _inBasso.value = false
        sua = null
        tornaA = null
        _stato.value = lavora(null)
        turno.incrementAndGet()
        val giro = InCorso()
        try {
            if (!insegna.mostra()) {
                _stato.value = Stato.Fermo
                return null
            }
            val fatto = ambito.async {
                telefono.collega(::succede)
                giro.guida()
            }
            lavoro = fatto
            // Fermato fra la striscia e la prima riga.
            if (frase != null) fatto.cancel()
            return try {
                // Fermato mentre aspettava una risposta può arrivare in fondo prima di essere interrotto: resta fermato.
                fatto.await().takeIf { frase == null }
            } catch (e: CancellationException) {
                // Se è chi ha chiesto il compito ad andarsene, il compito finisce con lui.
                currentCoroutineContext().ensureActive()
                null
            }
        } finally {
            giro.chiuso = true
            turno.incrementAndGet()
            lavoro?.cancel()
            lavoro = null
            attesa = null
            ultima = null
            telefono.scollega()
            chiudi(nome)
        }
    }

    private fun chiudi(nome: String) {
        val passi = _passi.value
        val detto = _stato.value != Stato.Fermo
        if (detto) _stato.value = Stato.Finito(frase ?: "Finito, non guardo più")
        occupato.set(false)
        val mio = turno.get()
        // Un compito guidato si racconta da sé.
        if (guidato == null) ambito.launch {
            if (passi.isNotEmpty()) allaFine(Registro("$mio-${passi.first().quando}", nome, passi))
        }
        ambito.launch {
            if (detto) delay(if (frase == null) FINITO else FERMATO)
            if (turno.get() == mio) via()
        }
    }

    /** Tutto ciò che chiude il compito senza ripresa. Dice a che passo era e cosa è già partito. */
    fun ferma(perche: String? = null) {
        if (!occupato.get() || frase != null) return
        frase = comera(perche)
        turno.incrementAndGet()
        _fermo.value = perche ?: "Mi hai fermato"
        _stato.value = Stato.Finito(frase!!)
        attesa?.complete(null)
        lavoro?.cancel()
    }

    /** Il tocco su «Ferma». Un compito guidato si può ancora riprendere. */
    fun alt() = if (guidato != null && (stato.value is Stato.Lavora || stato.value is Stato.Domanda)) pausa(comera(null)) else ferma()

    /** Il tocco sulla striscia. → falso se chi guida non se ne occupa. */
    fun toccata(): Boolean {
        val g = guidato ?: return false
        when (stato.value) {
            is Stato.Lavora -> alt()
            is Stato.Pausa, is Stato.Finito -> g.mostra()
            else -> Unit
        }
        return true
    }

    private fun comera(perche: String?): String {
        val passi = _passi.value
        val pesanti = passi.filter { it.pesante && it.esito == Esito.FATTO }
        val dove = if (passi.isEmpty()) "Fermo, non ho fatto niente" else "Fermo al passo ${passi.size}"
        val partito = if (passi.isEmpty()) null else if (pesanti.isEmpty()) "Non è partito niente" else "Già fatto: ${pesanti.joinToString(", ") { "${it.cosa} (${ora(it.quando)})" }}"
        val forse = inVolo?.let { "Proprio adesso: ${it.replaceFirstChar(Char::lowercase)}. Guarda se è partito" }
        return listOfNotNull(perche, dove, partito.takeIf { forse == null || pesanti.isNotEmpty() }, forse).joinToString(". ")
    }

    /** Chiude il compito di prima perché ne è stato chiesto un altro, e aspetta che lasci il posto. */
    suspend fun libera() {
        ferma("Comincio un'altra cosa")
        withTimeoutOrNull(APERTURA) { while (occupato.get()) delay(RIPROVA) }
    }

    /** La striscia spinta via: da fermo chiude il compito, a compito finito la toglie. */
    fun mandaVia() = when (stato.value) {
        is Stato.Pausa -> ferma()
        is Stato.Finito -> via()
        else -> Unit
    }

    private fun via() {
        if (occupato.get()) return
        _stato.value = Stato.Fermo
        insegna.togli()
    }

    /** L'utente ci ha messo le mani, o è successo qualcosa. Mentre risponde altrove lo schermo è suo. */
    fun succede(cosa: Interruzione) {
        if (stato.value == Stato.Aspetta) return
        pausa(if (guidato != null) comera(cosa.frase.substringAfter(": ").replaceFirstChar(Char::uppercase)) else cosa.frase)
    }

    /** Da qui Filo non legge e non tocca, e dimentica la schermata. */
    fun pausa(perche: String, cambia: String? = null) {
        if (!occupato.get() || frase != null || stato.value is Stato.Pausa) return
        val mio = turno.incrementAndGet()
        ultima = null
        _fermo.value = perche
        _stato.value = Stato.Pausa(perche, cambia, sua?.let(portiere::nome))
        attesa?.complete(null)
        ambito.launch {
            delay(if (guidato == null) PAUSA else ALTROVE)
            if (turno.get() == mio) ferma("Nessuno mi ha fatto riprendere")
        }
    }

    fun riprendi() {
        if (!occupato.get() || stato.value !is Stato.Pausa && stato.value != Stato.Aspetta) return
        tornaA = sua
        turno.incrementAndGet()
        _fermo.value = null
        _stato.value = lavora(null)
    }

    /** «Mai più quest'app», dalla striscia. */
    fun maiPiu() {
        val app = sua ?: return
        portiere.scegli(app, Scelta.MAI)
        ferma("Non uso più ${portiere.nome(app)}")
    }

    /**
     * Il sì o il no a [domanda], che dev'essere quella che si vede adesso. Un sì troppo svelto a una conferma forte era un
     * tocco destinato all'app sotto. → se è stato preso.
     */
    fun rispondi(domanda: Stato, risposta: Any): Boolean {
        if (stato.value !== domanda) return false
        if (domanda is Stato.Domanda && domanda.richiesta.forte && risposta == true && adesso() - domanda.da < SVELTO) return false
        return attesa?.complete(risposta) ?: false
    }

    private class DaCapo : RuntimeException() {
        override fun fillInStackTrace(): Throwable = this
    }

    private inner class InCorso : Compito {
        @Volatile var chiuso = false

        /** Le scelte fatte in questo compito, senza richiederle a ogni gesto. */
        private var chiestoA = 0
        private var daAssestare = false

        /** Le app a cui l'utente ha detto sì per questo compito, oltre a quella nominata. */
        private val ammesse = mutableSetOf<String>()

        /** Ciò che ha scritto Filo: cambiarlo o lasciarlo non fa perdere niente all'utente. */
        private val scritti = mutableSetOf<String>()

        override val passi get() = _passi.value
        override val fermo: StateFlow<String?> get() = _fermo
        override fun pausa(perche: String) = this@Motore.pausa(perche)
        override fun riprendi() = this@Motore.riprendi()

        override fun dice(passo: String) {
            this@Motore.passo = passo.replaceFirstChar(Char::lowercase)
            _stato.update { if (it is Stato.Lavora) lavora(it.app) else it }
        }

        override fun attende() {
            if (chiuso || frase != null) return
            turno.incrementAndGet()
            ultima = null
            _fermo.value = null
            _stato.value = Stato.Aspetta
        }

        /**
         * Ogni richiesta aspetta che si possa lavorare, e se la si interrompe ricomincia dall'inizio alla ripresa. In un compito
         * guidato torna indietro: chi guida deve decidere di nuovo, sapendolo.
         */
        private suspend fun intera(partita: () -> Risposta? = { null }, giro: suspend (vivo: () -> Unit) -> Risposta): Risposta {
            while (true) {
                if (chiuso || frase != null) return Risposta(Esito.FERMATO, frase)
                currentCoroutineContext().ensureActive()
                if (guidato != null && (stato.value is Stato.Pausa || stato.value == Stato.Aspetta)) return partita() ?: Risposta(Esito.INTERROTTO, _fermo.value)
                stato.first { it !is Stato.Pausa }
                val mio = turno.get()
                try {
                    val vivo = { if (chiuso || turno.get() != mio) throw DaCapo() }
                    tornaA?.let { p ->
                        tornaA = null
                        if (telefono.davanti()?.pacchetto != p && telefono.apri(p)) aspettaChe(p, vivo)
                    }
                    return giro(vivo)
                } catch (_: DaCapo) {
                    // Fermato o messo in pausa: si riguarda in cima.
                    if (guidato != null && frase == null && !chiuso) return partita() ?: Risposta(Esito.INTERROTTO, _fermo.value)
                }
            }
        }

        private inner class Bloccata(val risposta: Risposta) : RuntimeException() {
            override fun fillInStackTrace(): Throwable = this
        }

        override suspend fun leggi() = intera { vivo ->
            sbloccata {
                var letta = schermata(vivo)
                // Dopo un gesto la schermata si sta ancora muovendo.
                val fine = adesso() + ASSESTA
                while (daAssestare && adesso() < fine) {
                    delay(RIPROVA)
                    val dopo = schermata(vivo)
                    val ferma = dopo.letti.map { it.impronta } == letta.letti.map { it.impronta }
                    letta = dopo
                    if (ferma) break
                }
                daAssestare = false
                ultima = letta
                Risposta(Esito.FATTO, schermo = letta.schermo)
            }
        }

        private inline fun sbloccata(cosa: () -> Risposta) = try {
            cosa()
        } catch (e: Bloccata) {
            e.risposta
        }

        /** Chi c'è davanti si guarda prima di leggere, e di nuovo dopo: intanto può essere comparsa un'altra app. */
        private suspend fun schermata(vivo: () -> Unit): Lettura {
            repeat(TENTATIVI) {
                vivo()
                val davanti = telefono.davanti() ?: return@repeat delay(RIPROVA)
                entra(davanti.pacchetto, vivo)
                vivo()
                val contenuto = telefono.leggi(davanti, vivo)
                vivo()
                if (telefono.davanti() != davanti) return@repeat
                when (contenuto) {
                    is Contenuto.Aperto -> {
                        val letta = Lettura(davanti.pacchetto, contenuto.radice, regole, velo, contenuto.tagliato)
                        vivo()
                        if (letta.letti.any { regole.sitoVietato(it.grezzo.id, it.grezzo.testo) }) vietata("Questo è il sito di una banca o di chi fa pagare: qui fai tu", Esito.APP_VIETATA)
                        return letta
                    }
                    Contenuto.Protetto -> throw Bloccata(Risposta(Esito.PROTETTA, "${portiere.nome(davanti.pacchetto)} tiene protetta questa schermata: Filo non la legge"))
                    Contenuto.NonSiLegge -> delay(RIPROVA)
                }
            }
            throw Bloccata(Risposta(Esito.NON_SI_LEGGE, "Non riesco a leggere la schermata"))
        }

        /** Un'app si apre e si legge solo se l'utente l'ha lasciata aperta a Filo. Una mai vista si chiede adesso. */
        private suspend fun entra(pacchetto: String, vivo: () -> Unit): Scelta {
            if (guidato != null && portiere.casa(pacchetto)) throw Bloccata(Risposta(Esito.NON_SI_LEGGE, "L'app non è più davanti: va riaperta"))
            val nome = portiere.nome(pacchetto)
            val giudizio = portiere.giudizio(pacchetto)
            val scelta = giudizio.scelta ?: chiedi<Scelta>(Stato.AppNuova(nome, pacchetto), vivo)?.also { portiere.scegli(pacchetto, it); ammesse += pacchetto }
                ?: rifiuta("Non apro $nome, per ora")
            if (scelta == Scelta.MAI) vietata(portiere.perche(pacchetto), Esito.APP_VIETATA, pacchetto.takeIf { !giudizio.fissa })
            if (guidato?.nominata(pacchetto) == false && pacchetto !in ammesse) {
                chiedi<Any>(Stato.AltraApp(nome), vivo) ?: throw Bloccata(Risposta(Esito.RIFIUTATO, "Per questo lavoro l'utente non vuole che si usi $nome"))
                ammesse += pacchetto
            }
            sua = pacchetto
            if (stato.value is Stato.Lavora) _stato.value = lavora(nome)
            return scelta
        }

        /** Si ferma e lascia il posto, dicendo perché. */
        private fun vietata(perche: String, esito: Esito, cambia: String? = null): Nothing {
            pausa(perche, cambia)
            throw Bloccata(Risposta(esito, perche))
        }

        private fun rifiuta(perche: String): Nothing = vietata(perche, Esito.RIFIUTATO)

        /** → la risposta, o nullo se è un no. Senza risposta il compito si mette in pausa, e alla ripresa la domanda torna. */
        private suspend fun <R : Any> chiedi(domanda: Stato, vivo: () -> Unit): R? {
            val risposta = CompletableDeferred<Any?>()
            attesa = risposta
            val prima = stato.value
            vivo()
            _stato.value = domanda
            val detta = withTimeoutOrNull(if (guidato == null) ATTESA else ALTROVE) { risposta.await() }
            attesa = null
            vivo()
            if (detta == null) pausa("Aspettavo una risposta")
            vivo()
            _stato.value = if (prima is Stato.Lavora) prima else lavora(null)
            @Suppress("UNCHECKED_CAST")
            return if (detta == false) null else detta as R
        }

        override suspend fun tocca(elemento: Elemento, sul: SulGesto) = gesto(elemento, Gesto.Tocca, sul)
        override suspend fun toccaALungo(elemento: Elemento, sul: SulGesto) = gesto(elemento, Gesto.ToccaALungo, sul)
        override suspend fun scrivi(elemento: Elemento, testo: String, sul: SulGesto) = gesto(elemento, Gesto.Scrivi(testo), sul)
        override suspend fun scorri(elenco: Elemento, avanti: Boolean) = gesto(elenco, Gesto.Scorri(avanti))
        override suspend fun indietro() = gesto(null, Gesto.Indietro)

        private fun cerca(e: Elemento) = ultima?.letti?.getOrNull(e.numero - 1)?.takeIf { it.elemento == e }

        private fun pesa(gesto: Gesto, l: Letto?, dove: Lettura, sul: SulGesto) = bilancia.pesa(gesto, l, dove).let { if (guidato == null) it else bilancia.guidato(it, gesto, l, dove, sul, scritti) }

        /**
         * Il sì si chiede una volta, su ciò che si leggerebbe a campi già pieni: è la stessa richiesta che nasce rileggendo prima
         * dell'ultimo tocco, e se non lo è si torna a chiedere.
         */
        override suspend fun compila(campi: List<Pair<Elemento, String>>, poi: Elemento?, sul: SulGesto): Risposta {
            val voluti = campi.map { (e, testo) -> (cerca(e) ?: return Risposta(Esito.NON_TROVATO, "La schermata va riletta")) to testo }
            val ultimo = poi?.let { cerca(it) ?: return Risposta(Esito.NON_TROVATO, "La schermata va riletta") }
            if (voluti.any { (l, _) -> l.segreto == null && Segno.SCRIVE !in l.grezzo.segni }) return Risposta(Esito.NON_SI_PUO, "Uno di questi non è un campo")
            var si: Richiesta? = null
            val chiesto = intera { vivo ->
                sbloccata {
                    val letta = schermata(vivo)
                    if (portiere.giudizio(letta.app).scelta != Scelta.USA) return@sbloccata Risposta(Esito.SOLO_GUARDARE, "Hai scelto che ${portiere.nome(letta.app)} si può solo guardare")
                    val qui = voluti.map { (l, testo) -> (letta.letti.find { it.impronta == l.impronta } ?: return@sbloccata Risposta(Esito.CAMBIATO, "Intanto è cambiato: non ho scritto niente")) to testo }
                    val pesi = qui.map { (l, testo) -> pesa(Gesto.Scrivi(testo), l, letta, sul) }
                    pesi.find { it.peso == Peso.MAI }?.let { vietata(it.perche!!, Esito.NON_SI_PUO) }
                    if (pesi.all { it.peso == Peso.PARTE }) return@sbloccata Risposta(Esito.FATTO)
                    val piena = letta.coi(qui.associate { (l, testo) -> l.grezzo to testo })
                    val ilTocco = ultimo?.let { u -> piena.letti.find { it.impronta == u.impronta } }?.let { pesa(Gesto.Tocca, it, piena, sul) }?.takeIf { it.peso == Peso.CONFERMA }
                    val sparisce = pesi.mapNotNull { it.richiesta?.sparisce }.joinToString("\n").ifEmpty { null }
                    val richiesta = ilTocco?.richiesta ?: bilancia.scritte(qui, pesi)
                    chiedi<Any>(Stato.Domanda(portiere.nome(letta.app), richiesta.copy(sparisce = sparisce), adesso()), vivo) ?: return@sbloccata Risposta(Esito.RIFIUTATO, "L'utente ha detto no")
                    si = ilTocco?.richiesta
                    // Il sì vale per ciò che c'era: scrivere non chiede di nuovo, ma se il campo è cambiato non si scrive.
                    qui.forEach { (l, _) -> l.valore?.let { scritti += it } }
                    Risposta(Esito.FATTO)
                }
            }
            if (chiesto.esito != Esito.FATTO) return chiesto.also { if (it.esito == Esito.RIFIUTATO) nonFatto(sua?.let(portiere::nome), "Scritto in ${if (voluti.size == 1) "un campo" else "${voluti.size} campi"}", TipoDiPasso.SCRIVE, it) }
            // Chi manda l'altra parte ha già avuto il suo sì.
            val senza = sul.copy(presi = emptyList())
            for ((e, testo) in campi) gesto(e, Gesto.Scrivi(testo), senza).let { if (it.esito != Esito.FATTO) return it }
            return if (poi == null) Risposta(Esito.FATTO) else gesto(poi, Gesto.Tocca, sul, si)
        }

        override suspend fun fotografa(elemento: Elemento?): Risposta {
            val cercato = elemento?.let { cerca(it) ?: return Risposta(Esito.NON_TROVATO, "La schermata va riletta") }
            if (cercato?.ruolo == Ruolo.ELENCO) return Risposta(Esito.NON_SI_PUO, "Un elenco intero no: di' di quale elemento la vuoi")
            return intera { vivo ->
                sbloccata {
                    val letta = schermata(vivo)
                    if (letta.letti.any { it.segreto != null }) return@sbloccata Risposta(Esito.NON_SI_PUO, "Qui c'è un campo riservato: non faccio immagini")
                    // Ciò che non ha letto non saprebbe coprirlo.
                    if (letta.schermo.tagliato) return@sbloccata Risposta(Esito.NON_SI_PUO, "Non ho letto tutta la schermata: non faccio immagini")
                    val quale = if (cercato == null) letta.figura else letta.letti.find { it.impronta == cercato.impronta }?.grezzo ?: return@sbloccata Risposta(Esito.CAMBIATO, "Intanto è cambiato")
                    val zona = quale?.zona ?: return@sbloccata Risposta(Esito.NON_TROVATO, "Qui non vedo una figura: di' di quale elemento la vuoi")
                    val davanti = telefono.davanti() ?: return@sbloccata Risposta(Esito.NON_SI_LEGGE, "Non riesco a leggere la schermata")
                    val foto = telefono.fotografa(davanti, zona, letta.coperte) ?: return@sbloccata Risposta(Esito.NON_RIUSCITO, "Non sono riuscito a fare l'immagine")
                    // Fra la lettura e l'immagine può essere comparso altro, e non sarebbe coperto.
                    if (schermata(vivo).letti.map { it.impronta to it.valore } != letta.letti.map { it.impronta to it.valore }) return@sbloccata Risposta(Esito.CAMBIATO, "La schermata si muove: niente immagine")
                    Risposta(Esito.FATTO, foto = foto)
                }
            }
        }

        private suspend fun gesto(elemento: Elemento?, gesto: Gesto, sul: SulGesto = SulGesto(), si: Richiesta? = null): Risposta {
            // Un elemento di una lettura vecchia non dice più qual è.
            val cercato = elemento?.let { e -> ultima?.letti?.getOrNull(e.numero - 1)?.takeIf { it.elemento == e } }
            if (elemento != null && cercato == null) return Risposta(if (chiuso || frase != null) Esito.FERMATO else Esito.NON_TROVATO, "La schermata va riletta")
            if (elemento != null && !puo(elemento, cercato!!, gesto)) return Risposta(Esito.NON_SI_PUO, "Questo elemento non lo permette")
            val cosa = racconta(gesto, elemento)
            var app: String? = null
            // Se il gesto è partito resta partito: una fermata un attimo dopo non lo fa ripetere.
            var partito: Risposta? = null
            // Con un gemello che cambia solo nell'ora non si saprebbe più quale dei due era.
            val solo = cercato?.impronta?.senzaOre()?.takeIf { s -> ultima?.letti?.count { it.impronta.senzaOre() == s } == 1 }
            val risposta = intera({ partito }) { vivo ->
                partito ?: sbloccata {
                    ancora(vivo)
                    prova(cercato?.impronta, solo, gesto, cosa, sul, si, vivo, { app = it }) { partito = it }
                }
            }
            if (partito == null && risposta.esito != Esito.FERMATO && risposta.esito != Esito.INTERROTTO) nonFatto(app, cosa, tipo(gesto), risposta)
            return risposta
        }

        private fun puo(e: Elemento, l: Letto, gesto: Gesto) = e.segreto != null || when (gesto) {
            is Gesto.Scrivi -> Segno.SCRIVE in l.grezzo.segni
            is Gesto.Scorri -> Segno.SCORRE in l.grezzo.segni
            Gesto.ToccaALungo -> Segno.LUNGO in l.grezzo.segni
            else -> l.siPreme
        }

        private suspend fun prova(cercato: Impronta?, solo: Impronta?, gesto: Gesto, cosa: String, sul: SulGesto, si: Richiesta?, vivo: () -> Unit, inApp: (String) -> Unit, partito: (Risposta) -> Unit): Risposta {
            var approvata = si?.daApprovare()
            var domande = 0
            val fine = adesso() + ASSESTA
            while (true) {
                val letta = schermata(vivo)
                val nome = portiere.nome(letta.app)
                inApp(nome)
                val scelta = portiere.giudizio(letta.app).scelta
                if (scelta != Scelta.USA && !(scelta == Scelta.GUARDA && gesto is Gesto.Scorri)) return Risposta(Esito.SOLO_GUARDARE, "Hai scelto che $nome si può solo guardare")
                val trovato = cercato?.let { c ->
                    letta.letti.find { it.impronta == c } ?: letta.letti.filter { it.impronta.senzaOre() == solo }.singleOrNull() ?: run {
                        if (letta.letti.any { it.impronta.stessoPosto(c) }) return Risposta(Esito.CAMBIATO, "Intanto è cambiato: non l'ho toccato")
                        if (adesso() > fine) return Risposta(Esito.NON_TROVATO, "Non c'è più")
                        null
                    }
                }
                if (cercato != null && trovato == null) {
                    delay(RIPROVA)
                    continue
                }
                if (trovato != null && Segno.SPENTO in trovato.grezzo.segni) return Risposta(Esito.NON_RIUSCITO, "È grigio: adesso non si può toccare")
                trovato?.let { _inBasso.value = letta.altezza > 0 && it.grezzo.cima < letta.altezza / 4 }
                val pesato = pesa(gesto, trovato, letta, sul)
                if (pesato.peso == Peso.MAI) vietata(pesato.perche!!, Esito.NON_SI_PUO)
                if (pesato.peso != Peso.PARTE && pesato.richiesta?.daApprovare() != approvata) {
                    // Il sì valeva per ciò che si leggeva: se è cambiato si richiede.
                    if (domande++ == DOMANDE) return Risposta(Esito.CAMBIATO, "La schermata continua a cambiare")
                    chiedi<Any>(Stato.Domanda(nome, pesato.richiesta!!, adesso()), vivo) ?: if (guidato == null) rifiuta("Non l'ho fatto") else return Risposta(Esito.RIFIUTATO, "L'utente ha detto no")
                    approvata = pesato.richiesta.daApprovare()
                    continue
                }
                val pesante = pesato.peso == Peso.CONFERMA
                val manda = pesato.verbo == Verbo.MANDA
                vivo()
                if (pesante) inVolo = cosa
                val riuscita = if (trovato == null) if (telefono.indietro()) Riuscita.SI else Riuscita.NO else telefono.fai(trovato.grezzo, gesto)
                val esito = when (riuscita) {
                    Riuscita.SI -> Risposta(Esito.FATTO, "Premuto, non so se è arrivato".takeIf { manda })
                    Riuscita.CAMBIATO -> Risposta(Esito.CAMBIATO, "Intanto è cambiato: non l'ho toccato")
                    Riuscita.NO -> Risposta(Esito.NON_RIUSCITO, if (pesante) "Non so se è partito: guarda prima di riprovare" else "L'app non ha risposto")
                }
                partito(esito)
                if (gesto is Gesto.Scrivi && riuscita == Riuscita.SI) scritti += gesto.testo.trim()
                daAssestare = true
                // Prima di riguardare la schermata: fermato lì, si deve sapere che questo è già partito.
                segna(nome, cosa, tipo(gesto), esito, pesato.richiesta?.sparisce?.let { "Prima c'era: «$it»" }, pesante)
                inVolo = null
                if (!manda || riuscita != Riuscita.SI || !seSiVede(letta, vivo)) return esito
                val visto = esito.copy(perche = "Si legge nella schermata")
                partito(visto)
                _passi.value = _passi.value.dropLast(1) + _passi.value.last().copy(nota = visto.perche)
                return visto
            }
        }

        /** In quante scritte fuori dai campi si legge [testo], a parole intere. */
        private fun quante(dove: Lettura, testo: String): Int {
            val intero = Regex("(?<![\\p{L}\\p{N}])${Regex.escape(testo)}(?![\\p{L}\\p{N}])")
            return dove.letti.count { it.ruolo != Ruolo.CAMPO && intero.containsMatchIn(it.nome.orEmpty()) }
        }

        /** «Mandato» si dice solo se il testo ora si legge fuori dal campo una volta più di prima. Se intanto ci si ferma, non si sa. */
        private suspend fun seSiVede(prima: Lettura, vivo: () -> Unit): Boolean {
            val testi = prima.letti.filter { it.ruolo == Ruolo.CAMPO }.mapNotNull { it.valore?.trim() }
            return testi.isNotEmpty() && try {
                delay(RIPROVA)
                val dopo = schermata(vivo)
                testi.any { t -> quante(dopo, t) > quante(prima, t) && dopo.letti.none { it.ruolo == Ruolo.CAMPO && it.valore?.trim() == t } }
            } catch (_: DaCapo) {
                false
            } catch (_: Bloccata) {
                false
            }
        }

        /** Un compito guidato ha già il tetto di chi lo guida. */
        private suspend fun ancora(vivo: () -> Unit) {
            if (guidato != null) return
            val fatti = _passi.value.count { it.esito == Esito.FATTO }
            if (fatti < chiestoA + PASSI) return
            chiedi<Any>(Stato.Ancora(fatti), vivo) ?: rifiuta("Mi sono fermato dopo $fatti passi")
            chiestoA = fatti
        }

        private fun segna(app: String?, parole: String, tipo: TipoDiPasso, risposta: Risposta, nota: String? = null, pesante: Boolean = false, cosa: String = parole) {
            _passi.value += Passo(adesso(), app ?: "Telefono", cosa, risposta.esito, listOfNotNull(risposta.perche, nota).joinToString(". ").ifEmpty { null }, pesante, tipo, parole)
        }

        private fun nonFatto(app: String?, parole: String, tipo: TipoDiPasso, risposta: Risposta) = segna(app, parole, tipo, risposta, cosa = "Non fatto: ${parole.replaceFirstChar(Char::lowercase)}")

        private fun tipo(gesto: Gesto) = when (gesto) {
            is Gesto.Scrivi -> TipoDiPasso.SCRIVE
            Gesto.Tocca, Gesto.ToccaALungo -> TipoDiPasso.TOCCA
            else -> TipoDiPasso.ALTRO
        }

        override suspend fun apri(pacchetto: String): Risposta {
            var partito: Risposta? = null
            val risposta = intera({ partito }) { vivo ->
                partito ?: sbloccata {
                    ancora(vivo)
                    entra(pacchetto, vivo)
                    vivo()
                    if (!telefono.apri(pacchetto)) return@sbloccata Risposta(Esito.NON_RIUSCITO, "${portiere.nome(pacchetto)} non si apre")
                    partito = Risposta(Esito.FATTO)
                    daAssestare = true
                    ultima = null
                    if (!aspettaChe(pacchetto, vivo)) partito = Risposta(Esito.NON_RIUSCITO, "${portiere.nome(pacchetto)} non è comparsa")
                    partito
                }
            }
            if (risposta.esito != Esito.FERMATO && risposta.esito != Esito.INTERROTTO) segna(portiere.nome(pacchetto), "Aperta", TipoDiPasso.APRE, risposta, cosa = if (risposta.esito == Esito.FATTO) "Aperta" else "Non aperta")
            return risposta
        }

        /** → se è comparsa davanti. */
        private suspend fun aspettaChe(pacchetto: String, vivo: () -> Unit): Boolean {
            val fine = adesso() + APERTURA
            while (telefono.davanti()?.pacchetto != pacchetto) {
                if (adesso() >= fine) return false
                delay(RIPROVA)
                vivo()
            }
            return true
        }

        private fun racconta(gesto: Gesto, e: Elemento?): String {
            val nome = e?.nome?.let { "«$it»" }
            return when (gesto) {
                Gesto.Tocca -> "Toccato ${nome ?: "un pulsante senza nome"}"
                Gesto.ToccaALungo -> "Tenuto premuto ${nome ?: "un elemento senza nome"}"
                is Gesto.Scrivi -> "Scritto «${velo.su(gesto.testo)}»" + (nome?.let { " in $it" } ?: "")
                is Gesto.Scorri -> if (gesto.avanti) "Scorso in avanti" else "Scorso indietro"
                Gesto.Indietro -> "Tornato indietro"
            }
        }
    }

    companion object {
        /** Dopo quanti passi chiede se continuare: come sul PC, contro un compito che gira a vuoto. */
        const val PASSI = 40
        const val SVELTO = 600L
        val ATTESA = 2.minutes
        val PAUSA = 10.minutes

        /** Quanto resta fermo un compito guidato: l'utente può essere andato a cercare un codice. */
        val ALTROVE = 30.minutes
        private const val DOMANDE = 3
        private const val TENTATIVI = 6
        private const val ASSESTA = 1_500L
        private const val APERTURA = 5_000L
        private val RIPROVA = 120.milliseconds
        private val FINITO = 3_000.milliseconds
        private val FERMATO = 10_000.milliseconds

        internal fun ora(quando: Long): String = java.text.DateFormat.getTimeInstance(java.text.DateFormat.SHORT, java.util.Locale.ITALIAN).format(java.util.Date(quando))
    }
}
