package red.filo.app.aree.ingresso

import android.content.Intent
import androidx.core.net.toUri
import kotlinx.coroutines.flow.first
import org.json.JSONObject
import red.filo.app.comune.Area
import red.filo.app.comune.Intesa
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.AL_COMPLETO
import red.filo.app.comune.contratti.Accesso
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.SOSPESO
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.comune.normalizza

// Tutte segrete: sono di questo telefono, e in un altro il file dei dati porterebbe un posto che non è suo.
internal val CHIAVE_DEL_POSTO = Impostazione.testo("ingresso.chiave", segreta = true)
internal val IDENTITA = Impostazione.testo("ingresso.identita", segreta = true)
internal val RICORDO = Impostazione.testo("ingresso.ricordo", segreta = true)
internal val REGIA = Impostazione.testo("ingresso.regia", segreta = true)
internal val PSEUDONIMO = Impostazione.testo("ingresso.pseudonimo", segreta = true)
internal val DA_SEGNALARE = Impostazione.testo("ingresso.da_segnalare", segreta = true)

/** Le notizie già lette nella riga, perché ognuna compaia una volta sola. */
internal val DETTE = Impostazione.testo("ingresso.dette", segreta = true)

/** Come si entra in Filo senza chiave: il posto, la lista d'attesa, gli inviti e il limite della settimana. */
object Ingresso : AreaIngresso(::attrezziVeri)

/** [attrezzi]: ciò che nelle prove è finto (il server, l'orologio, la rete). */
open class AreaIngresso internal constructor(private val attrezzi: (Servizi) -> Attrezzi) : Area {
    override val nome = "ingresso"
    override val impostazioni = listOf(CHIAVE_DEL_POSTO, IDENTITA, RICORDO, REGIA, PSEUDONIMO, DA_SEGNALARE, DETTE)

    override fun accesso(servizi: Servizi): Accesso = attrezzi(servizi).let { Posto(servizi, it, Appunti(servizi, it.telefono)) }
    override fun proposte(servizi: Servizi): List<FonteDiProposte> = listOf(ProposteDelPosto(servizi, servizi.posto))
    override fun vociDiPagina(servizi: Servizi) = vociDelPosto(servizi, servizi.posto)
    override fun azioni(servizi: Servizi): List<Azione> = listOf(EntraConInvito(servizi), QuantoMiResta(servizi))
    override fun fonti(servizi: Servizi): List<FonteDiRicerca> = listOf(InvitoFraIRisultati(servizi))
    override fun avvia(servizi: Servizi) = servizi.posto.avvia()

    override suspend fun capisci(servizi: Servizi, frase: String): Intesa? = when {
        invitoEvidente(frase, servizi.posto.siAspetta).isNotEmpty() -> Intesa(servizi.aree.azioni.first { it is EntraConInvito }, JSONObject().put(INVITO, frase), sicura = true)
        // Anche a settimana finita, quando nessun modello può rispondere. Con una chiave propria non c'è una settimana.
        QUANTO.matches(normalizza(frase)) && !servizi.posto.chiaveTua.first() -> Intesa(servizi.aree.azioni.first { it is QuantoMiResta }, JSONObject(), sicura = true)
        else -> null
    }

    private companion object {
        val QUANTO = Regex("""(filo )?(quanto (mi |ti )?(resta|rimane|manca)|quanto (ho|ti ho) (usato|consumato)|quando riparti)( (per |di |della )?(questa )?settimana)?""")
    }
}

internal val Servizi.posto get() = aree.accesso as Posto

internal class EntraConInvito(private val servizi: Servizi) : Azione {
    // Resta scritto nel filo: non si cambia.
    override val nome = "entra_con_invito"
    override val descrizione = "Usa un invito a Filo (un link filo.red/i/… o un codice come ABCD-2345) per avere subito un posto senza aspettare in lista"
    override val parametri = listOf(Parametro(INVITO, "L'invito com'è scritto"))
    override val costo = Costo.DURA
    override fun cosaSuccede(argomenti: JSONObject) = "Entrare in Filo con questo invito\n${argomenti.optString(INVITO)}"

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val inviti = codiciDa(argomenti.optString(INVITO))
        if (inviti.isEmpty()) return EsitoAzione.NonRiuscita(EsitoInvito.NON_LO_CONOSCO.frase)
        val esito = servizi.posto.entra(inviti, nellaRiga = false, alPostoDellaChiave = argomenti.optBoolean(SENZA))
        return when (esito) {
            EsitoInvito.DENTRO, EsitoInvito.GIA_DENTRO -> EsitoAzione.Fatta(esito.frase)
            EsitoInvito.C_E_UNA_CHIAVE, EsitoInvito.RESTA_LA_CHIAVE -> EsitoAzione.NonRiuscita(esito.frase, listOf(Seguito(USA_L_INVITO, nome, JSONObject(argomenti.toString()).put(SENZA, true).toString())), aspetta = true)
            else -> EsitoAzione.NonRiuscita(esito.frase)
        }
    }

    private companion object {
        /** Lo mette solo il tocco dell'utente: fra i parametri non c'è, e chi scrive da fuori non lo può dare. */
        const val SENZA = "senza_chiave"
    }
}

internal class QuantoMiResta(private val servizi: Servizi) : Azione {
    override val nome = "quanto_mi_resta"
    override val descrizione = "Dice quanto è stato usato del limite di questa settimana di Filo e quando riparte"
    override val costo = Costo.IN_CHAT
    override val senzaRete = true
    override fun cosaSuccede(argomenti: JSONObject) = "Leggere quanto resta di questa settimana"
    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val posto = servizi.posto
        if (posto.chiaveTua.first()) return EsitoAzione.Fatta("Usi una chiave tua, e non hai il limite della settimana")
        posto.aggiorna()
        return EsitoAzione.Fatta(quantoResta(posto.stato.value, posto.ricordo.value, posto.adesso()))
    }
}

/** Un invito scritto o incollato nella barra è il primo risultato. */
private class InvitoFraIRisultati(private val servizi: Servizi) : FonteDiRicerca {
    override val nome = "ingresso"
    override suspend fun aggiorna(tabella: TabellaDiRicerca) = tabella.scrivi(nome, emptyList())

    override suspend fun cerca(frase: String): List<VoceDiRicerca> {
        val codice = invitoEvidente(frase, servizi.posto.siAspetta).firstOrNull() ?: return emptyList()
        val apri = Intent(Intent.ACTION_VIEW, "$LINK_DI_FILO$codice".toUri()).setPackage(servizi.contesto.packageName).toUri(Intent.URI_INTENT_SCHEME)
        return listOf(VoceDiRicerca(nome, codice, TipoDiVoce.IMPOSTAZIONE, ENTRA, scritto(codice), apri = Apertura.Intento(apri), soloQui = true))
    }
}

private const val INVITO = "invito"
internal const val ENTRA = "Entra con questo invito"
internal const val USA_L_INVITO = "Usa l'invito"

internal val EsitoInvito.frase get() = when (this) {
    EsitoInvito.DENTRO -> "Sei dentro"
    EsitoInvito.GIA_DENTRO -> "Sei già dentro"
    EsitoInvito.NON_VALE_PIU -> "Questo invito non è più valido"
    EsitoInvito.NON_LO_CONOSCO -> "Non riconosco questo invito"
    EsitoInvito.IN_LISTA -> AL_COMPLETO
    EsitoInvito.SOSPESO -> SOSPESO
    EsitoInvito.SENZA_RETE -> "Non riesco a collegarmi. Uso il tuo invito appena ci riesco"
    EsitoInvito.C_E_UNA_CHIAVE -> "Filo risponde già con la tua chiave. Con questo invito può farne a meno"
    EsitoInvito.RESTA_LA_CHIAVE -> "Non sono riuscito a usare l'invito, e rispondo ancora con la tua chiave"
}
