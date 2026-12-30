package red.filo.app.aree.file

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Anteprima
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.normalizza

// Restano scritti nel filo, per annullare: non si cambiano più.
internal const val TROVA_FILE = "trova_file"
internal const val NASCONDI_FILE = "nascondi_file"
internal const val RINOMINA_FILE = "rinomina_file"
internal const val NON_PROPORRE = "non_proporre_i_file"

private const val NON_NE_TROVO_UNO = "Non trovo un file solo con quel nome"
private val QUALE = Parametro("file", "Il nome intero del file, com'è scritto nei risultati")

/** La chiave la danno le righe di Filo, il nome chi lo chiede a parole. Di due con lo stesso nome non se ne sceglie uno di nascosto. */
private fun Trovafile.quale(argomenti: JSONObject): FileNoto? = argomenti.optString("file").let { detto ->
    file(detto) ?: indice.adessoCe?.tutti?.filter { indice.siVede(it) && normalizza(it.nome) == normalizza(detto) }?.singleOrNull()
}

/** Al modello torna solo quanti sono: come si chiamano i file resta sul telefono. */
internal class TrovaFile(private val servizi: Servizi, private val trovafile: () -> Trovafile) : Azione {
    override val nome = TROVA_FILE
    override val descrizione = "Cerca foto, video, PDF, documenti e file scaricati sul telefono dell'utente e gliene mostra l'elenco. Capisce tipo, giorno, nome, app di provenienza e le parole nei documenti. " +
        "Non dice a te che file sono: dice solo quanti"
    override val parametri = listOf(Parametro("frase", "Cosa cercare, in italiano e in poche parole: «pdf di ieri», «foto di sabato da WhatsApp», «bolletta luce»"))
    override val costo = Costo.IN_CHAT
    override val senzaRete = true

    override fun cosaSuccede(argomenti: JSONObject) = "Cercare «${argomenti.optString("frase").trim()}» fra i file del telefono"

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione = withContext(Dispatchers.Default) {
        if (!trovafile().indice.acceso) return@withContext EsitoAzione.NonRiuscita("La ricerca nei file è spenta: si accende nella pagina di Filo, da «${File.VOCE}»")
        val testo = argomenti.optString("frase").trim()
        val (frase, cercati) = trovafile().tutti(testo)
        if (cercati.file.isEmpty()) return@withContext EsitoAzione.NonRiuscita(trovafile().nonTrovo(frase))
        servizi.navigazione.apri(File.TROVATI, testo)
        val quanti = cercati.file.size
        EsitoAzione.Fatta(if (quanti == 1) "Trovato 1 file" else "Trovati ${Trovafile.conIPunti(quanti)} file")
    }
}

internal class NascondiFile(private val trovafile: () -> Trovafile) : Azione {
    override val nome = NASCONDI_FILE
    override val descrizione = "Non mostra più un file fra i risultati della ricerca, e dimentica ciò che ne aveva letto. Il file resta dov'è"
    override val parametri = listOf(QUALE)
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    // La riga del filo non dice quale: chi nasconde un referto non vuole ritrovarne il nome scritto lì.
    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val file = trovafile().quale(argomenti) ?: return EsitoAzione.NonRiuscita(NON_NE_TROVO_UNO)
        trovafile().escludi(file)
        return EsitoAzione.Fatta("Nascosto un file dai risultati", file.chiave)
    }

    override suspend fun anteprima(argomenti: JSONObject): Anteprima? = trovafile().quale(argomenti)?.let { Anteprima("Non mostrare più ${it.nome} fra i risultati", "Nascondi", argomenti) }

    override suspend fun annulla(ricevuta: String): Boolean = true.also { trovafile().mostra(ricevuta) }
}

internal class RinominaFile(private val trovafile: () -> Trovafile) : Azione {
    override val nome = RINOMINA_FILE
    override val descrizione = "Cambia il nome di un file del telefono. L'estensione resta quella"
    override val parametri = listOf(QUALE, Parametro("nuovo", "Il nome nuovo, senza estensione"))
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val file = trovafile().quale(argomenti) ?: return EsitoAzione.NonRiuscita(NON_NE_TROVO_UNO)
        if (!Rinomina.siPuo) return EsitoAzione.NonRiuscita("Su questa versione di Android non posso cambiare il nome ai file")
        return when (val esito = trovafile().rinomina(file, argomenti.optString("nuovo"))) {
            is Rinomina.Esito.Fatto -> EsitoAzione.Fatta(Rinomina.detto(file, esito.nome), Rinomina.ricevuta(file, esito.nome))
            is Rinomina.Esito.No -> EsitoAzione.NonRiuscita(esito.perche)
            Rinomina.Esito.Sparito -> EsitoAzione.NonRiuscita(Trovafile.NON_CE_PIU)
            Rinomina.Esito.ServeUnSi -> EsitoAzione.NonRiuscita("Per cambiargli nome Android vuole il tuo sì: cercalo nella barra, tienilo premuto e tocca «Rinomina»")
        }
    }

    override suspend fun anteprima(argomenti: JSONObject): Anteprima? {
        val file = trovafile().quale(argomenti) ?: return null
        val nuovo = Rinomina.pulito(argomenti.optString("nuovo"), file.nome) ?: return null
        return Anteprima("Rinominare ${file.nome} in $nuovo", "Rinomina", argomenti)
    }

    override suspend fun annulla(ricevuta: String): Boolean = trovafile().rimettiIlNome(ricevuta)
}

/** Dopo due rifiuti Filo smette da sé: questa c'è perché dal filo si possa rimettere. */
internal class NonProporreIFile(private val trovafile: () -> Trovafile) : Azione {
    override val nome = NON_PROPORRE
    override val descrizione = "Smette di proporre l'accesso a foto o documenti quando si cerca un file"
    override val parametri = listOf(Parametro("cosa", "Quale proposta", scelte = Trovafile.Proposta.entries.map { it.tipo }))
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    override fun cosaSuccede(argomenti: JSONObject) = when (Trovafile.Proposta.entries.find { it.tipo == argomenti.optString("cosa") }) {
        Trovafile.Proposta.FOTO -> "Non proporre più di cercare fra le foto"
        Trovafile.Proposta.DOCUMENTI -> "Non proporre più di cercare fra i documenti"
        Trovafile.Proposta.ALTRE_FOTO -> "Non proporre più di aggiungere foto"
        null -> "Non proporre più di cercare fra foto o documenti"
    }

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val cosa = Trovafile.Proposta.entries.find { it.tipo == argomenti.optString("cosa") } ?: return EsitoAzione.NonRiuscita("Non ho capito quale")
        trovafile().rifiuta(cosa, 2, nelFilo = false)
        return EsitoAzione.Fatta(Trovafile.nonPropongo(cosa), cosa.tipo)
    }

    override suspend fun annulla(ricevuta: String): Boolean = true.also { trovafile().riproponi(ricevuta) }
}
