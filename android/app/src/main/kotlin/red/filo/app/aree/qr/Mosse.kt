package red.filo.app.aree.qr

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.net.wifi.WifiNetworkSuggestion
import android.os.Build
import android.os.PersistableBundle
import android.provider.CalendarContract
import android.provider.CalendarContract.Events
import android.provider.ContactsContract.CommonDataKinds.Email
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.provider.ContactsContract.CommonDataKinds.StructuredPostal
import android.provider.ContactsContract.CommonDataKinds.Website
import android.provider.ContactsContract.Data
import android.provider.ContactsContract.Intents.Insert
import android.provider.ContactsContract.RawContacts
import android.provider.Settings
import android.widget.Toast
import androidx.annotation.RequiresApi
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale
import red.filo.app.comune.archivio.RigaCodice.Fatto
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.pulito

/**
 * Cosa si può fare di un codice: la frase della riga e ciò che parte col tocco. [breve]: come si chiama in mezzo ad altri.
 * [intero]: tutto ciò che c'è scritto, come si può mostrare. [copia]: cosa va negli appunti, nullo se non si deve poter
 * copiare. [fai] dà ciò che è successo davvero, o nullo se niente.
 */
internal class Mossa(
    val frase: String,
    val evidenza: String?,
    val breve: String,
    intero: String,
    val copia: String?,
    val copiaSiChiama: String = "Copia",
    val segreta: Boolean = false,
    val cosa: CosaTrascinabile? = null,
    val fai: suspend () -> Fatto?,
) {
    /** Pulito qui, per ogni contenuto: un numero o un IBAN girato al contrario si leggerebbe diverso da quello che si copia. */
    val intero: String = intero.lines().joinToString("\n") { it.pulito() }
}

/** Da ciò che c'è scritto nel codice a ciò che se ne fa. Qui si apre soltanto: chiamare, salvare e pagare restano all'app che si apre. */
internal class Mosse(
    private val contesto: Context,
    private val davanti: Sguardo,
    /** Se nel telefono c'è chi lo apre. Le immagini delle prove un telefono non ce l'hanno. */
    private val siApre: (Intent) -> Boolean = { it.resolveActivity(contesto.packageManager) != null },
    private val adesso: () -> Long = System::currentTimeMillis,
) {
    fun di(testo: String): Mossa = when (val c = contenutoDi(testo)) {
        is Contenuto.Sito -> sito(c.indirizzo, c.indirizzo.frase)
        is Contenuto.Negozio -> con(
            "Apri il negozio" + c.app?.let { ": $it" }.orEmpty(), c.app, c.app ?: "il negozio", c.uri, Fatto.APERTO, "questo indirizzo del negozio",
            listOfNotNull(Intent(Intent.ACTION_VIEW, c.uri.toUri()), c.app?.let { Intent(Intent.ACTION_VIEW, "https://play.google.com/store/apps/details?id=$it".toUri()) }),
            Allegato.Link(c.uri),
        )
        is Contenuto.Wifi -> wifi(c)
        is Contenuto.Persona -> c.nome.pulito().taglia(NOME).let { nome ->
            val righe = c.telefoni + c.posta + listOfNotNull(listOfNotNull(c.ruolo, c.azienda).joinToString(", ").ifEmpty { null }) + c.dove + c.siti + listOfNotNull(c.nota)
            con("Aggiungi $nome ai contatti", nome, nome, (listOf(c.nome) + righe).joinToString("\n"), Fatto.PREPARATO, "questo contatto", listOf(contatto(c)))
        }
        is Contenuto.Telefono -> con("Chiama ${c.numero}", c.numero, c.numero, c.numero, Fatto.PREPARATO, "questo numero", listOf(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", c.numero, null))))
        is Contenuto.Sms -> con(
            "Scrivi a ${c.numeri.first()}${eAltri(c.numeri.size)}", c.numeri.first(), "un messaggio a ${c.numeri.first()}${eAltri(c.numeri.size)}", (c.numeri + listOfNotNull(c.testo)).joinToString("\n"),
            Fatto.PREPARATO, "questo messaggio", listOf(Intent(Intent.ACTION_SENDTO, Uri.fromParts("smsto", c.numeri.joinToString(";"), null)).putExtra("sms_body", c.testo)),
        )
        is Contenuto.Posta -> {
            val primo = c.a.first().pulito().taglia(NOME)
            val altri = eAltri(c.a.size + c.copia.size + c.nascosti.size)
            con(
                "Scrivi a $primo$altri", primo, "un'email a $primo$altri",
                (c.a + c.copia.map { "In copia: $it" } + c.nascosti.map { "In copia nascosta: $it" } + listOfNotNull(c.oggetto, c.testo)).joinToString("\n"), Fatto.PREPARATO, "questa email",
                listOf(
                    Intent(Intent.ACTION_SENDTO, "mailto:${c.a.joinToString(",") { Uri.encode(it, "@") }}".toUri()).putExtra(Intent.EXTRA_EMAIL, c.a.toTypedArray())
                        .putExtra(Intent.EXTRA_CC, c.copia.toTypedArray()).putExtra(Intent.EXTRA_BCC, c.nascosti.toTypedArray()).putExtra(Intent.EXTRA_SUBJECT, c.oggetto).putExtra(Intent.EXTRA_TEXT, c.testo),
                ),
            )
        }
        is Contenuto.Impegno -> impegno(c)
        is Contenuto.Luogo -> {
            val nome = c.nome?.pulito()?.taglia(NOME)?.ifEmpty { null }
            // Un indirizzo da cercare va dato intero: tagliato, le mappe ne troverebbero un altro.
            val cercato = if (c.punto == null) c.nome.orEmpty() else if (nome == null) c.punto else "${c.punto}($nome)"
            con(
                "Apri nelle mappe" + nome?.let { ": $it" }.orEmpty(), nome, nome ?: "un punto sulla mappa", listOfNotNull(c.nome, c.punto).joinToString("\n"), Fatto.APERTO, "questo punto",
                listOf(
                    Intent(Intent.ACTION_VIEW, "geo:${c.punto ?: "0,0"}?q=${Uri.encode(cercato)}".toUri()),
                    Intent(Intent.ACTION_VIEW, "https://www.google.com/maps/search/?api=1&query=${Uri.encode(c.punto ?: cercato, ",")}".toUri()),
                ),
            )
        }
        is Contenuto.Pagamento -> pagamento(c, testo)
        is Contenuto.Segreto -> con(
            "Codice per l'app degli accessi", null, "un codice di accesso", "È il segreto di un accesso in due passaggi: chi lo vede può entrare. Non lo scrivo da nessuna parte.", Fatto.APERTO,
            "questo codice di accesso", listOf(Intent(Intent.ACTION_VIEW, c.uri.toUri())), null, daCopiare = c.uri, segreta = true,
        )
        is Contenuto.Testo -> testo(c.testo)
    }

    private fun eAltri(quanti: Int) = when (quanti) { 1 -> ""; 2 -> " e a un altro"; else -> " e ad altri ${quanti - 1}" }

    private fun testo(testo: String): Mossa {
        val breve = testo.pulito().taglia(RIGA).ifEmpty { "un testo vuoto" }
        return Mossa("Copia $breve", breve, breve, testo, testo, cosa = CosaTrascinabile(breve, Allegato.Testo(testo))) { copia(testo, false); Fatto.COPIATO }
    }

    private fun sito(i: Indirizzo, frase: String): Mossa = con(
        frase, i.evidenza, i.inRiga, i.perIntero, Fatto.APERTO, "questo indirizzo",
        listOf(Intent(Intent.ACTION_VIEW, "${i.url}".toUri()).addCategory(Intent.CATEGORY_BROWSABLE)), Allegato.Link("${i.url}"), daCopiare = "${i.url}",
        // L'avviso sull'indirizzo resta anche qui: chi lo copia lo aprirà altrove.
        senza = "$frase · nessuna app lo apre: tocca per copiarlo" to i.evidenza,
    )

    /**
     * [intenti]: il primo che un'app sa aprire. Se nessuna lo sa, la riga lo dice, e il tocco copia. [allegato]: cosa diventa
     * sulla barra; senza, il testo intero.
     */
    private fun con(
        frase: String, evidenza: String?, breve: String, intero: String, fatto: Fatto, questo: String, intenti: List<Intent>, allegato: Allegato? = Allegato.Testo(intero),
        daCopiare: String = intero, segreta: Boolean = false, senza: Pair<String, String?> = "Nessuna app sul telefono apre $questo · Copia" to null,
    ): Mossa {
        val cosa = allegato?.let { CosaTrascinabile(breve, it) }
        val quale = intenti.firstOrNull(siApre)
            ?: return Mossa(senza.first, senza.second, breve, intero, daCopiare.takeIf { !segreta }, segreta = segreta, cosa = cosa) { copia(daCopiare, segreta); Fatto.COPIATO }
        return Mossa(frase, evidenza, breve, intero, daCopiare.takeIf { !segreta }, segreta = segreta, cosa = cosa) { if (apri(quale)) fatto else null }
    }

    private fun wifi(c: Contenuto.Wifi): Mossa {
        val rete = c.rete.pulito().taglia(NOME)
        val come = when {
            c.chiusa == Contenuto.Wifi.Chiusa.APERTA -> "Senza password: su una rete aperta altri possono vedere ciò che non è protetto."
            c.password != null -> "Password: ${c.password.pulito()}"
            else -> "La password non la tengo scritta: per averla di nuovo inquadra il codice."
        }
        return Mossa(
            "Collegati al Wi-Fi $rete", rete, "Wi-Fi $rete", "Rete: $rete\n$come", c.password ?: c.rete, if (c.password != null) "Copia la password" else "Copia il nome", c.password != null,
            CosaTrascinabile("Wi-Fi $rete", Allegato.Testo("La rete Wi-Fi $rete")),
        ) {
            if (Build.VERSION.SDK_INT >= 30 && chiedi(c)) Fatto.PREPARATO else aMano(c, rete)
        }
    }

    /** La domanda di Android, col suo sì: la rete la salva lui. Vuole sapere chi glielo chiede, e lo sa solo da una finestra aperta. */
    @RequiresApi(30)
    private fun chiedi(c: Contenuto.Wifi): Boolean {
        val rete = if (c.chiusa == Contenuto.Wifi.Chiusa.ALTRO) return false else suggerita(c) ?: return false
        return davanti.apri(Intent(Settings.ACTION_WIFI_ADD_NETWORKS).putParcelableArrayListExtra(Settings.EXTRA_WIFI_NETWORK_LIST, arrayListOf(rete)))
    }

    /** Dove Android non prende la rete da un'app, resta la strada di chi la scrive a mano: con la password già copiata. */
    private fun aMano(c: Contenuto.Wifi, rete: String): Fatto? {
        c.password?.let { copia(it, true, zitto = true) }
        val pannelli = listOfNotNull(Settings.Panel.ACTION_WIFI.takeIf { Build.VERSION.SDK_INT >= 29 }, Settings.ACTION_WIFI_SETTINGS)
        if (pannelli.none { apri(Intent(it)) }) return null
        avvisa(if (c.password != null) "Password copiata: scegli $rete e incollala" else "Scegli $rete")
        return Fatto.PREPARATO
    }

    /** Nullo se Android non accetta quella password: una fatta solo di segni strani, o più corta di otto. */
    @RequiresApi(30)
    private fun suggerita(c: Contenuto.Wifi): WifiNetworkSuggestion? = runCatching {
        WifiNetworkSuggestion.Builder().setSsid(c.rete).setIsHiddenSsid(c.nascosta).apply {
            when (c.chiusa) {
                Contenuto.Wifi.Chiusa.WPA -> setWpa2Passphrase(c.password!!)
                Contenuto.Wifi.Chiusa.WPA3 -> setWpa3Passphrase(c.password!!)
                else -> Unit
            }
        }.build()
    }.getOrNull()

    private fun contatto(c: Contenuto.Persona) = Intent(Insert.ACTION).setType(RawContacts.CONTENT_TYPE).apply {
        putExtra(Insert.NAME, c.nome)
        putExtra(Insert.COMPANY, c.azienda)
        putExtra(Insert.JOB_TITLE, c.ruolo)
        putExtra(Insert.NOTES, c.nota)
        // I posti col nome sono contati: ciò che non ci sta va nelle righe libere, quante ne servono.
        val righe = arrayListOf<ContentValues>()
        fun metti(valori: List<String>, tipo: String, colonna: String, vararg posti: String) {
            posti.zip(valori).forEach { (dove, valore) -> putExtra(dove, valore) }
            valori.drop(posti.size).mapTo(righe) { ContentValues().apply { put(Data.MIMETYPE, tipo); put(colonna, it) } }
        }
        metti(c.telefoni, Phone.CONTENT_ITEM_TYPE, Phone.NUMBER, Insert.PHONE, Insert.SECONDARY_PHONE, Insert.TERTIARY_PHONE)
        metti(c.posta, Email.CONTENT_ITEM_TYPE, Email.ADDRESS, Insert.EMAIL, Insert.SECONDARY_EMAIL, Insert.TERTIARY_EMAIL)
        metti(c.dove, StructuredPostal.CONTENT_ITEM_TYPE, StructuredPostal.FORMATTED_ADDRESS, Insert.POSTAL)
        metti(c.siti, Website.CONTENT_ITEM_TYPE, Website.URL)
        if (righe.isNotEmpty()) putParcelableArrayListExtra(Insert.DATA, righe)
    }

    private fun impegno(c: Contenuto.Impegno): Mossa {
        val titolo = c.titolo?.pulito()?.taglia(NOME)?.ifEmpty { null }
        // Un giorno intero, per ZXing come per il calendario, comincia a mezzanotte di Greenwich.
        val zona = if (c.tuttoIlGiorno) ZoneOffset.UTC else ZoneId.systemDefault()
        val anno = Instant.ofEpochMilli(adesso()).atZone(ZoneId.systemDefault()).year
        fun detto(quando: Long) = Instant.ofEpochMilli(quando).atZone(zona).let { it.format(DateTimeFormatter.ofPattern("d MMMM" + (if (it.year != anno) " yyyy" else "") + if (c.tuttoIlGiorno) "" else " H:mm", Locale.ITALIAN)) }
        val quando = detto(c.inizio)
        // Con un orologio che il telefono non conosce l'ora resta com'è scritta, e chi la salva deve saperlo.
        val altrove = c.oraDi?.pulito()?.taglia(NOME)?.let { " · ora di $it, non so convertirla" }.orEmpty()
        val intento = Intent(Intent.ACTION_INSERT, Events.CONTENT_URI).putExtra(Events.TITLE, c.titolo).putExtra(Events.EVENT_LOCATION, c.dove).putExtra(Events.DESCRIPTION, c.nota)
            .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, c.inizio)
        if (c.fine != null) intento.putExtra(CalendarContract.EXTRA_EVENT_END_TIME, c.fine)
        if (c.tuttoIlGiorno) intento.putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, true)
        if (c.ripete != null) intento.putExtra(Events.RRULE, c.ripete)
        return con(
            "Metti in calendario: ${listOfNotNull(titolo, quando).joinToString(", ")}$altrove", titolo ?: quando, titolo ?: "un impegno del $quando",
            listOfNotNull(c.titolo, quando + c.fine?.takeIf { !c.tuttoIlGiorno }?.let { " – ${detto(it)}" }.orEmpty() + altrove, c.ripete?.let { "Si ripete" }, c.dove, c.nota).joinToString("\n"),
            Fatto.PREPARATO, "questo evento", listOf(intento),
        )
    }

    /** L'app fatta per quel pagamento, poi quella che Android sa per quell'indirizzo, poi la pagina. Importo e destinatario li dice lei. */
    private fun pagamento(c: Contenuto.Pagamento, testo: String): Mossa {
        val gestore = contesto.packageManager
        fun nome(pacchetto: String) = runCatching { gestore.getApplicationLabel(gestore.getApplicationInfo(pacchetto, 0)).toString() }.getOrDefault(pacchetto)
        val sua = c.pacchetti.firstOrNull { gestore.getLaunchIntentForPackage(it) != null }
        val vista = c.uri?.let { Intent(Intent.ACTION_VIEW, it.toUri()) }
        if (sua != null) {
            // L'indirizzo va a lei sola: con due app che lo aprono Android chiederebbe quale, e la riga ha già detto questa.
            val intenti = listOfNotNull(vista?.let { Intent(it).setPackage(sua) }, gestore.getLaunchIntentForPackage(sua))
            return con("QR di pagamento · Apri ${nome(sua)}", nome(sua), "un pagamento", testo, Fatto.APERTO, "questo pagamento", intenti)
        }
        if (c.sito != null) return sito(c.sito, "QR di pagamento · ${c.sito.frase}")
        val altra = vista?.resolveActivity(gestore)?.packageName?.takeIf { it != "android" }
        val chi = altra?.let(::nome) ?: "un'app che lo sa fare"
        return con("QR di pagamento · Apri $chi", chi, "un pagamento", testo, Fatto.APERTO, "questo pagamento", listOfNotNull(vista))
    }

    private fun apri(intento: Intent): Boolean = try {
        contesto.startActivity(intento.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    } catch (_: ActivityNotFoundException) {
        false
    } catch (_: SecurityException) { // C'è, ma il produttore del telefono non la lascia aprire a nessuno.
        false
    }

    /** Una cosa [segreta] Android non la mostra nell'anteprima degli appunti. */
    fun copia(testo: String, segreta: Boolean, zitto: Boolean = false) {
        val dati = ClipData.newPlainText("QR", testo)
        if (segreta) dati.description.extras = PersistableBundle().apply { putBoolean(if (Build.VERSION.SDK_INT >= 33) ClipDescription.EXTRA_IS_SENSITIVE else "android.content.extra.IS_SENSITIVE", true) }
        contesto.getSystemService(ClipboardManager::class.java).setPrimaryClip(dati)
        // Da Android 13 lo dice il telefono.
        if (!zitto && Build.VERSION.SDK_INT < 33) avvisa("Copiato")
    }

    fun avvisa(testo: String) = ContextCompat.getMainExecutor(contesto).execute { Toast.makeText(contesto, testo, Toast.LENGTH_LONG).show() }

    fun condividi(mossa: Mossa) {
        // Una password da sola non dice di quale rete è.
        val testo = if (mossa.segreta) mossa.intero else mossa.copia ?: return
        apri(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, testo), null))
    }

    private companion object {
        const val NOME = 60
        const val RIGA = 90
    }
}

/** Ciò che di un codice si può tenere scritto: di una rete il nome, di un segreto niente. */
internal fun daTenere(testo: String): String? = when (val c = contenutoDi(testo)) {
    is Contenuto.Segreto -> null
    is Contenuto.Wifi -> "WIFI:S:${c.rete.replace(Regex("""[\\;,":]""")) { "\\${it.value}" }};" + (if (c.chiusa == Contenuto.Wifi.Chiusa.APERTA) "T:nopass" else "T:WPA") + ";;"
    else -> testo
}
