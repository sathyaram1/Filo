package red.filo.app.aree.filtro

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.platform.LocalContext
import com.android.tools.screenshot.PreviewTest
import red.filo.app.Aspetti
import red.filo.app.AspettiInteri
import red.filo.app.Foglio
import red.filo.app.comune.archivio.RigaFonte
import red.filo.app.comune.archivio.RigaFonte.Genere
import red.filo.app.comune.archivio.RigaFonte.Regola
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Decisione
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Seguito
import red.filo.app.finti.AreaDelRegistro
import red.filo.app.finti.ServiziFinti

@Composable
private fun Pagina(contenuto: @Composable (ServiziFinti) -> Unit) {
    val contesto = LocalContext.current
    val servizi = remember { ServiziFinti(contesto, listOf(AreaDelRegistro(), Filtro)) }
    AmbienteFilo(servizi.bozza) { contenuto(servizi) }
}

private fun riga(id: Long, app: String, testo: String, chat: String? = null, chi: String? = null, titolo: String? = null) =
    RigaNotifica(id = id, chiave = "$id", pacchetto = app, app = app, canale = "Messaggi", conversazione = chat, mittente = chi, titolo = titolo, testo = testo, coperta = false, quando = 1_772_000_000_000 + id * 3_000_000, giorno = "2026-03-11", suonata = true)

private val Righe = listOf(
    riga(1, "Chat Finta", "ahah", "Calcetto", "Marco Finto"),
    riga(2, "Supermercato Finto", "Solo oggi, tre per due su tutta la pasta e su molti altri prodotti scelti per te nel tuo punto vendita", titolo = "Sconti del weekend"),
    riga(3, "Chat Finta", "Nina ci sei giovedì?", "Calcetto", "Luca Finto"),
    riga(4, "Corriere Finto", "Arriva domani fra le 9 e le 13", titolo = "Il tuo pacco"),
    riga(5, "Chat Finta", "che gol", "Calcetto", "Ivo Finto"),
)
private val Esiti = mapOf(1L to Esito.SUONA, 2L to Esito.DA_PARTE, 3L to Esito.SUONA, 4L to Esito.SENZA_SUONO, 5L to Esito.DA_PARTE).mapValues { Decisione(it.value, "sono solo saluti") }

@PreviewTest
@AspettiInteri
@Composable
fun PrimaDiAccendere() = Pagina { servizi ->
    Column {
        RigaDiTesto(Filtro.TITOLO, alTocco = null)
        FraseDiConsenso(servizi, 87, "circa 0,45 $ al mese")
    }
}

@PreviewTest
@AspettiInteri
@Composable
fun CosaAvreiFattoIeri() = Pagina { ElencoGuardato(it, Guarda.Vista("2026-03-11", 5, 5, Esiti), Righe) }

@PreviewTest
@Aspetti
@Composable
fun MentreGuardaESeNonCiRiesce() = Foglio {
    val contesto = LocalContext.current
    val servizi = remember { ServiziFinti(contesto, listOf(AreaDelRegistro(), Filtro)) }
    Column {
        Column { RigaDiTesto("Guardo le notifiche di ieri", valore = "40 di 87", quanto = 40f / 87, alTocco = null) }
        MessaggioDelFilo(CosaNelFilo.Azione("Non sono riuscito a guardarle tutte, sono 40 di 87. ${ErroreModello.RETE.frase}", seguiti = listOf(Seguito("Riprova", "", ""))), alSeguito = {})
        MessaggioDelFilo(CosaNelFilo.Azione("Ieri 87 notifiche. Posso togliere il rumore", seguiti = listOf(Seguito("Guarda", "", "", resta = true))), alSeguito = {})
        MessaggioDelFilo(CosaNelFilo.Azione("Ieri avrei messo da parte 64 notifiche e tolto il suono ad altre 9", seguiti = listOf(Seguito("Accendi", "", ""))), alSeguito = {})
        MessaggioDelFilo(CosaNelFilo.Azione("Ho tolto il suono a Calcetto", seguiti = listOf(Seguito("Rimetti", "", ""))), alSeguito = {})
        MessaggioDelFilo(CosaNelFilo.Azione("Calcetto suona solo se parlano di te", Disfa("", "")))
        RigaDiTesto(Filtro.TITOLO, valore = "Acceso") {}
        RigaDiTesto(Filtro.TITOLO, valore = "Acceso, ma adesso suona tutto. ${ErroreModello.CREDITI.frase}") {}
        RigaDiTesto(Filtro.TITOLO, valore = "Acceso. ${Motore.PIENO}") {}
    }
}

@PreviewTest
@AspettiInteri
@Composable
fun FontiZittite() = Pagina { servizi ->
    fun fonte(id: Long, genere: Genere, nome: String, app: String, perche: String?, regola: Regola? = null, parole: String? = null) =
        RigaFonte(id = id, chiave = "$id", genere = genere, pacchetto = app, app = app, nome = nome, zittitaIl = 1, perche = perche, regola = regola, parole = parole, scade = null, cambiata = 1)
    ElencoZittite(servizi, listOf(
        fonte(1, Genere.CHAT, "Calcetto", "Chat Finta", "sono solo saluti"),
        fonte(2, Genere.CANALE, "Promozioni", "Consegne Finte", "è pubblicità"),
        fonte(3, Genere.CHAT, "Classe 2B", "Chat Finta", null, Regola.SE, "cambia l'orario di uscita"),
    ))
}

@PreviewTest
@AspettiInteri
@Composable
fun MenuDiUnaNotifica() = Pagina { servizi ->
    val ambiente = LocalAmbiente.current
    ElencoGuardato(servizi, Guarda.Vista("2026-03-11", 5, 5, Esiti), Righe)
    remember {
        ambiente.apri(Menu("Chat Finta", "L'avrei messa da parte: sono solo saluti\nche gol", giudizi(servizi, Righe[4]) {} + Filtro.di(servizi).motore.correzioni(Righe[4]) {}, servizi.aree.registroNotifiche!!.daChiedere(Righe[4])), Rect(0f, 500f, 1000f, 650f))
    }
}
