package red.filo.app.aree.mani

import android.content.Context
import org.json.JSONObject
import red.filo.app.comune.Copertura
import red.filo.app.comune.archivio.RigaNotifica.Riservata
import red.filo.app.comune.lavoro.NomiCheSpostano

/** Cosa può fare Filo in un'app. */
enum class Scelta(val parola: String) { USA("Usala"), GUARDA("Solo guardarla"), MAI("Mai") }

/** [scelta] nulla: mai vista, si chiede. [fissa]: è «mai», e nessuno la cambia. [motivo]: perché, detto a chi legge. */
data class Giudizio(val scelta: Scelta?, val fissa: Boolean = false, val motivo: String? = null)

/** Il verbo che pesa di più dentro un nome, e com'è scritto sul tasto della conferma. */
enum class Verbo(val tasto: String) { PAGA("Paga"), CANCELLA("Cancella"), PUBBLICA("Pubblica"), MANDA("Manda"), CHIAMA("Chiama") }

/**
 * Le regole di sicurezza: le app chiuse, le parole che pesano, i campi segreti. Decide il codice e non il modello, perché
 * devono reggere anche quando una schermata lo ha ingannato (filo_design.txt § CHI DECIDE).
 */
class Regole internal constructor(json: JSONObject, private val copertura: Copertura, private val spostano: NomiCheSpostano) {
    private enum class Gruppo(val motivo: String, val fisso: Boolean = true) {
        PASSWORD("Tiene password e codici"),
        SICUREZZA("Comanda la sicurezza e i permessi del telefono"),
        INSTALLAZIONE("Installa le app"),
        INCONTRI("È un'app di incontri", fisso = false),
        TELEFONO("", fisso = false),
    }

    private class Elenco(val app: List<String>, val pezzi: Parole)

    private val gruppi = Gruppo.entries.associateWith { g -> json.getJSONObject("app").getJSONObject(g.name).let { Elenco(it.testi("app"), Parole(it.testi("pezzi"))) } }
    private val verbi = json.getJSONObject("verbi").let { v -> Verbo.entries.associateWith { Parole(v.testi(it.name)) } }
    private val soloEtichetta = Parole(json.testi("soloEtichetta"))
    private val innocue = json.testi("innocue")
    private val rinunce = json.testi("rinunce").toSet()
    private val negazioni = json.testi("negazioni")
    private val assensi = json.testi("assensi").toSet()
    private val prosegue = json.testi("prosegue").toSet()
    private val disdette = json.testi("disdette").toSet()
    private val premesse = json.testi("premesse").toSet()
    private val vietate = Parole(json.testi("mai"))
    private val impegni = Parole(json.testi("impegni"))
    private val guarda = Parole(json.testi("guarda"))
    private val siSposta = json.testi("siSposta").toSet()
    private val risposte = Parole(json.testi("risposte"))
    private val ricerca = Parole(json.testi("ricerca"))
    private val staPer = Parole(json.testi("staPer"))
    private val campi = json.getJSONObject("campi").let { c -> Segreto.entries.associateWith { Parole(c.testi(it.name)) } }
    private val nomiOrdine = json.getJSONObject("ordine").testi("nomi").toSet()
    private val verbiOrdine = json.getJSONObject("ordine").testi("verbi").toSet()
    private val destinatario = json.testi("destinatario").toSet()
    private val messaggio = Parole(json.testi("messaggio"))
    private val titolo = Parole(json.testi("titolo"))
    private val totale = Parole(json.testi("totale"))
    private val indirizzo = json.testi("indirizzo").toSet()

    /** L'app si riconosce da [pacchetto], che è quello vero: il nome mostrato se lo sceglie lei, e può solo chiuderla. */
    fun giudica(pacchetto: String, nome: String?, filo: String, lavoro: Boolean, scelte: Map<String, Scelta>, altreFisse: Set<String> = emptySet()): Giudizio {
        if (pacchetto == filo) return Giudizio(Scelta.MAI, true, "È Filo stesso")
        val gruppo = gruppo(pacchetto, nome)
        val riservata = copertura.riservata(pacchetto, nome, emptyList(), emptyList(), messaggi = false)
        when {
            pacchetto in altreFisse -> return Giudizio(Scelta.MAI, true, Gruppo.SICUREZZA.motivo)
            gruppo?.fisso == true -> return Giudizio(Scelta.MAI, true, gruppo.motivo)
            riservata == Riservata.BANCA -> return Giudizio(Scelta.MAI, true, "È una banca")
            riservata == Riservata.PAGAMENTI -> return Giudizio(Scelta.MAI, true, "Serve a pagare")
        }
        val motivo = when {
            lavoro -> "La gestisce la tua azienda"
            riservata == Riservata.SALUTE -> "È un'app di salute"
            else -> gruppo?.motivo?.ifEmpty { null }
        }
        return Giudizio(scelte[pacchetto] ?: Scelta.MAI.takeIf { motivo != null }, motivo = motivo)
    }

    private fun gruppo(pacchetto: String, nome: String?) = Gruppo.entries.find { g ->
        val elenco = gruppi.getValue(g)
        elenco.app.any { pacchetto == it || pacchetto.startsWith("$it.") } || nome != null && parole(nome) in elenco.pezzi
    }

    /** Lì ogni tocco può far partire una telefonata. */
    fun telefona(pacchetto: String) = gruppo(pacchetto, null) == Gruppo.TELEFONO

    /** Il sito aperto in un browser vale quanto l'app: quello di una banca è una banca. [id]: di quale elemento è il testo. */
    fun sitoVietato(id: String?, testo: String?): Boolean {
        if (id == null || testo == null || id.substringAfter(":id/").lowercase() !in indirizzo) return false
        val sito = testo.trim().lowercase().substringAfter("://").substringBefore('/').substringBefore('?').removePrefix("www.")
        if ('.' !in sito || ' ' in sito) return false
        val pezzi = sito.split('.').dropLast(1)
        return (listOf(sito) + pezzi).any { copertura.riservata(it, it, emptyList(), emptyList(), messaggi = false) in setOf(Riservata.BANCA, Riservata.PAGAMENTI) }
    }

    /** [etichetta]: è il nome di ciò che si tocca, e lì contano anche le parole che dentro una frase vogliono dire altro. */
    fun verbo(testo: String?, etichetta: Boolean): Verbo? {
        var t = parole(testo ?: return null)
        if (etichetta && spostano.toglieFiltri(testo)) return null
        for (f in innocue) t = t.replace(" $f ", "  ")
        val ambigue = if (etichetta) emptySet() else soloEtichetta.voci
        return if (disdice(t, ambigue)) Verbo.CANCELLA else pesante(t, ambigue)
    }

    /** L'identificativo di un pulsante: «cancel_button» è una rinuncia, non una disdetta. */
    fun verboDellId(id: String?): Verbo? = id?.let { pesante(parole(it), soloEtichetta.voci) }

    private fun pesante(t: String, ambigue: Set<String>) = Verbo.entries.find { v -> verbi.getValue(v).trova(t, ambigue) } ?: Verbo.PAGA.takeIf { ordineConcluso(t) }

    /** «Annulla abbonamento», «Vuoi eliminare l'acquisto?»: conta il verbo che comincia, non la cosa di cui parla. */
    fun disdice(frase: String?): Boolean = frase != null && disdice(parole(frase), soloEtichetta.voci)

    private fun disdice(testo: String, ambigue: Set<String>): Boolean {
        val p = testo.trim().split(' ').dropWhile { it in premesse }
        return p.size > 1 && p[0] in disdette || verbi.getValue(Verbo.CANCELLA).comincia(p.joinToString(" ", " ", " "), ambigue)
    }

    /** «Procedi con l'ordine», «place this order»: un nome vicino a un verbo che conclude, in qualunque giro di frase. */
    private fun ordineConcluso(testo: String): Boolean {
        val p = testo.trim().split(' ')
        return p.withIndex().any { (i, w) -> w in nomiOrdine && p.subList(maxOf(0, i - VICINE), minOf(p.size, i + VICINE + 1)).any(verbiOrdine::contains) }
    }

    fun rinuncia(nome: String?): Boolean = parole(nome ?: return false).let { p -> p.trim() in rinunce || negazioni.any { p.startsWith(" $it ") } }

    /** «OK», «Sì», «Conferma»: da soli non dicono cosa fanno. */
    fun assenso(nome: String?): Boolean = nome != null && parole(nome).trim() in assensi

    /**
     * «Avvia», «Salva»: comincia o cambia qualcosa che resta. In una frase lunga è un contenuto, non un comando, e in «15 set» o
     * «Applica filtri» la parola è un'altra cosa.
     */
    fun impegna(nome: String?): Boolean = nome != null && parole(nome).let { p ->
        val quante = p.trim().split(' ').size
        p in impegni && quante <= COMANDO && !(quante > 1 && (spostano.intera(nome) || spostano.misura(nome)))
    }

    /** «Mappa», «Cerca», «12 marzo»: di sicuro guarda o si sposta. L'elenco di ciò che impegna non finirebbe mai. */
    fun siSposta(nome: String?): Boolean {
        val p = parole(nome ?: return false)
        if (Lettura.IMPORTO.containsMatchIn(nome)) return false
        if (p.trim() in siSposta || spostano.intera(nome) || spostano.misura(nome) || spostano.guarda(nome) || spostano.toglieFiltri(nome)) return true
        return guarda.comincia(p, emptySet()) && nome.none { it in "&+" } && p.trim().split(' ').none { it in INSIEME }
    }

    /** «Solo andata»: dice dove porta, senza essere una quantità, «tutti» o un verbo. */
    fun eUnPosto(nome: String?): Boolean = nome != null && spostano.intera(nome)

    /** «Avanti», «Scegli data»: passa solo dove non sta per succedere niente. */
    fun avanti(nome: String?): Boolean = nome != null && spostano.avanti(nome)

    /** «8:00», «No», «Stasera»: sotto un messaggio può essere una risposta pronta, che toccata parte. */
    fun risponde(nome: String?): Boolean = nome != null && (spostano.misura(nome) || risposte.comincia(parole(nome), emptySet()))

    /** «8:00» non ha lettere, ma è un nome. */
    fun eUnOra(nome: String?): Boolean = nome != null && ORA.matches(nome.trim())

    fun prosegue(nome: String?): Boolean = nome != null && parole(nome).trim() in prosegue
    /** «Dove vuoi andare?» chiede di compilare, non annuncia niente. */
    fun staPer(testo: String?): Boolean = testo != null && parole(testo).replace(DOMANDA, " ") in staPer

    /** Il suo significato sta in ciò che ha sopra. */
    fun rimanda(nome: String?): Boolean = assenso(nome) || prosegue(nome)

    /** Chiudere un account, svuotare un cestino, togliere un accesso, un controllo «non sono un robot»: Filo non li tocca. */
    fun vietato(testo: String?): Boolean = testo != null && parole(testo) in vietate

    /** Le parole che nominano una password sono anche quelle delle notifiche: «frase di recupero», «chiave privata». */
    fun segreto(testo: String?): Segreto? {
        val t = parole(testo ?: return null)
        return if (copertura.nominaPassword(testo) || copertura.nominaPassword(t)) Segreto.PASSWORD else Segreto.entries.find { t in campi.getValue(it) }
    }

    fun eDestinatario(nome: String?): Boolean = nome != null && parole(nome).trim() in destinatario
    fun eMessaggio(nome: String?): Boolean = nome != null && parole(nome) in messaggio
    fun eRicerca(nome: String?): Boolean = nome != null && parole(nome) in ricerca
    fun eTitolo(id: String?): Boolean = id != null && parole(id) in titolo
    fun eTotale(testo: String?): Boolean = testo != null && parole(testo) in totale

    companion object {
        /** Quante parole possono stare fra «procedi» e «ordine». */
        private const val VICINE = 5

        /** Le parole che può avere un comando. */
        private const val COMANDO = 4

        /** «Vedi e accetta» fa due cose. */
        private val INSIEME = setOf("e", "ed", "and", "und", "et", "y")
        private val DOMANDA = Regex(" (dove|quando|quale|quali|quanti|quante|where|when|which) (vuoi|do you want) ")
        private val ORA =Regex("\\d{1,2}[:.]\\d{2}([\\s–-]+\\d{1,2}[:.]\\d{2})?")

        fun da(contesto: Context, copertura: Copertura = Copertura.da(contesto)) =
            Regole(JSONObject(contesto.assets.open("mani/regole.json").bufferedReader().use { it.readText() }), copertura, NomiCheSpostano.da(contesto))

        private fun JSONObject.testi(nome: String): List<String> = getJSONArray(nome).let { a -> List(a.length()) { a.getString(it) } }

        private val ATTACCATE = Regex("(?<=\\p{Ll})(?=\\p{Lu})")
        private val NON_PAROLE = Regex("[^\\p{L}\\p{N}]+")

        /** « scrivi l importo »: minuscole, senza accenti né segni, con uno spazio ai capi. «btnSendAll» sono tre parole. */
        internal fun parole(testo: String): String =
            Copertura.piatto(Copertura.pulito(testo).replace(ATTACCATE, " ")).split(NON_PAROLE).filter { it.isNotEmpty() }.joinToString(" ", " ", " ")
    }

    private class Parole(voci: List<String>) {
        val voci = voci.toSet()
        private val conSpazi = voci.map { it to " ${parole(it).trim()} " }

        fun trova(testo: String, tranne: Set<String> = emptySet()) = conSpazi.any { (voce, cercata) -> voce !in tranne && cercata in testo }
        fun comincia(testo: String, tranne: Set<String>) = conSpazi.any { (voce, cercata) -> voce !in tranne && testo.startsWith(cercata) }
        operator fun contains(testo: String) = trova(testo)
    }
}
