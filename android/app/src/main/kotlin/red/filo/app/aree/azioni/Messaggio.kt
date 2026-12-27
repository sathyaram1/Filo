package red.filo.app.aree.azioni

import android.content.Intent
import android.net.Uri
import androidx.core.net.toUri
import org.json.JSONObject
import red.filo.app.comune.contratti.Anteprima
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.Parametro.Tipo
import red.filo.app.comune.contratti.Seguito

// Messaggi e chiamate si preparano e basta: l'ultimo tasto è di chi scrive, e Android non dice se l'ha toccato.

private enum class Chat(val nome: String, val pacchetti: List<String>) {
    WHATSAPP("WhatsApp", listOf("com.whatsapp", "com.whatsapp.w4b")),
    TELEGRAM("Telegram", listOf("org.telegram.messenger", "org.telegram.messenger.web", "org.thunderdog.challegram")),
    SMS("SMS", emptyList()),
    ;

    val chiave get() = name.lowercase()
    val con get() = if (this == SMS) "Con un SMS" else "Con $nome"
}

internal class PreparaMessaggio(telefono: Telefono) : AzioneVersoQualcuno(telefono) {
    override val nome = "prepara_messaggio"
    override val descrizione = "Apre WhatsApp, gli SMS o Telegram sulla persona giusta col testo già scritto. Non lo manda: lo fa l'utente, e Filo non sa se l'ha fatto."
    override val parametri = listOf(
        Parametro("persona", "Il nome come sta in rubrica, o il numero. Vuoto per un gruppo", obbligatorio = false),
        Parametro("testo", "Il messaggio, scritto come lo scriverebbe l'utente"),
        Parametro("app", "Solo se l'utente ne nomina una", obbligatorio = false, scelte = Chat.entries.map { it.chiave }),
        Parametro("gruppo", "Il nome del gruppo, se il messaggio va a un gruppo", Tipo.TESTO, obbligatorio = false),
    )
    override val costo = Costo.SI_DISFA

    private fun installata(chat: Chat) = chat.pacchetti.find(telefono::ce)
    private fun cE(chat: Chat) = chat == Chat.SMS || installata(chat) != null
    private fun chiesta(a: JSONObject) = Chat.entries.find { it.chiave == a.testo("app") }

    override fun aMano(argomenti: JSONObject) = argomenti.seguito("Scegli tu a chi", A_MANO to true)
    override fun preferito(numeri: List<Numero>) = numeri.find { it.cellulare } ?: numeri.first()

    override suspend fun anteprima(argomenti: JSONObject): Anteprima? {
        val testo = argomenti.testo("testo") ?: return null
        val su = chiesta(argomenti)?.let { " su ${it.nome}" }.orEmpty()
        argomenti.testo("gruppo")?.let { return Anteprima("Messaggio per il gruppo $it$su: «$testo»", "Prepara", argomenti) }
        val chi = (trova(argomenti) as? Trovato.Uno)?.chi
        val a = chi?.let { listOfNotNull(it.nome, rubrica.leggibile(it.numero)).joinToString(", ") } ?: argomenti.testo("persona") ?: return null
        return Anteprima("Messaggio per $a$su: «$testo»", "Prepara", if (chi == null) argomenti else argomenti.fissato(chi))
    }

    override suspend fun fai(argomenti: JSONObject): EsitoAzione {
        val testo = argomenti.testo("testo") ?: return EsitoAzione.NonRiuscita("Cosa scrivo? Aggiungi il messaggio alla richiesta")
        val chiesta = chiesta(argomenti)
        if (chiesta != null && !cE(chiesta)) {
            val altre = Chat.entries.filter { it != chiesta && cE(it) }.sortedByDescending { it == Chat.SMS }
            return EsitoAzione.NonRiuscita(
                "${chiesta.nome} non c'è su questo telefono",
                altre.map { argomenti.seguito(if (it == Chat.SMS) "Scrivi un SMS" else it.con, "app" to it.chiave) },
            )
        }
        val gruppo = argomenti.testo("gruppo")
        if (gruppo != null || argomenti.siNo(A_MANO) == true) return scegliLa(argomenti, testo, gruppo, chiesta)

        val chi = when (val t = trova(argomenti)) {
            is Trovato.No -> return t.esito
            is Trovato.Uno -> t.chi
        }
        val chat = chiesta
            ?: Chat.entries.find { it.chiave == uso.ultimoModo(chi.uso) }?.takeIf(::cE)
            ?: listOf(Chat.WHATSAPP, Chat.SMS).first(::cE)
        val fissi = argomenti.fissato(chi).con("app" to chat.chiave, AL_POSTO_DI to null)
        val altre = Chat.entries.filter { it != chat && cE(it) }.map { fissi.seguito(it.con, "app" to it.chiave) }
        val aperto = telefono.apri(*listOfNotNull(sullaPersona(chat, chi.numero, testo), soloTesto(chat, testo)).toTypedArray())
            ?: return EsitoAzione.NonRiuscita(if (chat == Chat.SMS) "Su questo telefono non c'è un'app per gli SMS" else "${chat.nome} non si è aperto", altre + aMano(argomenti))
        segna(argomenti, chi, chat.chiave)
        val a = (chi.nome ?: rubrica.leggibile(chi.numero)) + chi.nota
        val frase = if (aperto.action == Intent.ACTION_SEND) "Testo pronto in ${chat.nome}, scegli tu $a dall'elenco: «$testo»"
        else "Preparato per $a${if (chi.indovinato) ", la persona a cui scrivi di più," else ""} su ${chat.nome}: «$testo»"
        val riapri = fissi.riapri(chi)
        return EsitoAzione.Fatta(frase, tocco = riapri, seguiti = cambia(fissi.con(AL_POSTO_DI to null), chi) + riapri + altre)
    }

    /** Nessuna di queste app si fa dire da fuori quale gruppo: si apre la sua scelta delle chat, col testo pronto. */
    private suspend fun scegliLa(argomenti: JSONObject, testo: String, gruppo: String?, chiesta: Chat?): EsitoAzione {
        val chat = chiesta ?: listOf(Chat.WHATSAPP, Chat.TELEGRAM, Chat.SMS).first(::cE)
        val intento = soloTesto(chat, testo) ?: Intent(Intent.ACTION_SENDTO, "smsto:".toUri()).putExtra("sms_body", testo)
        val generico = Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, testo), null)
        val aperto = telefono.apri(intento, generico) ?: return EsitoAzione.NonRiuscita("Su questo telefono nessuna app prende un messaggio")
        val dove = if (aperto === intento) " in ${chat.nome}" else ""
        val riapri = argomenti.seguito("Apri", resta = true)
        val frase = if (gruppo == null) "Testo pronto$dove, scegli tu a chi: «$testo»" else "Testo pronto$dove. Il gruppo da qui non si può aprire, scegli tu $gruppo dall'elenco: «$testo»"
        return EsitoAzione.Fatta(frase, tocco = riapri, seguiti = listOf(riapri))
    }

    private fun sullaPersona(chat: Chat, numero: String, testo: String): Intent {
        val cifre = numero.removePrefix("+")
        return when (chat) {
            Chat.WHATSAPP -> Intent(Intent.ACTION_VIEW, "whatsapp://send?phone=$cifre&text=${Uri.encode(testo)}".toUri()).setPackage(installata(chat))
            Chat.TELEGRAM -> Intent(Intent.ACTION_VIEW, "tg://resolve?phone=$cifre&text=${Uri.encode(testo)}".toUri()).setPackage(installata(chat))
            Chat.SMS -> Intent(Intent.ACTION_SENDTO, "smsto:$numero".toUri()).putExtra("sms_body", testo)
        }
    }

    private fun soloTesto(chat: Chat, testo: String): Intent? =
        installata(chat)?.let { Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, testo).setPackage(it) }
}

internal class PreparaChiamata(telefono: Telefono) : AzioneVersoQualcuno(telefono) {
    override val nome = "prepara_chiamata"
    override val descrizione = "Apre il telefono col numero già composto. Non fa partire la chiamata: la fa l'utente."
    override val parametri = listOf(
        Parametro("persona", "Il nome come sta in rubrica, o il numero"),
        Parametro("nota", "Chi è, se è solo un numero e l'utente l'ha detto: «cliente nuovo»", obbligatorio = false),
    )
    override val costo = Costo.SI_DISFA

    override fun aMano(argomenti: JSONObject) = argomenti.seguito("Apri il telefono", A_MANO to true)
    override fun preferito(numeri: List<Numero>) = numeri.find { it.cellulare } ?: numeri.first()

    private fun detto(chi: Destinatario, a: JSONObject) = listOfNotNull(rubrica.leggibile(chi.numero) + chi.nota, chi.nome ?: a.testo("nota")).joinToString(", ")

    override suspend fun anteprima(argomenti: JSONObject): Anteprima? {
        val chi = (trova(argomenti) as? Trovato.Uno)?.chi
        val a = chi?.let { detto(it, argomenti) } ?: argomenti.testo("persona") ?: return null
        return Anteprima("Comporre il numero: $a", "Prepara", if (chi == null) argomenti else argomenti.fissato(chi))
    }

    override suspend fun fai(argomenti: JSONObject): EsitoAzione {
        if (argomenti.siNo(A_MANO) == true) {
            return if (telefono.apri(Intent(Intent.ACTION_DIAL)) == null) SENZA_TELEFONO else EsitoAzione.Fatta("Aperto il telefono")
        }
        val chi = when (val t = trova(argomenti)) {
            is Trovato.No -> return t.esito
            is Trovato.Uno -> t.chi
        }
        telefono.apri(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", chi.numero, null))) ?: return SENZA_TELEFONO
        segna(argomenti, chi, "chiamata")
        val riapri: Seguito = argomenti.riapri(chi)
        val frase = "Numero pronto: ${detto(chi, argomenti)}" + if (chi.indovinato) ", la persona che usi di più" else ""
        return EsitoAzione.Fatta(frase, tocco = riapri, seguiti = cambia(argomenti.con(AL_POSTO_DI to null), chi) + riapri)
    }

    private companion object {
        val SENZA_TELEFONO = EsitoAzione.NonRiuscita("Su questo telefono non c'è un'app per chiamare")
    }
}
