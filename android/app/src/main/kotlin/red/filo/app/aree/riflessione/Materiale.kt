package red.filo.app.aree.riflessione

import kotlinx.coroutines.flow.first
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaImparata
import red.filo.app.comune.archivio.RigaRiletta
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.archivio.RigaScelta.Dove
import red.filo.app.comune.archivio.RigaScelta.Gesto
import red.filo.app.comune.archivio.RigaUso
import red.filo.app.comune.archivio.aperte
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Correzione
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.comune.contratti.idDellaVoce
import red.filo.app.comune.normalizza
import red.filo.app.comune.pulito
import red.filo.app.comune.usoVisibile

/**
 * Un pezzo di notte: si rilegge tutto o niente. Il modello vede [testo] e risponde coi codici che ci trova: un codice che
 * non c'è non porta da nessuna parte.
 */
internal class Lavoro(
    val argomento: Argomento,
    val fonte: Fonte,
    val testo: String,
    /** Quante cose si rileggono. */
    val quante: Int,
    /** Cosa segnare come riletto. */
    val rilette: List<RigaRiletta>,
    /** Le voci a cui si può insegnare una parola. Di un'app da preparare la parola non viene da una ricerca. */
    val voci: Map<String, VoceDiRicerca> = emptyMap(),
    val cercate: Map<String, Cercata> = emptyMap(),
    val correzioni: Map<String, Correzione> = emptyMap(),
) {
    /** Il segno di una risposta andata male, con l'ora; a zero, l'ultima è andata bene. */
    fun andataMale(quando: Long) = RigaRiletta(argomento.nome, "andata_male:$fonte", quando)
}

/** [porta]: i codici a cui può portare: ogni app, e di tutto il resto solo ciò che si è aperto dopo questa ricerca. */
internal class Cercata(val frase: String, val porta: Set<String>)

/** Cosa si è aperto subito dopo una ricerca: dai risultati, chiedendolo a Filo, o a mano sul telefono. */
private class Aperte(voci: List<VoceDiRicerca>, app: List<VoceDiRicerca>, ricerca: List<RigaScelta>, azioni: List<RigaScelta>, private val uso: List<RigaUso>) {
    // Come lo chiamano la ricerca, e poi le azioni. Il filo non ha un nome da insegnare.
    private val perCosa = voci.filter { it.tipo != TipoDiVoce.FILO }.associateBy { it.id } +
        voci.filter { it.tipo == TipoDiVoce.PERSONA }.associateBy { RigaScelta.persona(it.chiave) } + app.associateBy { RigaScelta.app(it.chiave) }
    private val perUso = app.associateBy { (it.apri as Apertura.App).chiaveUso }
    private val scelte = listOf(ricerca.aperte(), azioni.aperte().filter { it.cosa in perCosa })

    /** Quelle da cui si è tornati indietro: anche l'uso del telefono le ha viste aprirsi. */
    private val perSbaglio = (ricerca + azioni).filter { it.scelta == Gesto.APERTA } - scelte.flatten().toSet()

    fun subito(dopo: RigaScelta): List<VoceDiRicerca> {
        val poi = dopo.quando..dopo.quando + SUBITO_DOPO
        val sbagliate = perSbaglio.filter { it.quando in poi }.mapNotNull { perCosa[it.cosa] }
        val usata = uso.firstOrNull { it.quando in poi && perUso[it.pacchetto] !in sbagliate }?.let { perUso[it.pacchetto] }
        return scelte.mapNotNull { quali -> quali.firstOrNull { it.quando in poi }?.let { perCosa[it.cosa] } } + listOfNotNull(usata)
    }

    private companion object {
        const val SUBITO_DOPO = 3 * 60_000L
    }
}

internal class Materiale(private val servizi: Servizi, private val adesso: () -> Long) {
    /** Il prossimo pezzo di [argomento], o nullo se non resta niente. */
    suspend fun prossimo(argomento: Argomento): Lavoro? = argomento.fonti.firstNotNullOfOrNull { fonte ->
        when (fonte) {
            Fonte.RICERCHE -> ricerche(argomento)
            Fonte.APP -> app(argomento)
            Fonte.CORREZIONI -> correzioni(argomento)
        }
    }

    private suspend fun rilette(argomento: Argomento) = servizi.archivio.riflessione().rilette(argomento.nome).associate { it.cosa to it.fino }

    private suspend fun annullate(argomento: Argomento) =
        servizi.archivio.riflessione().imparate().first().filter { it.annullata && it.argomento == argomento.nome }

    private suspend fun scelte() = servizi.archivio.scelte().di(Dove.RICERCA).first()

    /** Le voci che si possono insegnare: non quelle che l'utente non vuole più vedere. */
    private suspend fun voci(scelte: List<RigaScelta>): List<VoceDiRicerca> {
        val escluse = scelte.filter { it.scelta == Gesto.ESCLUSA }.mapTo(HashSet()) { it.cosa }
        return servizi.ricerca.leggi().filter { it.id !in escluse && it.nome.isNotBlank() }
    }

    private suspend fun ricerche(argomento: Argomento): Lavoro? {
        val fino = rilette(argomento)[RICERCHE] ?: 0
        val scelte = scelte()
        val voci = voci(scelte)
        val aVuoto = LinkedHashMap<String, MutableList<RigaScelta>>()
        var ultima = fino
        for (s in scelte) {
            val frase = s.frase?.pulito().orEmpty()
            if (s.quando <= fino || (s.scelta != Gesto.CHIESTA && s.scelta != Gesto.ABBANDONATA)) continue
            val come = normalizza(frase)
            // Oltre è un discorso, non una parola con cui si cerca. Una che adesso trova per nome, o per scelta dell'utente, non serve più.
            if (come.isEmpty() || frase.length > FRASE || voci.any { v -> v.parole.any { it.origine != Origine.MODELLO && normalizza(it.testo) == come } }) continue
            if (come !in aVuoto && aVuoto.size == PER_VOLTA) break
            aVuoto.getOrPut(come) { mutableListOf() } += s
            ultima = s.quando
        }
        if (aVuoto.isEmpty()) return null
        val app = voci.filter { it.apri is Apertura.App && it.tipo == TipoDiVoce.APP }
        val aperteDopo = Aperte(voci, app, scelte, servizi.archivio.scelte().di(Dove.AZIONI).first(), servizi.usoVisibile(aVuoto.values.minOf { it.first().quando }))
        val aperte = aVuoto.mapValues { (_, volte) -> volte.flatMap(aperteDopo::subito).distinctBy { it.id } }
        // La rubrica non esce: oltre alle app c'è solo ciò che si è aperto dopo una di queste ricerche.
        val altre = aperte.values.flatten().filter { it !in app }.distinctBy { it.id }
        val codiciApp = app.withIndex().associate { "a${it.index + 1}" to it.value }
        val codiciAltre = altre.withIndex().associate { "p${it.index + 1}" to it.value }
        val codici = codiciApp + codiciAltre
        val codiceDi = codici.entries.associate { it.value.id to it.key }
        val cercate = aVuoto.entries.withIndex().associate { (i, voce) ->
            "r${i + 1}" to Cercata(voce.value.last().frase!!.pulito(), codiciApp.keys + aperte.getValue(voce.key).mapNotNull { codiceDi[it.id] })
        }
        val righe = buildList {
            add("App del telefono:")
            codiciApp.forEach { (codice, voce) -> add("$codice ${voce.presentata()}") }
            if (altre.isNotEmpty()) add("\nPersone, impostazioni e altro che ha aperto, o fatto aprire a Filo, dopo una di queste ricerche:")
            codiciAltre.forEach { (codice, voce) -> add("$codice ${if (voce.tipo == TipoDiVoce.PERSONA || voce.tipo == TipoDiVoce.CHAT) voce.nome.pulito() else voce.presentata()}") }
            add("\nRicerche che non hanno portato a niente:")
            for ((codice, volte) in cercate.keys.zip(aVuoto.entries)) {
                val (come, righe) = volte
                add("$codice «${cercate.getValue(codice).frase}»" + (if (righe.any { it.scelta == Gesto.CHIESTA }) ", poi l'ha chiesta a Filo" else ", poi ha lasciato stare"))
                aperte.getValue(come).mapNotNull { codiceDi[it.id] }.ifEmpty { null }?.let { add("  subito dopo ha aperto ${it.joinToString()}") }
                codici.mapNotNull { (di, v) -> v.imparata(come)?.let { "$di (sicurezza ${it.peso})" } }.ifEmpty { null }?.let { add("  già imparata per ${it.joinToString()}") }
            }
            aggiungiAnnullate(annullate(argomento).filter { normalizza(it.testo) in aVuoto }, codiceDi)
        }
        return Lavoro(argomento, Fonte.RICERCHE, righe.joinToString("\n"), cercate.size, listOf(RigaRiletta(argomento.nome, RICERCHE, ultima)), codici, cercate)
    }

    private suspend fun app(argomento: Argomento): Lavoro? {
        val fatte = rilette(argomento)
        val nuove = voci(scelte()).filter { it.apri is Apertura.App && it.tipo == TipoDiVoce.APP && "$APP${it.chiave}" !in fatte }.take(APP_PER_VOLTA)
        if (nuove.isEmpty()) return null
        val codici = nuove.withIndex().associate { "a${it.index + 1}" to it.value }
        val righe = buildList {
            add("App da preparare:")
            codici.forEach { (codice, voce) -> add("$codice ${voce.presentata()}") }
            aggiungiAnnullate(annullate(argomento), codici.entries.associate { it.value.id to it.key })
        }
        return Lavoro(argomento, Fonte.APP, righe.joinToString("\n"), nuove.size, nuove.map { RigaRiletta(argomento.nome, "$APP${it.chiave}", adesso()) }, codici)
    }

    private suspend fun correzioni(argomento: Argomento): Lavoro? {
        val fatte = rilette(argomento)
        val nuove = servizi.aree.correzioni?.daRileggere().orEmpty().filter { "$CORREZIONE${it.chiave}" !in fatte }.take(PER_VOLTA)
        if (nuove.isEmpty()) return null
        val codici = nuove.withIndex().associate { "c${it.index + 1}" to it.value }
        val preferenze = servizi.archivio.riflessione().imparate().first().filter { it.suona != null }
        val righe = buildList {
            add("Notifiche corrette:")
            codici.forEach { (codice, c) -> add("$codice ${c.dove.pulito()}: «${c.testo.pulito().inBreve(TESTO)}» ${if (c.suona) "doveva suonare" else "non doveva suonare"}") }
            preferenze.filter { !it.annullata }.ifEmpty { null }?.let { add("\nPreferenze che ci sono già:"); it.forEach { p -> add(p.testo) } }
            preferenze.filter { it.annullata }.ifEmpty { null }?.let { add("\nAnnullate dalla persona, da non proporre più:"); it.forEach { p -> add(p.testo) } }
        }
        return Lavoro(argomento, Fonte.CORREZIONI, righe.joinToString("\n"), nuove.size, nuove.map { RigaRiletta(argomento.nome, "$CORREZIONE${it.chiave}", adesso()) }, correzioni = codici)
    }

    private fun MutableList<String>.aggiungiAnnullate(annullate: List<RigaImparata>, codici: Map<String, String>) {
        val sue = annullate.mapNotNull { a -> codici[idDellaVoce(a.fonte, a.chiave)]?.let { "«${a.testo}» per $it" } }
        if (sue.isNotEmpty()) { add("\nAnnullate dalla persona, da non proporre più:"); addAll(sue) }
    }

    companion object {
        /** Il segno fin dove si sono rilette le ricerche; per le altre cose ce n'è uno ciascuna. */
        private const val RICERCHE = "ricerche"
        private const val APP = "app:"
        private const val CORREZIONE = "correzione:"

        const val PER_VOLTA = 40

        /** Meno delle ricerche: qui la risposta è lunga, e deve starci anche quando il tetto di spesa la vuole corta. */
        const val APP_PER_VOLTA = 30
        private const val FRASE = 200
        private const val TESTO = 600
    }
}

internal fun VoceDiRicerca.imparata(parola: String): Parola? = parole.find { it.origine == Origine.MODELLO && normalizza(it.testo) == normalizza(parola) }

private fun VoceDiRicerca.presentata() = listOfNotNull(nome.pulito(), sottotitolo?.pulito()?.ifEmpty { null }, (apri as? Apertura.App)?.pacchetto?.let { "($it)" }).joinToString(" ")

/** Tagliato si vede che è tagliato. */
internal fun String.inBreve(lettere: Int) = if (length <= lettere) this else take(lettere - 1).trimEnd() + "…"
