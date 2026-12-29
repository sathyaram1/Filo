package red.filo.app.aree.filtro

import red.filo.app.comune.archivio.RigaFonte
import red.filo.app.comune.archivio.RigaFonte.Genere
import red.filo.app.comune.archivio.RigaFonte.Regola
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.normalizza

// Da dove viene una notifica, e cosa se ne è già deciso. È la regola del suono: sta nel codice, e il modello non la tocca.

data class Fonte(val genere: Genere, val pacchetto: String, val app: String?, val nome: String) {
    /** Il nome di un'app può mancare o cambiare: di lei basta il pacchetto. */
    val chiave get() = "$genere $pacchetto" + if (genere == Genere.APP) "" else " ${normalizza(nome)}"
    fun riga() = RigaFonte(chiave = chiave, genere = genere, pacchetto = pacchetto, app = app, nome = nome)
}

private val RigaNotifica.persona get() = mittente?.ifBlank { null } ?: conversazione?.ifBlank { null }

/** Tutte quelle a cui la notifica appartiene, dalla più stretta. */
fun fontiDi(riga: RigaNotifica): List<Fonte> = listOfNotNull(
    riga.persona?.let { Genere.PERSONA to it },
    riga.conversazione?.ifBlank { null }?.let { Genere.CHAT to it },
    riga.canale?.ifBlank { null }?.let { Genere.CANALE to it },
    Genere.APP to (riga.app ?: riga.pacchetto),
).map { (genere, nome) -> Fonte(genere, riga.pacchetto, riga.app, nome) }

/**
 * Quella a cui Filo toglie il suono da sé: la chat, chi scrive una mail, il tipo di notifica di un'app. Chi scrive per la
 * prima volta in una casella già zittita è una fonte nuova, e suona.
 */
fun fonteDaZittire(riga: RigaNotifica): Fonte = fontiDi(riga).let { tutte ->
    val genere = if (riga.conversazione.isNullOrBlank() && riga.mittente != null) Genere.PERSONA else Genere.CHAT
    tutte.find { it.genere == genere } ?: tutte.first()
}

sealed interface Stato {
    /** Suona, e nessuno la giudica: il testo non esce. */
    data class Passa(val perche: String?) : Stato

    /** L'ha detto l'utente: non suona, e nessuno la giudica. */
    data class Muta(val fonte: RigaFonte) : Stato

    /** [zittita]: Filo le ha già tolto il suono. [condizione]: quella dell'utente. [siZittisce]: se Filo può togliere il suono alla fonte da sé. */
    data class Giudica(val zittita: Boolean, val condizione: String?, val siZittisce: Boolean) : Stato

    /** Se il suono si può fermare: solo per una decisione già presa prima che la notifica arrivasse. */
    val trattiene get() = this is Muta || this is Giudica && (zittita || condizione != null)
}

const val PERCHE_COPERTA = "Banche, salute e codici suonano sempre, e il testo resta sul telefono"

class Regole(private val fonti: List<RigaFonte>) {
    fun stato(riga: RigaNotifica, adesso: Long): Stato {
        if (riga.riservata != null || riga.coperta) return Stato.Passa(PERCHE_COPERTA)
        val sue = fontiDi(riga)
        val chiavi = sue.map { it.chiave }
        val attive = fonti.filter { it.regola != null && (it.scade == null || it.scade > adesso) && it.riguarda(riga, chiavi) }
            // Fra due uguali quella della stessa app: la stessa persona può scrivere da due.
            .sortedWith(compareBy({ it.genere }, { it.pacchetto != riga.pacchetto }))
        attive.find { it.regola == Regola.FUORI }?.let { return Stato.Passa("Hai chiesto di non mandare fuori ciò che viene da ${it.nome}: suona sempre") }
        val vince = attive.firstOrNull()
        return when (vince?.regola) {
            Regola.SEMPRE -> Stato.Passa("Hai detto che ${vince.nome} suona sempre")
            Regola.MAI -> Stato.Muta(vince)
            Regola.SE -> Stato.Giudica(zittita = false, vince.parole, siZittisce = false)
            else -> {
                val zittita = fonti.any { it.chiave in chiavi && it.zittitaIl != null }
                Stato.Giudica(zittita = zittita && vince?.regola != Regola.RIMESSA, null, siZittisce = vince == null && !zittita)
            }
        }
    }

    /**
     * Ciò che fa suonare vale per quella persona da qualunque app scriva, e basta una parte del nome. Ciò che toglie il suono
     * solo per la fonte esatta: un omonimo non deve tacere.
     */
    private fun RigaFonte.riguarda(riga: RigaNotifica, chiavi: List<String>): Boolean {
        if (chiave in chiavi) return true
        if (genere != Genere.PERSONA || regola != Regola.SEMPRE && regola != Regola.FUORI) return false
        val lui = normalizza(nome).split(" ")
        return listOfNotNull(riga.mittente, riga.conversazione).any { chi -> normalizza(chi).split(" ").containsAll(lui) }
    }
}
