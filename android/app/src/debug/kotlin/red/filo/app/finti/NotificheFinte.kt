package red.filo.app.finti

import android.service.notification.StatusBarNotification
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.MutableStateFlow
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.archivio.RigaNotifica.Fine
import red.filo.app.comune.archivio.RigaNotifica.Giudizio
import red.filo.app.comune.componenti.TestoToccato
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Decisione
import red.filo.app.comune.contratti.EsitoRisposta
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Porta
import red.filo.app.comune.contratti.RegistroDelleNotifiche
import red.filo.app.comune.contratti.Strada
import red.filo.app.comune.contratti.Tendina

/** Scrive gli esiti in archivio come quello vero, ma le notifiche ce le mette la prova. [aperte]: quelle toccate. */
class RegistroFinto(private val servizi: Servizi) : RegistroDelleNotifiche {
    override val alGiorno = MutableStateFlow<Int?>(null)
    val aperte = mutableListOf<RigaNotifica>()
    private val notifiche get() = servizi.archivio.notifiche()

    override suspend fun decisa(id: Long, decisione: Decisione) {
        val riga = notifiche.leggi(id) ?: return
        notifiche.aggiorna(riga.copy(esito = decisione.esito, perche = decisione.perche, aspetta = decisione.aspetta, frase = decisione.frase, fine = riga.fine ?: Fine.NON_SI_SA.takeIf { decisione.esito == Esito.DA_PARTE }))
    }

    override suspend fun comeSono(id: List<Long>) = id.mapNotNull { notifiche.leggi(it) }.filter { !it.nascosta }

    override suspend fun giudica(id: Long, giudizio: Giudizio): Evento? {
        val riga = notifiche.leggi(id)!!.let { r -> r.copy(giudizio = giudizio.takeIf { it != r.giudizio }) }
        notifiche.aggiorna(riga)
        return servizi.aree.filtro?.giudicata(riga)
    }

    override suspend fun apri(riga: RigaNotifica): Boolean = aperte.add(riga)

    /** Come risponde l'app: per tutte la stessa. [partite]: a chi, e cosa. */
    var strada = Strada(Porta.CHAT, siRisponde = true)
    var esito: EsitoRisposta = EsitoRisposta.Affidata(CompletableDeferred(Unit))
    val partite = mutableListOf<Pair<RigaNotifica, String>>()
    override suspend fun strade(righe: List<RigaNotifica>) = righe.map { strada }
    override suspend fun rispondi(riga: RigaNotifica, tocco: TestoToccato): EsitoRisposta {
        if (!tocco.spendi()) return EsitoRisposta.Rifiutata
        if (esito is EsitoRisposta.Affidata) partite += riga to tocco.testo
        return esito
    }

    override fun inUnaRiga(riga: RigaNotifica) = "${riga.conversazione ?: riga.app}: ${listOfNotNull(riga.mittente.takeIf { it != riga.conversazione }, riga.titolo, riga.testo).joinToString(": ")}"
    override fun perIntero(riga: RigaNotifica) = riga.testo.orEmpty()
    override fun daChiedere(riga: RigaNotifica) = CosaTrascinabile(riga.conversazione ?: riga.pacchetto, Allegato.Testo(inUnaRiga(riga)))
}

/** L'area che porta il [RegistroFinto]. */
class AreaDelRegistro : Area {
    override val nome = "registro_finto"
    lateinit var registro: RegistroFinto
    override fun registroNotifiche(servizi: Servizi) = RegistroFinto(servizi).also { registro = it }
}

/** Una tendina con dentro ciò che le si mette. [tolte]: le chiavi, nell'ordine. */
class TendinaFinta : Tendina {
    val dentro = mutableListOf<StatusBarNotification>()
    val tolte = mutableListOf<String>()
    override fun togli(chiave: String) { tolte += chiave; dentro.removeAll { it.key == chiave } }
    override fun adesso(): List<StatusBarNotification> = dentro.toList()
}
