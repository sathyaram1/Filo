package red.filo.app.aree.browser

import kotlinx.coroutines.launch
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu

// Ciò che si può fare con una pagina: la pressione lunga sulla barra e le parole scritte nella barra passano di qui.

/** [incolla]: nullo se non c'è niente di copiato. */
internal fun Pagina.menu(incolla: (() -> Unit)?): Menu {
    val com = come.value
    if (!eWeb(indirizzo)) {
        val senzaIndirizzo = "Questa pagina non ha un indirizzo: la scrive un sito che ne ha aperto la finestra. Non scrivere password".takeIf { com.diChiE.isNotEmpty() }
        return Menu(
            com.diChiE.ifEmpty { "Incognito" }, listOfNotNull(senzaIndirizzo, COSA_RESTA.takeIf { incognito }).joinToString("\n"),
            listOfNotNull(chiudiLIncognito().takeIf { incognito }, incolla?.let { VoceDiMenu("Incolla", it) }),
        )
    }
    val altro = VoceDiMenu("Altro") { schermo?.apriMenu(Menu(indirizzo, voci = altreVoci())) }
    return Menu(
        indirizzo, listOfNotNull(if (com.sicura) "La connessione è protetta" else NON_PROTETTA, COSA_RESTA.takeIf { incognito }).joinToString("\n"),
        primeVoci() + listOfNotNull(incolla?.let { VoceDiMenu("Incolla", it) }) + altro,
    )
}

private fun Pagina.chiudiLIncognito() = VoceDiMenu("Chiudi l'incognito") { schermo?.chiudiLIncognito() }

private fun Pagina.primeVoci(): List<VoceDiMenu> {
    val com = come.value
    return listOfNotNull(
        chiudiLIncognito().takeIf { incognito },
        VoceDiMenu("Avanti") { avanti() }.takeIf { com.avanti },
        VoceDiMenu("Cerca nella pagina") { schermo?.cercaQui() }.takeIf { com.errore == null },
        VoceDiMenu("Condividi") { pagine.condividi(indirizzo) },
        VoceDiMenu("Copia indirizzo") { pagine.copia(indirizzo, segreto = incognito) },
    )
}

private fun Pagina.altreVoci(): List<VoceDiMenu> {
    val ospite = ospiteDi(indirizzo)
    val passa = pagine.lasciaPassare(ospite, incognito)
    return listOfNotNull(
        VoceDiMenu("Ricarica") { ricarica() },
        VoceDiMenu("Apri in incognito") { pagine.apri(indirizzo, incognito = true) }.takeIf { !incognito && pagine.incognitoSiPuo },
        VoceDiMenu(if (passa) "Ferma la pubblicità qui" else "Lascia passare la pubblicità qui") { pagine.lasciaPassare(ospite, incognito, !passa); ricarica() }
            .takeIf { pagine.servizi.impostazioni.leggi(Browser.BLOCCA) },
        VoceDiMenu("Permessi di questo sito") { schermo?.apriMenu(permessi()) }.takeIf { !incognito },
        VoceDiMenu("Apri in un altro browser") { inUnAltro() },
        VoceDiMenu("Dimentica questo sito") { dimentica() }.takeIf { !incognito },
    )
}

/** Le stesse voci per chi scrive: «ricarica», «cerca nella pagina». */
internal fun Pagina.comandi(): List<VoceDiMenu> = if (!eWeb(indirizzo)) emptyList() else primeVoci() + altreVoci()

private fun Pagina.permessi(): Menu {
    val origine = origineDi(indirizzo)
    return Menu(
        "Permessi di ${sitoDi(indirizzo)}",
        voci = DelSito.entries.map { cosa ->
            val puo = pagine.siti.puo(origine, cosa)
            VoceDiMenu("${cosa.nome}: ${when (puo) { true -> "consentita"; false -> "non consentita"; null -> "chiede ogni volta" }}".perIlGenere(cosa)) {
                schermo?.apriMenu(
                    Menu(
                        "${cosa.nome} · ${sitoDi(indirizzo)}", cosa.serve,
                        listOf("Consenti" to true, "Non consentire" to false, "Chiedi ogni volta" to null).filter { it.second != puo }
                            .map { (testo, si) -> VoceDiMenu(testo) { pagine.siti.scrivi(origine, cosa, si) } },
                    ),
                )
            }
        },
    )
}

private fun String.perIlGenere(cosa: DelSito) = if (cosa == DelSito.MICROFONO) replace("consentita", "consentito") else this

/** Non si annulla: prima si chiede. */
private fun Pagina.dimentica() {
    ambito.launch {
        val sito = sitoDi(indirizzo)
        if (domanda("dimentica", "Dimentico accesso, dati e permessi di $sito? Non si può annullare", listOf("Dimentica", "No")) != 0) return@launch
        pagine.dimentica(indirizzo)
        ricarica()
        mostra(Avviso("dimenticato", Avviso.Ordine.AVVISO, "$sito dimenticato"))
    }
}

internal const val NON_PROTETTA = "La connessione non è protetta: chi sta sulla stessa rete può leggere ciò che scrivi qui"
internal const val COSA_RESTA = "Quando lo chiudi non resta niente: né nel filo, né nella ricerca, né gli accessi ai siti"
