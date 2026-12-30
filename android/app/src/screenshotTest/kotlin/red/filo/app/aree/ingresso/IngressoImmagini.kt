package red.filo.app.aree.ingresso

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import com.android.tools.screenshot.PreviewTest
import java.time.LocalDateTime
import java.time.ZoneId
import red.filo.app.Aspetti
import red.filo.app.Foglio
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.ADESSO_POSSO
import red.filo.app.comune.contratti.AL_COMPLETO
import red.filo.app.comune.contratti.CERCA_NEL_BROWSER
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.NON_MI_COLLEGO
import red.filo.app.comune.contratti.SOSPESO
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.comune.contratti.USA_UNA_CHIAVE
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.inLista
import red.filo.app.comune.contratti.piuSemplici
import red.filo.app.comune.contratti.settimanaFinita

/** Mercoledì 16 dicembre 2026, le dieci. */
private val Adesso = LocalDateTime.of(2026, 12, 16, 10, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
private val Lunedi = fineDellaSettimana(Adesso)
private val RestaPoco = StatoDelPosto.Dentro(leggera = true, riparte = Lunedi)
private val Frenata = StatoDelPosto.Dentro(leggera = true, riparte = Adesso + 8 * 3_600_000L, frenata = true)

/** Le frasi della riga, sulle righe che le dà la casa. Poche per immagine: oltre uno schermo il disegno si taglia. */
@Composable
private fun Righe(testi: List<String>) = Foglio { Column(verticalArrangement = Arrangement.spacedBy(4.dp)) { testi.forEach { RigaDiTesto(it, righe = 8) {} } } }

@PreviewTest
@Aspetti
@Composable
fun LaRigaDelPosto() = Righe(listOf(AL_COMPLETO, ADESSO_POSSO, RestaPoco.piuSemplici(Adesso)!!, settimanaFinita(Lunedi, Adesso), SOSPESO))

@PreviewTest
@Aspetti
@Composable
fun LaRigaDegliInviti() = Righe(
    listOf(ENTRA) + listOf(EsitoInvito.DENTRO, EsitoInvito.GIA_DENTRO, EsitoInvito.SENZA_RETE).map { it.frase } +
        listOf(EsitoInvito.NON_VALE_PIU, EsitoInvito.NON_LO_CONOSCO).map { "${it.frase} · Incolla un altro invito" } +
        listOf(EsitoInvito.C_E_UNA_CHIAVE, EsitoInvito.RESTA_LA_CHIAVE).map { "${it.frase} · $USA_L_INVITO" },
)

@Composable
private fun Ferma(domanda: String, motivo: String, vararg azioni: String) =
    MessaggioDelFilo(CosaNelFilo.Domanda(domanda), sotto = SottoIlMessaggio(motivo, azioni.map { VoceDiMenu(it) {} }, chiede = false))

/** Sotto una domanda che non può avere risposta: il motivo, e come si va avanti. */
@PreviewTest
@Aspetti
@Composable
fun LeDomandeSenzaPosto() = Foglio {
    Column {
        Ferma("a che ora passa l'autobus per l'ospedale domattina", "$AL_COMPLETO\n${inLista(12)}", "Avvisami", CERCA_NEL_BROWSER)
        Ferma("e quello di ritorno", "$AL_COMPLETO\n${inLista(null)}", CERCA_NEL_BROWSER)
        Ferma("scrivi a Bianchi che giovedì non riesco", "$NON_MI_COLLEGO · scritta alle 13:05", "Riprova", CERCA_NEL_BROWSER)
    }
}

@PreviewTest
@Aspetti
@Composable
fun LeDomandeCheAspettanoUnTocco() = Foglio {
    Column {
        Ferma("quanto dista la luna", ADESSO_POSSO, "Chiedi adesso", CERCA_NEL_BROWSER)
        Ferma("che tempo fa domani", SOSPESO, CERCA_NEL_BROWSER, USA_UNA_CHIAVE)
        Ferma("riassumi questi due capitoli", "La tua chiave non funziona più", "Cambia chiave", "Usa Filo senza chiave")
    }
}

/** Un riassunto fermo a metà non deve sembrare intero. */
@PreviewTest
@Aspetti
@Composable
fun LaSettimanaFinitaAMeta() = Foglio {
    MessaggioDelFilo(
        CosaNelFilo.Risposta("Il primo capitolo parla di come si misurano le distanze con la luce. Il secondo", finita = true),
        sotto = SottoIlMessaggio("La risposta è incompleta. ${settimanaFinita(Lunedi, Adesso)}", listOf(CERCA_NEL_BROWSER, USA_UNA_CHIAVE).map { VoceDiMenu(it) {} }, chiede = false),
    )
}

@Composable
private fun Settimana(stato: StatoDelPosto, usato: Double? = null, sotto: String? = null, letto: Long = Adesso) =
    RigaDiTesto("Questa settimana", sotto = sotto, valore = quantoResta(stato, Ricordo(usato = usato, letto = letto), Adesso), intera = sotto != null) {}

/** La stessa voce della pagina di Filo in tutti i suoi stati, e quelle che le stanno sotto. */
@PreviewTest
@Aspetti
@Composable
fun QuestaSettimana() = Foglio {
    val dentro = StatoDelPosto.Dentro(leggera = false, riparte = Lunedi)
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Settimana(dentro, 0.62)
        Settimana(dentro)
        Settimana(dentro, 0.4, letto = Adesso - 26 * 3_600_000L)
        Settimana(RestaPoco, 0.92, sotto = RestaPoco.piuSemplici(Adesso))
        Settimana(Frenata, 0.1, sotto = Frenata.piuSemplici(Adesso))
        Settimana(StatoDelPosto.Finito(Lunedi))
    }
}

@PreviewTest
@Aspetti
@Composable
fun QuestaSettimanaSenzaPosto() = Foglio {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Settimana(StatoDelPosto.InArrivo)
        Settimana(StatoDelPosto.Irraggiungibile)
        Settimana(StatoDelPosto.Sospeso, sotto = "Chiedi a chi ti ha dato Filo")
        Settimana(StatoDelPosto.InLista(12), sotto = AL_COMPLETO)
        RigaDiTesto("Ho un invito") {}
        RigaDiTesto("Modello", valore = "Opus 5.6") {}
        RigaDiTesto(USA_UNA_CHIAVE) {}
    }
}
