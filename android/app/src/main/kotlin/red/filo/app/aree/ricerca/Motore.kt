package red.filo.app.aree.ricerca

import kotlin.math.abs
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.comune.erroriAllInizio
import red.filo.app.comune.erroriAmmessi
import red.filo.app.comune.normalizza

/** Perché una voce risponde a ciò che si è scritto, dal legame più forte al più debole: è l'ordine dei risultati. */
enum class Legame {
    /** Già scelta con queste lettere. */
    SCELTA,
    NOME_INTERO,

    /** Già scelta con l'inizio di queste lettere: «gov» vale anche per «govi». */
    SCELTA_PRIMA,
    INIZIO,

    /** Una parola interna del nome, o le iniziali. */
    INTERNA,

    /** Una parola che la gente usa: «cuffie» per il Bluetooth. */
    COMUNE,

    /** In mezzo a una parola. */
    DENTRO,

    /** Comincia così, perdonando un errore. */
    CORRETTA,

    /** Perdonando un errore, una sua parola interna o un modo di dire. */
    CORRETTA_DENTRO,

    /** Una parola aggiunta dal modello. */
    MODELLO,

    /** Una parola aggiunta dal modello, perdonando un errore. */
    CORRETTA_MODELLO,

    /** Il testo di un evento del filo contiene la parola, ma non si chiama così. */
    FILO,

    /** Il nome sta dentro una frase: si mostra, e Invio va a Filo. */
    NELLA_FRASE,
}

data class Risultato(val voce: VoceDiRicerca, val legame: Legame, val punti: Double, val nascosta: Boolean = false)

/** [accesa]: ciò che fa Invio; nulla vuol dire «Chiedi a Filo». [nomeIgnoto]: sembra un nome, e nessuno si chiama così. */
class Esito(val testo: String, val risultati: List<Risultato>, val accesa: Risultato?, val nomeIgnoto: Boolean) {
    /** Con ciò che ha risposto chi cerca nel suo indice, nel suo ordine. Invio non lo apre: è un testo, non un nome. */
    fun con(trovate: List<VoceDiRicerca>): Esito {
        val (dallaFrase, nomi) = risultati.partition { it.legame == Legame.NELLA_FRASE }
        return Esito(testo, nomi + trovate.map { Risultato(it, Legame.FILO, 0.0) } + dallaFrase, accesa, nomeIgnoto)
    }
}

val TipoDiVoce.diPersona get() = this == TipoDiVoce.PERSONA || this == TipoDiVoce.CHAT

/**
 * Di quanti punti il primo deve staccare il secondo perché Invio lo apra. Misurata sui casi di `CasiDiRicerca`: a 15 Invio
 * aprirebbe «poste» e «mess», che cominciano due app; a 22 smette di aprire «bruni» su chi si sente ogni giorno, a 25 «tele»
 * sul Telefono e «ross» sul gruppo usato, a 28 «whats» su WhatsApp, per colpa della sua versione per il lavoro.
 */
const val STACCO = 20.0

/** Quanto pesa al massimo l'uso: fra due nomi che cominciano uguali, solo chi si apre quasi ogni giorno stacca l'altro. */
private const val USO_MASSIMO = 29.0

/** I punti di un grado di sicurezza in più: due gradi superano [STACCO] e accendono la più sicura, uno solo no. */
private const val PESO_DEL_MODELLO = 12.0

/** Più corta, una parola corretta somiglia a troppe: si mostra e non si accende. */
private const val LETTERE_PER_FIDARSI = 5

/** Oltre, è un testo incollato e non si cerca: confrontarne ogni parola con ogni nome fermerebbe Invio, che va a Filo. */
const val TESTO_LUNGO = 1000

/** Cominciano una domanda: «chi è» non è Chiara Esposito. È una scelta di codice perché la ricerca lavora senza rete. */
private val DOMANDE = setOf("che", "chi", "come", "cosa", "cos", "quando", "quanto", "quanta", "quanti", "quante", "dove", "perche", "qual", "quale", "quali")

/** In una frase non sono il nome di niente. */
private val VUOTE = DOMANDE + setOf("sono", "siamo", "della", "delle", "dello", "degli", "dalla", "dalle", "nella", "nelle", "sulla", "alla", "alle", "agli", "questo", "questa", "quello", "quella", "anche", "dopo", "prima", "oggi", "domani", "ieri", "devo", "fammi", "dimmi", "metti", "apri", "costa", "costano")

/**
 * La ricerca: solo codice, senza rete. Si costruisce dalla tabella e non cambia più, così ogni lettera costa solo il
 * confronto. [uso]: quanto si apre ogni voce, da `Abitudini`; [nascoste]: tornano solo col nome intero.
 */
class Motore(voci: List<VoceDiRicerca>, private val uso: Map<String, Double> = emptyMap(), private val nascoste: Set<String> = emptySet()) {
    private class Pronta(val voce: VoceDiRicerca, val punti: Double) {
        private val dellaFonte = voce.parole.filter { it.origine == Origine.NOME }.map { it.testo }
        private val siChiama = voce.tipo != TipoDiVoce.FILO

        /** Ciò che si legge nella riga è un nome vero; le altre parole della fonte sono modi di dire. */
        val nomi = if (siChiama) (dellaFonte.filter { it == voce.nome || it == voce.sottotitolo } + voce.nome).distinct().map(::Nome) else emptyList()
        val comuni = if (siChiama) dellaFonte.filter { it != voce.nome && it != voce.sottotitolo }.map(::Nome) else emptyList()
        val testo = if (siChiama) emptyList() else dellaFonte.flatMap { normalizza(it).split(' ') }.distinct()
        val delModello = voce.parole.filter { it.origine == Origine.MODELLO }.map { Nome(it.testo) to (it.peso - Parola.PESO) * PESO_DEL_MODELLO }
        val insegnate = voce.parole.filter { it.origine == Origine.UTENTE }.map { normalizza(it.testo) }

        /** Di una persona ogni nome è l'inizio: chi la cerca per cognome non sa quale dei due viene prima in rubrica. */
        val diPersona = voce.tipo.diPersona

        /** «Fotocamera» dentro un'app non vale quanto la Fotocamera: decine di app hanno scorciatoie con gli stessi nomi. */
        val daUnApp = voce.tipo == TipoDiVoce.APP && voce.apri is Apertura.Scorciatoia
    }

    // Un evento del filo si ordina per quanto è recente, e quello lo dice già il suo peso.
    private val pronte = voci.map { v -> Pronta(v, if (v.tipo == TipoDiVoce.FILO) v.peso else puntiDiUso((uso[v.id] ?: 0.0) + v.peso * PESO_IN_APERTURE)) }

    fun cerca(testo: String): Esito {
        val cercato = Nome(if (testo.length > TESTO_LUNGO) "" else testo)
        if (cercato.parole.isEmpty()) return Esito(testo, emptyList(), null, nomeIgnoto = false)
        val trovati = pronte.mapNotNull { p ->
            val nascosta = p.voce.id in nascoste
            if (nascosta && legame(p, cercato)?.first != Legame.NOME_INTERO) null else trova(p, cercato)?.copy(nascosta = nascosta)
        }
        val giusti = trovati.count { it.legame <= Legame.DENTRO }
        val corretti = correggi(cercato, trovati, giusti)
        // Il nome scritto male vale più della parola aggiunta: la voce resta una, col legame più forte.
        val nomi = (corretti + trovati).distinctBy { it.voce.id }
        val frase = if (nomi.none { it.legame < Legame.FILO }) nellaFrase(cercato) else emptyList()
        val tutti = (nomi + frase).sortedWith(compareBy({ it.legame }, { -it.punti }, { it.voce.nome.length }, { it.voce.nome }))
        return Esito(testo, tutti, tutti.firstOrNull()?.takeIf { sicuro(cercato, testo, tutti) }, giusti == 0 && sembraUnNome(testo, cercato))
    }

    /** Se la voce si può imparare con queste lettere: un nome pescato in una frase no, o la frase aprirebbe la persona. */
    fun siImpara(testo: String, voce: VoceDiRicerca): Boolean = cerca(testo).risultati.any { it.voce.id == voce.id && it.legame != Legame.NELLA_FRASE }

    private fun trova(p: Pronta, q: Nome): Risultato? {
        val trovata = legame(p, q)
        val punti = (trovata?.second ?: 0.0) + p.punti
        if (q.intero in p.insegnate) return Risultato(p.voce, Legame.SCELTA, punti)
        val legame = trovata?.first ?: return null
        val prima = if (legame > Legame.NOME_INTERO) p.insegnate.filter { q.intero.startsWith(it) }.maxOfOrNull { it.length } else null
        // Fra due imparate vince quella con più lettere in comune.
        return if (prima != null) Risultato(p.voce, Legame.SCELTA_PRIMA, prima * 100.0 + punti) else Risultato(p.voce, legame, punti)
    }

    private fun legame(p: Pronta, q: Nome): Pair<Legame, Double>? {
        p.nomi.mapNotNull { perNome(it, q, p.diPersona) }.minWithOrNull(compareBy({ it.first }, { -it.second }))?.let {
            return if (p.daUnApp) maxOf(it.first, Legame.COMUNE) to it.second - 30 else it
        }
        p.comuni.mapNotNull { perParola(it, q) }.maxOrNull()?.let { return Legame.COMUNE to it }
        val bastano = q.attaccato.length >= 3
        if (bastano && p.nomi.any { nome -> nome.parole.any { q.attaccato in it } || nome.code.any { it.startsWith(q.attaccato) } }) return Legame.DENTRO to 20.0
        p.delModello.mapNotNull { (parola, peso) -> perParola(parola, q)?.plus(peso) }.maxOrNull()?.let { return Legame.MODELLO to it - 30 }
        return (Legame.FILO to 0.0).takeIf { bastano && p.testo.isNotEmpty() && q.parole.all { parola -> p.testo.any { it.startsWith(parola) } } }
    }

    private fun perNome(nome: Nome, q: Nome, diPersona: Boolean): Pair<Legame, Double>? {
        if (nome.intero == q.intero || nome.attaccato == q.attaccato) return Legame.NOME_INTERO to 100.0
        val intere = q.parole.all { it in nome.parole }
        val quale = nome.cominciano(q.parole)
        return when {
            quale == 0 || (quale > 0 && diPersona) -> Legame.INIZIO to if (intere) 75.0 else 60.0
            q.attaccato.length > 1 && nome.attaccato.startsWith(q.attaccato) -> Legame.INIZIO to 60.0
            quale > 0 -> Legame.INTERNA to if (intere) 50.0 else 40.0
            q.parole.size > 1 || q.intero.length < 2 -> null
            nome.pezzi.any { it.startsWith(q.intero) } -> Legame.INTERNA to 40.0
            nome.iniziali.startsWith(q.intero) -> Legame.INTERNA to 35.0
            else -> null
        }
    }

    private fun perParola(parola: Nome, q: Nome): Double? = when {
        parola.intero == q.intero || parola.attaccato == q.attaccato -> 45.0
        parola.cominciano(q.parole) >= 0 -> 30.0
        q.attaccato.length > 1 && parola.attaccato.startsWith(q.attaccato) -> 30.0
        else -> null
    }

    /** Le voci che rispondono solo perdonando un errore: poche, e mai al posto di un nome giusto. */
    private fun correggi(q: Nome, trovati: List<Risultato>, giusti: Int): List<Risultato> {
        if (q.parole.all { erroriAmmessi(it.length) == 0 } || (giusti > 0 && q.attaccato.length < 4)) return emptyList()
        val gia = trovati.filter { it.legame < Legame.MODELLO }.mapTo(HashSet()) { it.voce.id }
        val simili = pronte.mapNotNull { p ->
            if (p.voce.tipo == TipoDiVoce.FILO || p.voce.id in gia || p.voce.id in nascoste) return@mapNotNull null
            val nomi = p.nomi.mapNotNull { n -> n.correggendo(q.parole)?.let { it.errori to (it.dallInizio || p.diPersona) } }
            val migliore = (nomi + p.comuni.mapNotNull { n -> n.correggendo(q.parole)?.let { it.errori to false } }).minWithOrNull(compareBy({ it.first }, { !it.second }))
            migliore?.let { it to p }
        }
        val meno = if (giusti > 0) 1 else simili.minOfOrNull { it.first.first } ?: return correggiAggiunte(q, trovati)
        return simili.filter { it.first.first <= meno }
            .map { (come, p) -> Risultato(p.voce, if (come.second) Legame.CORRETTA else Legame.CORRETTA_DENTRO, 20.0 - come.first * 5 + p.punti) }
    }

    /** Le parole aggiunte dal modello, solo se nessun nome somiglia a ciò che si è scritto. */
    private fun correggiAggiunte(q: Nome, trovati: List<Risultato>): List<Risultato> {
        if (trovati.any { it.legame < Legame.FILO }) return emptyList()
        val simili = pronte.mapNotNull { p ->
            if (p.voce.id in nascoste) null
            else p.delModello.mapNotNull { (parola, peso) -> parola.correggendo(q.parole)?.let { it.errori to peso } }.minWithOrNull(compareBy({ it.first }, { -it.second }))?.let { it to p }
        }
        val meno = simili.minOfOrNull { it.first.first } ?: return emptyList()
        return simili.filter { it.first.first == meno }.map { (come, p) -> Risultato(p.voce, Legame.CORRETTA_MODELLO, come.second + p.punti) }
    }

    private fun nellaFrase(q: Nome): List<Risultato> {
        val cercate = q.parole.filter { it.length >= 4 && it !in VUOTE }
        if (q.parole.size < 2 || cercate.isEmpty()) return emptyList()
        // Qui la parola è finita: «mario» in una frase non è l'inizio di Marioni.
        fun somiglia(scritta: String, parola: String) =
            minOf(scritta.length, parola.length) >= LETTERE_PER_FIDARSI && abs(scritta.length - parola.length) <= 1 && erroriAllInizio(scritta, parola, 1) >= 0
        /** Quanto conta trovarla: una parola giusta batte la stessa trovata correggendo, o «chiama mamma» porterebbe a Chiara. */
        fun lettere(parola: String) = if (parola in q.parole) parola.length * 2 else if (cercate.any { somiglia(it, parola) }) parola.length else 0
        return pronte.mapNotNull { p ->
            if (p.voce.tipo == TipoDiVoce.FILO || p.voce.id in nascoste) return@mapNotNull null
            val lettere = (p.nomi + p.comuni.filter { it.parole.all(q.parole::contains) }).maxOfOrNull { nome ->
                val prese = nome.parole.filter { lettere(it) > 0 }
                // «Google» detto in una frase non nomina ogni app che comincia così, «cuffie» nomina le sue impostazioni.
                val bastano = when {
                    p.diPersona -> prese.isNotEmpty()
                    p.voce.tipo == TipoDiVoce.IMPOSTAZIONE -> nome.parole[0] in prese
                    else -> prese.size * 2 > nome.parole.size
                }
                if (bastano && prese.any { it.length >= 4 && it !in VUOTE }) prese.sumOf(::lettere) else 0
            } ?: 0
            // Una parola del modello c'è solo se c'è tutta, e i suoi punti stanno sotto quelli di qualunque nome.
            val delModello = p.delModello.filter { (parola, _) -> parola.parole.all(q.parole::contains) && parola.parole.any(cercate::contains) }.maxOfOrNull { it.second }
            val punti = if (lettere > 0) lettere * USO_MASSIMO else delModello ?: return@mapNotNull null
            Risultato(p.voce, Legame.NELLA_FRASE, punti + p.punti)
        }
    }

    private fun sicuro(q: Nome, testo: String, tutti: List<Risultato>): Boolean {
        val primo = tutti.first()
        // Prima di tutto: «mamma?» è una domanda anche per chi ha già aperto Mamma scrivendo «mamma».
        if ('?' in testo) return false
        if (primo.legame == Legame.SCELTA) return true
        if (primo.legame >= Legame.FILO) return false
        if (q.parole.size > 1 && q.parole[0] in DOMANDE && primo.legame != Legame.NOME_INTERO) return false
        if (primo.legame == Legame.SCELTA_PRIMA) return true
        // Una parola aggiunta non spegne un nome vero: conta solo contro le altre aggiunte.
        val altri = tutti.drop(1).filter { it.legame < if (primo.legame < Legame.MODELLO) Legame.MODELLO else Legame.FILO }
        if (primo.legame == Legame.CORRETTA || primo.legame == Legame.CORRETTA_DENTRO || primo.legame == Legame.CORRETTA_MODELLO) return altri.none { it.legame == primo.legame } && q.parole.maxOf { it.length } >= LETTERE_PER_FIDARSI
        if (altri.isEmpty()) return true
        // Un'app scritta per intero è quella, anche se «Google Maps» si usa di più di «Google». Di una persona no: «Giulia» può
        // essere una in rubrica senza cognome, e un'altra quella a cui si scrive.
        if (primo.legame == Legame.NOME_INTERO && !primo.voce.tipo.diPersona && altri.none { it.legame == Legame.NOME_INTERO }) return true
        // Due persone con lo stesso nome: l'uso non basta, un messaggio alla Giulia sbagliata non si riprende.
        if (primo.voce.tipo.diPersona && altri.any { it.legame == primo.legame && it.voce.tipo.diPersona && normalizza(it.voce.nome) == normalizza(primo.voce.nome) }) return false
        // Una imparata con meno lettere pesa come un nome che comincia così: i suoi punti contano le lettere, non la distanza.
        val secondo = altri.maxOf { if (it.legame == Legame.SCELTA_PRIMA) 80.0 else if (it.legame in Legame.CORRETTA..Legame.CORRETTA_DENTRO) 0.0 else it.punti }
        return primo.punti - secondo >= STACCO
    }

    private fun sembraUnNome(testo: String, q: Nome) = q.parole.size <= 3 && q.attaccato.length >= 2 && '?' !in testo && testo.any { it.isLetter() } && testo.none { it.isDigit() }

    private companion object {
        /** Una voce col peso pieno della sua fonte vale come una aperta quattro volte da poco. */
        const val PESO_IN_APERTURE = 4.0

        fun puntiDiUso(aperture: Double) = USO_MASSIMO * aperture / (aperture + 2)
    }
}
