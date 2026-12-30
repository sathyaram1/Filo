package red.filo.app.aree.perte

import android.content.res.Configuration.UI_MODE_NIGHT_YES
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.tooling.preview.Preview
import com.android.tools.screenshot.PreviewTest
import red.filo.app.AspettiInteri
import red.filo.app.aree.casa.DisegnoCasa
import red.filo.app.aree.casa.NellaRiga
import red.filo.app.aree.casa.StatoDellaCasa
import red.filo.app.aree.casa.VistaDellaCasa
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.archivio.RigaRisposta
import red.filo.app.comune.archivio.RigaRisposta.Stato
import red.filo.app.comune.archivio.RigaRisposta.Tipo
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Porta
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.Strada
import red.filo.app.finti.AppFinte
import red.filo.app.finti.AreaDelRegistro
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

private const val ORA = 1_773_234_720_000L

private fun riga(id: Long, chi: String, testo: String, gruppo: String? = null, frase: String? = null, esito: Esito = Esito.SUONA, app: String = "Chat Finta") =
    RigaNotifica(id, "$id", "finta.chat", "Messaggi", gruppo ?: chi, chi, null, testo, false, ORA + id * 60_000, app = app, esito = esito, aspetta = esito == Esito.SUONA, frase = frase, giorno = "2026-03-11")

private fun chat(vararg righe: RigaNotifica) = righe.last().let { Conversazione(it.baseDellaChat() + it.id, it.baseDellaChat(), it.nomeDellaChat, it.inGruppo,righe.toList(), emptyList(), conta = true) }

private var numero = 0L
private fun Conversazione.con(vararg testi: Pair<Tipo, String>, stato: Stato = Stato.PRONTA) = copy(risposte = testi.map { (tipo, testo) ->
    RigaRisposta(++numero, base, ultima.pacchetto, app, nome, ultima.id, impronta, testo = testo, tipo = tipo, manca = DA_RIEMPIRE in testo, modello = "OPUS", stato = stato, scritta = ORA, cambiata = ORA)
})

private val Tre = listOf(
    chat(riga(1, "Giulia Finta", "Ciao, domani mi faresti la mattina? Ti ridò venerdì", frase = "Chiede se fai il cambio di domani")).con(Tipo.SI to "Sì, va bene, però venerdì mi serve.", Tipo.NO to "Domani non riesco, mi spiace."),
    chat(riga(2, "Marco Finto", "Buongiorno, quanto viene il quadro nuovo?", frase = "Marco chiede quanto costa il quadro nuovo")).con(Tipo.UNA to "Il quadro viene …"),
    chat(riga(3, "Carla Finta", "Qualcuno porta 5 euro entro stasera?", gruppo = "Genitori della classe 3B, gita e festa di fine anno", frase = "Carla chiede 5 euro entro stasera")).con(Tipo.UNA to "Li porto io stasera."),
)
private val Parte = (1L..40).map { riga(100 + it, "Socio $it", "Chi c'è domenica?", gruppo = "Bocciofila", esito = Esito.DA_PARTE) } + riga(200, "Ada Finta", "Buongiorno a tutti", gruppo = "Classe 3B", esito = Esito.DA_PARTE)

@Composable
private fun Vista(chat: List<Conversazione>, parte: List<RigaNotifica> = Parte, strada: Strada = Strada(Porta.CHAT, siRisponde = true), aperti: List<String> = emptyList()) {
    val contesto = LocalContext.current
    val registro = remember { AreaDelRegistro() }
    val servizi = remember { ServiziFinti(contesto, listOf(registro)).also { it.aree.registroNotifiche; registro.registro.strada = strada } }
    val motore = remember { Motore(servizi) }
    val quadro = Quadro(chat, parte, true, emptyList(), chat.flatMap { it.risposte }, (chat.flatMap { it.righe } + parte).associateBy { it.id }, ORA)
    AmbienteFilo(servizi.bozza) { ConLaBarra(servizi) { Elenco(servizi, motore, quadro, chat.associate { it.ultima.id to strada }, diAdesso = false, aperti = aperti) } }
}

@PreviewTest
@AspettiInteri
@Composable
fun TrePerTe() = Vista(Tre)

@PreviewTest
@AspettiInteri
@Composable
fun NessunoPerTe() = Vista(emptyList(), aperti = listOf(Parte.last().baseDellaChat()))

@PreviewTest
@AspettiInteri
@Composable
fun NienteDiNiente() = Vista(emptyList(), emptyList())

@PreviewTest
@AspettiInteri
@Composable
fun QuarantaPerTe() = Vista((1L..40).map { i -> chat(riga(i, "Persona Finta $i", "Riesci a chiamarmi quando puoi?")).let { if (i % 3 == 0L) it.con(Tipo.UNA to "Ti chiamo appena mi libero.") else it } })

@PreviewTest
@AspettiInteri
@Composable
fun NotificaSparita() = Vista(Tre.take(2), strada = Strada(Porta.APP, siRisponde = false))

/** Tutto ciò che si può leggere dopo «Manda». */
@PreviewTest
@Preview(name = "chiaro", widthDp = 411, heightDp = 1300)
@Preview(name = "scuro", widthDp = 411, heightDp = 1300, uiMode = UI_MODE_NIGHT_YES)
@Preview(name = "chiaro-grande", widthDp = 411, heightDp = 2700, fontScale = 2f)
@Composable
fun DopoManda() = Vista(
    listOf(Stato.IN_MANO, Stato.MANDATA, Stato.AFFIDATA, Stato.PREPARATA, Stato.COPIATA, Stato.NON_PARTITA)
        .mapIndexed { i, stato -> chat(riga(10L + i, "Lia Finta ${i + 1}", "Vieni stasera?")).con(Tipo.UNA to "Sì, alle otto", stato = stato) },
    emptyList(),
)

@Composable
private fun InCasa(testo: String, evidenza: String?) {
    val contesto = LocalContext.current
    val app = remember { listOf("Telefono", "Messaggi", "Fotocamera", "Internet").map { appFinta(it) } }
    val casa = remember { StatoDellaCasa(ServiziFinti(contesto, app = AppFinte(app))) }
    val proposta = Proposta("per_te", "per_te", testo, "", Proposta.Ordine.PER_TE, evidenza = evidenza) {}
    AmbienteFilo(casa.servizi.bozza) { DisegnoCasa(casa, VistaDellaCasa(app, NellaRiga(testo, proposta)), isSystemInDarkTheme()) }
}

@PreviewTest
@AspettiInteri
@Composable
fun RigaConTre() = InCasa(testoDellaRiga(3, 87, nuovo = true, assente = true)!!, "3 per te")

@PreviewTest
@AspettiInteri
@Composable
fun RigaConQuaranta() = InCasa(testoDellaRiga(40, 1287, nuovo = true, assente = true)!!, "40 per te")

@PreviewTest
@AspettiInteri
@Composable
fun RigaConZero() = InCasa(testoDellaRiga(0, 87, nuovo = true, assente = true)!!, null)

@PreviewTest
@AspettiInteri
@Composable
fun RigaDellaCopia() = InCasa("Ultima copia dei dati: 30 giorni fa · Salvala", "Salvala")
