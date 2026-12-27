package red.filo.app.comune

import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Costo

/** Se un'azione scelta dal modello parte, chiede o si ferma: il livello Normale di `src/shared/autonomia.js`. */
enum class Regola {
    FA,
    CHIEDE,

    /** Con scritto tutto: a chi, quale testo, quale data. */
    CHIEDE_PER_INTERO,
    MAI,
}

/**
 * Sta nel codice, e non nelle istruzioni, perché deve reggere anche quando una pagina ha ingannato il modello. [diAltriQui]:
 * un testo di altri è entrato con questa domanda. Lì chiede anche ciò che si disfa, perché un ordine scritto da altri non
 * deve far partire niente; nelle domande dopo no, o ogni timer dei tre giorni seguenti vorrebbe un sì.
 */
fun regola(costo: Costo, diAltriQui: Boolean, diAltri: Boolean): Regola = when (costo) {
    Costo.IN_CHAT -> Regola.FA
    Costo.SI_DISFA -> if (diAltriQui) Regola.CHIEDE_PER_INTERO else Regola.FA
    Costo.DURA, Costo.IRREVERSIBILE -> if (diAltri || diAltriQui) Regola.CHIEDE_PER_INTERO else Regola.CHIEDE
    Costo.TOGLIE_UN_FRENO -> if (diAltri || diAltriQui) Regola.MAI else Regola.CHIEDE
}

/** Millesimi di secondo: un sì che compare sotto il dito non è un sì. */
const val PRIMA_DEL_TOCCO = 700L

/** Un'azione che porta parole fuori dal telefono chiede anche per un testo di altri entrato con una domanda di prima. */
fun regola(azione: Azione, diAltriQui: Boolean, diAltri: Boolean): Regola =
    regola(azione.costo, diAltriQui || diAltri && azione.portaFuori, diAltri)
