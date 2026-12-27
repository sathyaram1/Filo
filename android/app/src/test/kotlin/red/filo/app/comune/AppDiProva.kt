package red.filo.app.comune

import red.filo.app.FiloApp

/** L'app di tutte le prove comuni (robolectric.properties). Chi ha bisogno di un'area se ne scrive una, come `ConAree`. */
class SenzaAree : FiloApp() {
    override val elenco = emptyList<Area>()
}
