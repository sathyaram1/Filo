package red.filo.app.aree.impegni

import android.content.Context
import android.content.ContextWrapper
import android.content.SharedPreferences
import android.service.notification.StatusBarNotification
import androidx.core.content.edit
import androidx.test.core.app.ApplicationProvider
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.UUID
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.runBlocking
import red.filo.app.FiloApp
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.contratti.Arrivo
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.FiltroDelleNotifiche
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.segui
import red.filo.app.finti.AreaDelRegistro
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.ServiziFinti

/** Il filtro acceso, o no, e nient'altro. */
internal class FiltroAcceso(@Volatile var acceso: Boolean = true) : Area, FiltroDelleNotifiche {
    override val nome = "filtro_finto"
    override fun filtro(servizi: Servizi) = this
    override fun riguarda(pacchetto: String) = acceso
    override fun subito(arrivo: Arrivo) = false
    override fun registrata(arrivo: Arrivo, nuove: List<RigaNotifica>?, tolta: Boolean) {}
    override fun haTolto(impronta: String) = false
    override fun sparita(sbn: StatusBarNotification, motivo: Int): String? = null
    override fun nellaTendina() = emptySet<String>()
    override suspend fun giudicata(riga: RigaNotifica): Evento? = null
    override fun voci(riga: RigaNotifica, detto: (Evento) -> Unit) = emptyList<VoceDiMenu>()
    override fun siPuoChiedere(riga: RigaNotifica) = true
    override val lavora get() = flowOf(acceso)
    override fun giaNota(riga: RigaNotifica, prima: Long) = false
}

internal fun il(testo: String, zona: ZoneId = ZoneId.systemDefault()): Long = LocalDateTime.parse(testo).atZone(zona).millis

/** Un telefono con gli impegni dentro, un'ora che dice la prova, e i messaggi che le si danno. */
internal class Telefonino(modello: Modello, var ora: Long, vararg altre: Area) {
    /** Ciò che Filo ricorda fuori dall'archivio è di questo telefono e di nessun altro. */
    val app = object : ContextWrapper(ApplicationProvider.getApplicationContext<FiloApp>()) {
        private val suo = UUID.randomUUID()
        override fun getSharedPreferences(nome: String, modo: Int): SharedPreferences = super.getSharedPreferences("$suo.$nome", modo)
    }
    val registro = AreaDelRegistro()
    val filtro = FiltroAcceso()
    val servizi = ServiziFinti(app, listOf(registro, filtro, Impegni) + altre, modello = modello).also {
        it.permessi.stati[Permesso.AVVISI] = StatoPermesso.DATO
        app.getSharedPreferences("impegni", Context.MODE_PRIVATE).edit(commit = true) { putLong("letti_fino_a", 0) }
    }
    val pezzi = Impegni.di(servizi) { ora }
    val filo = servizi.filo as FiloFinto
    val righe get() = filo.cose.filterIsInstance<CosaNelFilo.Azione>()
    fun impegni() = runBlocking { pezzi.agenda.tutti.first() }
    fun proposte(): List<Proposta> = runBlocking { pezzi.proposte.riguarda(); pezzi.proposte.proposte.first() }

    fun arriva(testo: String, chat: String = "Bruni", chi: String = chat, quando: Long = ora, app: String = "Chat"): RigaNotifica = runBlocking {
        val riga = RigaNotifica(
            chiave = "$app $chat", pacchetto = "finta.$app", app = app, canale = "Messaggi", conversazione = chat, mittente = chi, titolo = null, testo = testo,
            coperta = false, riservata = null, quando = quando, giorno = quando.locale().toLocalDate().toString(), suonata = true,
        )
        riga.copy(id = servizi.archivio.notifiche().aggiungi(riga))
    }

    fun leggi() = runBlocking { pezzi.raccolta.leggi() }

    fun tocca(riga: CosaNelFilo.Azione, parola: String) = runBlocking {
        val evento = filo.eventi.last { it.cosa == riga }
        servizi.segui(evento.id, riga.seguiti.first { it.testo == parola })
    }

    fun annullaLUltima() = runBlocking { filo.annulla(filo.eventi.last { (it.cosa as? CosaNelFilo.Azione)?.disfa != null }.id) }
    fun chiudi() = servizi.chiudi()
}

internal val CosaNelFilo.Azione.parole get() = seguiti.map(Seguito::testo)
