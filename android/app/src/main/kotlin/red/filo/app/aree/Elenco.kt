package red.filo.app.aree

import red.filo.app.aree.aggiornamenti.Aggiornamenti
import red.filo.app.aree.ascolto.Ascolto
import red.filo.app.aree.azioni.Azioni
import red.filo.app.aree.browser.Browser
import red.filo.app.aree.browserazioni.BrowserAzioni
import red.filo.app.aree.casa.Casa
import red.filo.app.aree.chiedi.Chiedi
import red.filo.app.aree.condividere.Condividere
import red.filo.app.aree.dati.Dati
import red.filo.app.aree.diventarecasa.DiventareCasa
import red.filo.app.aree.file.File
import red.filo.app.aree.filo.IlFilo
import red.filo.app.aree.filtro.Filtro
import red.filo.app.aree.impegni.Impegni
import red.filo.app.aree.ingresso.Ingresso
import red.filo.app.aree.perte.PerTe
import red.filo.app.aree.qr.Qr
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.aree.riflessione.Riflessione
import red.filo.app.aree.riquadro.Riquadro
import red.filo.app.aree.sopraleapp.SopraLeApp
import red.filo.app.aree.voce.Voce
import red.filo.app.comune.Area

/** L'elenco unico delle aree. Si tocca solo per aggiungerne o toglierne una: ognuna si riempie nella sua cartella. SEPARABILI: patterns/android-aree-e-contratti.md. */
val AREE: List<Area> = listOf(
    Casa,
    DiventareCasa,
    Ingresso,
    Ricerca,
    IlFilo,
    Chiedi,
    Azioni,
    Ascolto,
    Condividere,
    Dati,
    Filtro,
    PerTe,
    Impegni,
    Voce,
    Browser,
    BrowserAzioni,
    Riflessione,
    File,
    SopraLeApp,
    Riquadro,
    Qr,
    Aggiornamenti,
) + SEPARABILI
