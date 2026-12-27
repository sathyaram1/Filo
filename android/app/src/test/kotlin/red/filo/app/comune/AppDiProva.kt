package red.filo.app.comune

import red.filo.app.FiloApp

/** L'app di tutte le prove comuni (robolectric.properties). Chi ha bisogno di un'area se ne scrive una, come `ConAree`. */
class SenzaAree : FiloApp() {
    override val elenco = emptyList<Area>()
}

/**
 * La stessa area senza i suoi lavori in sottofondo, per chi ne vuole solo le schermate e le voci. Il telefono inventato non
 * regge chi lo legge mentre la prova ci installa un'app, e l'errore cadrebbe su una prova dopo.
 */
fun Area.senzaAvvio(): Area = object : Area by this { override fun avvia(servizi: Servizi) {} }
