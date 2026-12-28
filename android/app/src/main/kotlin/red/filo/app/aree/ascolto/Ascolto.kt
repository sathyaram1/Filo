package red.filo.app.aree.ascolto

import android.content.Context
import android.content.Intent
import android.provider.Settings
import androidx.core.net.toUri
import java.util.WeakHashMap
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import red.filo.app.comune.Area
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.VoceDiPagina.Posto
import red.filo.app.comune.archivio.RigaBuco.Causa
import red.filo.app.comune.archivio.RigaTempo.Cosa
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.StatoPermesso

/** L'ascolto delle notifiche che registra soltanto (6.10). Vale solo col `Permesso.NOTIFICHE`. */
object Ascolto : Area {
    override val nome = "ascolto"

    /** Acceso di partenza: chi dà il permesso, da qualunque parte, ha già detto di sì. */
    val ACCESO = Impostazione.siNo("ascolto.acceso", true)

    /** Un pacchetto per riga. */
    val ESCLUSE = Impostazione.testo("ascolto.escluse")
    override val impostazioni = listOf(ACCESO, ESCLUSE)

    /** L'argomento è il giorno, `AAAA-MM-GG`. */
    const val ELENCO = "notifiche"
    const val APP_ESCLUSE = "notifiche_app_escluse"

    private const val BUCO_CHE_CONTA = 10 * 60_000L
    private const val UN_GIORNO = 86_400_000L

    private val registri = WeakHashMap<Servizi, Registro>()
    fun registro(servizi: Servizi): Registro = synchronized(registri) { registri.getOrPut(servizi) { Registro(servizi) } }

    override fun avvia(servizi: Servizi) = registro(servizi).avvio()

    override fun schermate(servizi: Servizi) = listOf(
        Schermata(ELENCO) { giorno -> if (giorno != null) ElencoDelGiorno(servizi, giorno) },
        Schermata(APP_ESCLUSE) { ElencoAppEscluse(servizi) },
    )

    suspend fun accendi(servizi: Servizi) {
        val registro = registro(servizi)
        if (servizi.permessi.chiedi(Permesso.NOTIFICHE) != StatoPermesso.DATO) return registro.guardaDiNuovo()
        registro.accendi()
        riaggancia(servizi.contesto)
        SegnoDiVita.accendi(servizi.contesto)
    }

    private suspend fun spegni(servizi: Servizi) {
        registro(servizi).spegni()
        ServizioAscolto.sgancia()
        SegnoDiVita.spegni(servizi.contesto)
    }

    override fun vociDiPagina(servizi: Servizi): List<VoceDiPagina> {
        val registro = registro(servizi)
        val ascolto = { servizi.archivio.ascolto() }
        return listOf(
            VoceDiPagina(
                Posto.COSA_VEDE_FILO, "Notifiche: le registro soltanto, restano qui",
                "Ogni notifica resta nel filo, una riga al giorno, e il telefono suona come prima. Il testo non esce da qui. Codici e link di accesso li copro, " +
                    "e di banche, pagamenti e salute scrivo solo che è arrivata una notifica. Se qualcuno cancella un messaggio lo tolgo anch'io, " +
                    "ma solo finché la notifica è ancora nella tendina: dopo non posso saperlo.",
                registro.attivoOra.map { if (it) "Acceso" else "Spento" },
            ) { if (registro.attivo()) spegni(servizi) else accendi(servizi) },
            VoceDiPagina(
                Posto.COSA_VEDE_FILO, "Notifiche al giorno, in media",
                "Conto le notifiche nuove e i messaggi nuovi in una chat. Non conto gli aggiornamenti, come un download che avanza o una canzone che cambia. " +
                    "Valgono solo i giorni interi, senza ore in cui non ho visto.",
                combine(registro.attivoOra, servizi.archivio.notifiche().perGiorno(), ascolto().buchiFra(0, Long.MAX_VALUE)) { _, conti, buchi ->
                    mediaAlGiorno(conti.associate { it.giorno to it.quante }, buchi, registro.primo, System.currentTimeMillis())
                        ?.let { (media, giorni) -> "$media, su ${if (giorni == 1) "1 giorno" else "$giorni giorni"}" } ?: NON_SI_SA
                },
            ) {},
            VoceDiPagina(
                Posto.COSA_VEDE_FILO, "Tempo per riceverne una",
                "Il tempo fra l'arrivo di una notifica e quando la vedo, con lo schermo acceso e spento. Servirà a sapere se posso zittirne una prima che suoni.",
                ascolto().tempi().map { tempi(it, Cosa.ARRIVO) },
            ) {},
            VoceDiPagina(
                Posto.COSA_VEDE_FILO, "Tempo per toglierne una",
                "Quanto ci metterei a zittire una notifica togliendola, con lo schermo acceso e spento. Lo provo su una notifica mia, senza suono, che metto e tolgo subito: poche volte al giorno, mai su quelle degli altri. " +
                    "Per farlo devo poterti mandare avvisi: se manca il permesso, tocca questa riga.",
                ascolto().tempi().map { tempi(it, Cosa.TOLTA) },
            ) { if (servizi.permessi.stato(Permesso.AVVISI) != StatoPermesso.DATO) servizi.permessi.chiedi(Permesso.AVVISI) },
            VoceDiPagina(
                Posto.COSA_VEDE_FILO, "App che non registro",
                "Le app che hai escluso con la pressione lunga su una loro notifica. Da qui si rimettono: valgono le notifiche da quel momento in poi.",
                servizi.impostazioni.flusso(ESCLUSE).map { testo -> testo.lines().count { it.isNotBlank() }.let { if (it == 0) "Nessuna" else "$it" } },
            ) { if (registro.escluse().isNotEmpty()) servizi.navigazione.apri(APP_ESCLUSE) },
        )
    }

    override fun proposte(servizi: Servizi): List<FonteDiProposte> = listOf(
        object : FonteDiProposte {
            override val proposte = combine(registro(servizi).attivoOra, servizi.archivio.ascolto().ultimo()) { _, buco ->
                listOfNotNull(if (buco == null) null else proposta(servizi, buco))
            }
        },
    )

    private fun proposta(servizi: Servizi, buco: red.filo.app.comune.archivio.RigaBuco): Proposta? {
        val registro = registro(servizi)
        val fine = buco.a
        return when {
            buco.causa == Causa.PERMESSO && fine == null && servizi.permessi.stato(Permesso.NOTIFICHE) != StatoPermesso.DATO -> Proposta(
                "ascolto_permesso_${buco.da}", "ascolto_permesso", "Non vedo più le notifiche · Riattiva",
                "Il permesso di leggere le notifiche è stato tolto. Il telefono funziona come prima, ma nel filo non ne arrivano altre.",
                Proposta.Ordine.PER_TE,
            ) { accendi(servizi) }
            buco.causa == Causa.CHIUSO && fine != null && fine - buco.da >= BUCO_CHE_CONTA && registro.evitato != buco.da -> Proposta(
                "ascolto_chiuso_${buco.da}", "ascolto_chiuso", "Il telefono mi ha chiuso ${buco.dalleAlle()} · Evita",
                "Per risparmiare batteria il telefono chiude le app che non usi, e intanto Filo non vede le notifiche. Nella pagina che si apre, " +
                    "cerca la batteria e lascia Filo senza limiti.",
                Proposta.Ordine.PER_TE, scade = fine + UN_GIORNO,
            ) { registro.evita(buco.da); apriPaginaDiFilo(servizi.contesto) }
            else -> null
        }
    }

    /** La pagina di Android su Filo: da lì si arriva alla batteria su ogni telefono. */
    fun apriPaginaDiFilo(contesto: Context) {
        runCatching {
            contesto.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:${contesto.packageName}".toUri()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }
}
