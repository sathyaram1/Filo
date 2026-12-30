package red.filo.app.aree.file

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.provider.DocumentsContract
import android.widget.Toast
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.painter.Painter
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.archivio.RigaScelta.Companion.RIFIUTI
import red.filo.app.comune.archivio.RigaScelta.Dove
import red.filo.app.comune.archivio.RigaScelta.Gesto
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.EsitoAnnulla
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.RigaInPiu
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.Trovate
import red.filo.app.comune.contratti.Trovatore
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.comune.esegui
import red.filo.app.comune.normalizza
import red.filo.app.comune.pesoInFrase

/** Una cosa da dire sotto i risultati di una frase, finché quella resta scritta: un file che non si apre, un nome cambiato. */
internal class Avviso(val frase: String, val riga: RigaInPiu)

/** I file fra i risultati: cosa mostrare per una frase, e cosa si può fare di ognuno. */
internal class Trovafile(private val servizi: Servizi, private val adesso: () -> Long = System::currentTimeMillis) : Trovatore {
    val indice = Indice(servizi, adesso)
    private val contesto get() = servizi.contesto

    override val nome = FONTE
    override val cambi get() = indice.cambi

    private val _avviso = MutableStateFlow<Avviso?>(null)
    val avviso = _avviso.asStateFlow()

    /** Ciò che si è imparato dalle scelte: per una frase il file giusto, e quante volte ogni proposta è stata rifiutata. */
    private class Imparate(val scelti: Map<String, String> = emptyMap(), val rifiuti: Map<String, Int> = emptyMap())

    @Volatile
    private var imparate = Imparate()

    fun avvia() {
        servizi.ambito.launch(Dispatchers.Default) {
            val scelte = servizi.archivio.scelte().di(Dove.RICERCA)
            impara(scelte.first())
            launch { scelte.collect(::impara) }
            launch { servizi.bozza.contenuto.collect { if (it.testo.isEmpty()) via = null } }
            servizi.impostazioni.flusso(File.ACCESO).collect { acceso -> if (acceso) indice.accendi() else indice.spegni() }
        }
    }

    private fun impara(scelte: List<RigaScelta>) {
        val scelti = HashMap<String, String>()
        for (s in scelte) {
            val frase = s.frase?.let(::normalizza) ?: continue
            if (!s.cosa.startsWith(PREFISSO)) { if (s.scelta == Gesto.APERTA) scelti.remove(frase); continue }
            if (s.scelta == Gesto.APERTA) scelti[frase] = s.cosa.removePrefix(PREFISSO)
            if (s.scelta == Gesto.SBAGLIATA && scelti[frase] == s.cosa.removePrefix(PREFISSO)) scelti.remove(frase)
        }
        imparate = Imparate(scelti, scelte.filter { it.scelta == Gesto.RIFIUTATA && it.tipo != null }.groupingBy { it.tipo!! }.eachCount())
        val prima = indice.nascosti
        indice.nascosti = scelte.filter { it.scelta == Gesto.ESCLUSA && it.cosa.startsWith(PREFISSO) }.mapTo(HashSet()) { it.cosa.removePrefix(PREFISSO) }
        if (prima != indice.nascosti) indice.cambiato()
    }

    fun oggi(): LocalDate = Instant.ofEpochMilli(adesso()).atZone(ZoneId.systemDefault()).toLocalDate()
    fun file(chiave: String): FileNoto? = indice.adessoCe?.perChiave?.get(chiave)
    fun leggiFrase(testo: String) = capisci(testo, oggi(), indice.adessoCe?.provenienze.orEmpty())

    /** Tutti quelli che rispondono a [testo], per chi li mostra uno sotto l'altro. */
    fun tutti(testo: String): Pair<Frase, Cercati> {
        val frase = leggiFrase(testo)
        val dove = indice.adessoCe ?: return frase to Cercati.NIENTE
        val cercati = cerca(frase, dove, indice::prime, indice.vocabolario, indice::siVede)
        return frase to imparato(testo, frase, cercati, nascosto(testo, dove))
    }

    /** Il file già scelto con queste stesse parole viene per primo, e quello nascosto torna se se ne scrive il nome intero. */
    private fun imparato(testo: String, frase: Frase, cercati: Cercati, nascosto: FileNoto?): Cercati {
        // «Il pdf di ieri» domani vuol dire un altro file, e «foto da WhatsApp» vuole le ultime: lì ciò che si era scelto non vale per sempre.
        val dura = frase.parole.isNotEmpty() && !frase.lUltimo
        val scelto = imparate.scelti[normalizza(testo)]?.let(::file)?.takeIf { s -> indice.siVede(s) && dura && (frase.quando == null || cercati.file.any { it.file === s }) }
        if (scelto == null) return if (nascosto == null) cercati else Cercati(listOf(FileTrovato(nascosto, 0, emptyList())) + cercati.file, cercati.cadute, false)
        val suo = cercati.file.find { it.file.id == scelto.id } ?: FileTrovato(scelto, 0, emptyList())
        return Cercati(listOf(suo) + cercati.file.filter { it !== suo }, cercati.cadute, !frase.chiedeAltro)
    }

    private fun nascosto(testo: String, dove: Istantanea): FileNoto? {
        if (indice.nascosti.isEmpty()) return null
        val scritto = normalizza(testo)
        return dove.tutti.firstOrNull { !indice.siVede(it) && (it.paroleNome.drop(1) == scritto || normalizza(it.nome.substringBeforeLast('.')) == scritto) }
    }

    override fun cerca(testo: String): Trovate {
        if (testo.isBlank()) return Trovate()
        // Detto una volta sotto la sua frase, non a chi la riscrive domani.
        if (_avviso.value?.frase.let { it != null && it != testo }) _avviso.value = null
        val frase = leggiFrase(testo)
        if (!indice.acceso) return if (!frase.seNeParla) Trovate() else Trovate(seNeParla = true, sopra = listOf(RigaInPiu(SPENTA, seNonCEAltro = true, icona = { segno(SegnoDiFile.FOGLIO) }) { servizi.impostazioni.scrivi(File.ACCESO, true) }))
        val dove = indice.adessoCe
        if (dove == null || dove.vista != indice.vista()) indice.guardaPresto()

        val (_, cercati) = tutti(testo)
        val scelto = imparate.scelti[normalizza(testo)] == cercati.file.firstOrNull()?.file?.chiave && cercati.file.isNotEmpty()
        val seNeParla = frase.seNeParla || scelto
        val visti = cercati.file.take(if (seNeParla) IN_VISTA else IN_FONDO)
        val voci = visti.map { voce(it) }
        val accesa = voci.firstOrNull()?.takeIf { cercati.chiaro && !frase.chiedeAltro }
        val avviso = _avviso.value?.takeIf { it.frase == testo }?.riga
        if (!frase.seNeParla) return Trovate(voci, seNeParla, accesa, listOfNotNull(avviso))

        val permesso = permessoCheManca(frase, indice.vista())
        val sotto = listOfNotNull(avviso, aggiungiFoto(frase, testo),aChePunto(frase, dove))
        val sopra = buildList {
            if (dove != null && permesso == null && cercati.file.isEmpty()) {
                // Dal basso in su: chi legge comincia da «Non trovo».
                if (frase.dallaPosta) add(RigaInPiu("Della posta vedo solo gli allegati scaricati"))
                add(RigaInPiu(nonTrovo(frase)))
            }
            if (cercati.file.isNotEmpty()) senza(frase, cercati.cadute)?.let { add(RigaInPiu(it)) }
            altri(frase, cercati.file.size - visti.size)?.let { add(RigaInPiu(it, icona = { segno((frase.cercato?.generi?.singleOrNull() ?: Genere.PDF).segno) }) { servizi.navigazione.apri(File.TROVATI, testo) }) }
            permesso?.let { propone(it, testo) }?.let(::add)
        }
        return Trovate(voci, true, accesa, sotto, sopra)
    }

    // Cosa si legge attorno ai file.

    fun nonTrovo(frase: Frase) = "Non trovo ${frase.descritta()}${conLeParole(frase.parole)} fra i file del telefono"
    private fun conLeParole(parole: List<String>) = if (parole.isEmpty()) "" else " con “${parole.joinToString(" ")}”"

    /** «Foto di sabato · non so cercare “bagno” dentro le foto». Una parola di tre lettere forse si sta ancora scrivendo. */
    fun senza(frase: Frase, cadute: List<String>): String? {
        val dette = cadute.filter { it.length >= 4 }.ifEmpty { return null }
        val inizio = frase.descritta().replaceFirstChar { it.uppercase() }
        val dentro = frase.cercato?.dentro
        val quali = dette.joinToString(" ")
        return if (dentro != null) "$inizio · non so cercare “$quali” dentro $dentro" else "$inizio · in nessuno c'è scritto “$quali”"
    }

    private fun altri(frase: Frase, quanti: Int): String? = when {
        quanti <= 0 -> null
        quanti == 1 -> (if (diGenereFemminile(frase)) "Un'altra " else "Un altro ") + frase.descritta(uno = true)
        else -> (if (diGenereFemminile(frase)) "Altre " else "Altri ") + "${conIPunti(quanti)} ${frase.descritta()}"
    }

    private fun diGenereFemminile(frase: Frase) = frase.cercato?.femminile == true

    private fun aChePunto(frase: Frase, dove: Istantanea?): RigaInPiu? {
        if (dove == null) return if (indice.vista().niente) null else RigaInPiu("Sto guardando che file ci sono")
        if (!dove.vista.documenti || frase.parole.isEmpty() || frase.cercato?.dentro != null) return null
        val (letti, tutti) = indice.aChePunto()
        return if (letti >= tutti) null else RigaInPiu("Sto ancora leggendo i documenti: ${conIPunti(letti)} di ${conIPunti(tutti)}")
    }

    fun voce(trovato: FileTrovato): VoceDiRicerca {
        val file = trovato.file
        val pezzo = trovato.nelTesto.takeIf { it.isNotEmpty() }?.let { parole -> indice.prime(file)?.let { pezzoAttorno(it.testo, parole) } }
        val quando = listOfNotNull(giornoInParole(file.giorno, oggi()), file.da).joinToString(" · ")
        val sotto = (pezzo ?: quando) + if (indice.siVede(file)) "" else " · nascosto"
        return VoceDiRicerca(FONTE, file.chiave, TipoDiVoce.FILE, file.nome, sotto, parole = emptyList(), apri = Apertura.Intento(vedi(file).toUri(Intent.URI_INTENT_SCHEME)))
    }

    // I permessi. Si propongono solo a chi sta cercando un file che Filo non può vedere.

    /** [tipo]: con che nome si contano i rifiuti. In tabella: non si cambia più. */
    enum class Proposta(val tipo: String, val permesso: Permesso) {
        FOTO("cerca_foto", Permesso.FOTO),
        DOCUMENTI("cerca_documenti", Permesso.FOTO_E_FILE),
        ALTRE_FOTO("aggiungi_foto", Permesso.FOTO),
    }

    /** La proposta appena mandata via, e sotto quale frase: scrivendone altre lettere non deve tornare. */
    @Volatile
    private var via: Pair<Proposta, String>? = null

    private fun rifiutata(cosa: Proposta, testo: String) = (imparate.rifiuti[cosa.tipo] ?: 0) >= RIFIUTI ||
        via?.let { (quale, frase) -> quale == cosa && (testo.startsWith(frase) || frase.startsWith(testo)) } == true

    private fun permessoCheManca(frase: Frase, vista: Vista): Proposta? {
        val vuoleFoto = frase.cercato in setOf(Cercato.FOTO, Cercato.VIDEO, Cercato.SCREENSHOT) || (frase.cercato == null && frase.parole.none(frase::carta) && !vista.vedeFoto)
        val manca = if (vuoleFoto) Proposta.FOTO.takeIf { !vista.vedeFoto } else Proposta.DOCUMENTI.takeIf { !vista.documenti }
        return manca
    }

    /** Per la pagina di Filo, dove restano anche dopo i rifiuti. */
    fun permessiDaDare(): List<Proposta> = indice.vista().let { vista ->
        listOfNotNull(
            Proposta.FOTO.takeIf { !vista.vedeFoto || vista.foto == StatoPermesso.NEGATO }, Proposta.ALTRE_FOTO.takeIf { vista.soloAlcune }, Proposta.DOCUMENTI.takeIf { !vista.documenti },
        )
    }

    fun testoDi(cosa: Proposta) = if (cosa == Proposta.ALTRE_FOTO) SOLO_QUELLE else "${cosa.permesso.motivo} · restano sul telefono"

    private fun propone(cosa: Proposta, testo: String): RigaInPiu? {
        if (rifiutata(cosa, testo)) return null
        val vista = indice.vista()
        val dettaglio = if (cosa != Proposta.DOCUMENTI) null else "Accendi l'interruttore · " + when {
            !vista.vedeFoto && vista.foto == StatoPermesso.NEGATO -> "le foto restano fuori"
            vista.soloAlcune -> "le altre foto restano fuori"
            else -> "apre anche le foto"
        }
        val spiega = if (cosa == Proposta.DOCUMENTI) {
            "Per i documenti salvati dalle altre app Android ha un permesso solo, «Accesso a tutti i file»: nella pagina che si apre accendi l'interruttore per Filo. " +
                "Filo legge nomi, date, cartelle e le prime righe dei documenti, per trovarli. Resta tutto sul telefono."
        } else {
            "Filo guarda nome, data e cartella di foto e video, per trovarli quando li cerchi. Restano sul telefono."
        }
        return riga(cosa, dettaglio, spiega)
    }

    private fun aggiungiFoto(frase: Frase, testo: String): RigaInPiu? {
        if (frase.cercato?.generi?.any { it == Genere.FOTO || it == Genere.VIDEO } != true || !indice.vista().soloAlcune || rifiutata(Proposta.ALTRE_FOTO, testo)) return null
        return riga(Proposta.ALTRE_FOTO, null, "Android mostra a Filo solo le foto e i video che hai scelto. Tocca per sceglierne altri, o per darli tutti.")
    }

    private fun riga(cosa: Proposta, dettaglio: String?, spiega: String): RigaInPiu {
        val testo = testoDi(cosa)
        val menu = Menu(testo, spiega, listOf(VoceDiMenu("Non dirmelo più") { ricorda { rifiuta(cosa, RIFIUTI) } }))
        val segno = if (cosa == Proposta.DOCUMENTI) SegnoDiFile.FOGLIO else SegnoDiFile.FOTO
        return RigaInPiu(testo, dettaglio, menu, icona = { segno(segno) }, alVia = { ricorda { rifiuta(cosa, 1) } }) { chiedi(cosa) }
    }

    suspend fun chiedi(cosa: Proposta) {
        val risposta = servizi.permessi.chiedi(cosa.permesso)
        withContext(Dispatchers.Default) {
            when {
                cosa == Proposta.ALTRE_FOTO -> Unit
                risposta == StatoPermesso.DATO || risposta == StatoPermesso.IN_PARTE -> servizi.archivio.scelte().togliRifiuti(cosa.tipo)
                else -> rifiuta(cosa, 1)
            }
            indice.guarda()
            indice.cambiato()
        }
    }

    /** Un rifiuto; al secondo Filo smette, e nel filo resta come rimetterlo. */
    suspend fun rifiuta(cosa: Proposta, volte: Int, nelFilo: Boolean = true) {
        via = servizi.bozza.contenuto.value.testo.ifEmpty { null }?.let { cosa to it }
        val prima = imparate.rifiuti[cosa.tipo] ?: 0
        repeat(volte) { servizi.archivio.scelte().aggiungi(RigaScelta(quando = adesso(), dove = Dove.RICERCA, scelta = Gesto.RIFIUTATA, cosa = cosa.tipo, tipo = cosa.tipo)) }
        impara(servizi.archivio.scelte().di(Dove.RICERCA).first())
        indice.cambiato()
        if (nelFilo && prima < RIFIUTI && prima + volte >= RIFIUTI) servizi.filo.aggiungi(CosaNelFilo.Azione(nonPropongo(cosa), Disfa(NON_PROPORRE, cosa.tipo)))
    }

    suspend fun riproponi(tipo: String) {
        via = null
        servizi.archivio.scelte().togliRifiuti(tipo)
        impara(servizi.archivio.scelte().di(Dove.RICERCA).first())
        indice.cambiato()
    }

    fun ricorda(cosa: suspend () -> Unit) = servizi.ambito.launch(Dispatchers.Default) { cosa() }.let {}

    // Cosa si può fare di un file.

    override fun apri(voce: VoceDiRicerca) = apri(voce, servizi.bozza.contenuto.value.testo)

    fun apri(voce: VoceDiRicerca, frase: String): Boolean {
        val file = seCeAncora(voce.chiave) ?: return false
        return try {
            contesto.startActivity(vedi(file).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            true
        } catch (_: ActivityNotFoundException) {
            avvisa(frase, RigaInPiu("$NESSUNA_APP · Condividi", icona = { segno(file.genere.segno) }) { condividi(file) })
            false
        } catch (_: SecurityException) {
            sparito()
            false
        }
    }

    private fun vedi(file: FileNoto) = Intent(Intent.ACTION_VIEW).setDataAndType(file.indirizzo, file.tipo).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)

    fun avvisa(frase: String, riga: RigaInPiu) {
        _avviso.value = Avviso(frase, riga)
        indice.cambiato()
    }

    /** Fra l'elenco e il dito può essere passato chi l'ha cancellato: si guarda prima di farne qualcosa. */
    private fun seCeAncora(chiave: String): FileNoto? = file(chiave)?.takeIf(indice.telefono::ceAncora) ?: null.also { sparito() }

    fun sparito() {
        Toast.makeText(contesto, NON_CE_PIU, Toast.LENGTH_LONG).show()
        indice.guardaPresto()
    }

    fun condividi(file: FileNoto) {
        val manda = Intent(Intent.ACTION_SEND).setType(file.tipo).putExtra(Intent.EXTRA_STREAM, file.indirizzo).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        // Senza questo il permesso di leggere non passa all'app scelta.
        manda.clipData = ClipData.newRawUri(null, file.indirizzo)
        contesto.startActivity(Intent.createChooser(manda, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION))
    }

    /** Nullo se nessuna app di questo telefono sa mostrare una cartella: allora la voce non c'è. */
    private fun cartella(file: FileNoto): Intent? {
        val dove = if (file.volume == Telefono.PRINCIPALE) "primary" else file.volume.uppercase(Locale.ROOT)
        val uri = DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "$dove:${file.cartella.trimEnd('/')}")
        return Intent(Intent.ACTION_VIEW).setDataAndType(uri, DocumentsContract.Document.MIME_TYPE_DIR).takeIf { it.resolveActivity(contesto.packageManager) != null }
    }

    override fun menu(voce: VoceDiRicerca): Menu = menu(voce, servizi.bozza.contenuto.value.testo)

    fun menu(voce: VoceDiRicerca, frase: String): Menu {
        val file = file(voce.chiave) ?: return Menu(voce.nome, NON_CE_PIU)
        val testa = listOfNotNull(file.cartella.trimEnd('/').ifEmpty { null }, giornoInParole(file.giorno, oggi()), pesoInFrase(file.dimensione)).joinToString(" · ")
        val vaiAllaCartella = cartella(file)
        val voci = listOfNotNull(
            VoceDiMenu("Condividi") { seCeAncora(file.chiave)?.let(::condividi) },
            VoceDiMenu("Rinomina") { if (seCeAncora(file.chiave) != null) servizi.navigazione.apri(File.RINOMINA, JSONObject().put("file", file.chiave).put("frase", frase).toString()) }.takeIf { Rinomina.siPuo },
            vaiAllaCartella?.let { VoceDiMenu("Mostra nella cartella") { runCatching { contesto.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } } },
            if (indice.siVede(file)) VoceDiMenu("Non mostrarlo più") { ricorda { nascondi(file) } } else VoceDiMenu("Rimettilo fra i risultati") { ricorda { mostra(file.chiave) } },
        )
        return Menu(voce.nome, testa, voci, CosaTrascinabile(voce.nome, argomento(file)))
    }

    private suspend fun nascondi(file: FileNoto) {
        val azione = servizi.aree.azioni.first { it.nome == NASCONDI_FILE }
        servizi.esegui(azione, JSONObject().put("file", file.chiave), daFuori = false)
    }

    suspend fun escludi(file: FileNoto) {
        servizi.archivio.scelte().aggiungi(RigaScelta(quando = adesso(), dove = Dove.RICERCA, scelta = Gesto.ESCLUSA, cosa = PREFISSO + file.chiave))
        impara(servizi.archivio.scelte().di(Dove.RICERCA).first())
        indice.dimentica(file)
    }

    suspend fun mostra(chiave: String) {
        servizi.archivio.scelte().togli(Dove.RICERCA, Gesto.ESCLUSA, PREFISSO + chiave)
        impara(servizi.archivio.scelte().di(Dove.RICERCA).first())
        // Il suo testo se n'era andato: si rilegge.
        indice.guardaPresto()
    }

    override fun argomento(voce: VoceDiRicerca): Allegato = file(voce.chiave)?.let(::argomento) ?: Allegato.Testo(voce.nome)

    private fun argomento(file: FileNoto): Allegato =
        if (file.genere == Genere.FOTO) Allegato.Immagine(file.indirizzo.toString(), file.tipo, file.nome) else Allegato.File(file.indirizzo.toString(), file.nome, file.tipo, file.dimensione)

    @Composable
    override fun icona(voce: VoceDiRicerca): Painter = file(voce.chiave)?.let { Miniature.di(it) } ?: segno(SegnoDiFile.SCATOLA)

    /** Una scelta fatta nell'elenco intero vale come quella fatta fra i risultati. */
    fun haScelto(file: FileNoto, frase: String) = ricorda {
        servizi.archivio.scelte().aggiungi(RigaScelta(quando = adesso(), dove = Dove.RICERCA, scelta = Gesto.APERTA, cosa = PREFISSO + file.chiave, frase = frase))
    }

    suspend fun rinomina(file: FileNoto, nuovo: String): Rinomina.Esito = withContext(Dispatchers.IO) {
        val vicini = indice.adessoCe?.tutti.orEmpty().filter { stannoInsieme(it, file) }.mapTo(HashSet()) { it.nome }
        Rinomina.rinomina(contesto, file, nuovo, vicini).also { rileggi() }
    }

    /** Falso se il file non c'è più, ha già un altro nome, o quello di prima adesso è di un altro. */
    suspend fun rimettiIlNome(ricevuta: String): Boolean = withContext(Dispatchers.IO) {
        val dati = JSONObject(ricevuta)
        // Un'occhiata fresca: fra allora e adesso può averlo toccato un'altra app.
        indice.guarda()
        val file = file(dati.getString("file"))?.takeIf { it.nome == dati.getString("dopo") } ?: return@withContext false
        val prima = dati.getString("prima")
        val preso = indice.adessoCe?.tutti.orEmpty().any { it !== file && stannoInsieme(it, file) && it.nome.equals(prima, ignoreCase = true) }
        !preso && Rinomina.rimetti(contesto, file, prima).also { rileggi() }
    }

    private fun stannoInsieme(uno: FileNoto, altro: FileNoto) = uno.cartella == altro.cartella && uno.volume == altro.volume

    private suspend fun rileggi() {
        indice.guarda()
        indice.cambiato()
    }

    /** Sotto la frase da cui si era partiti. Il nome sta nella seconda riga: lungo com'è, nella prima taglierebbe «Annulla». */
    fun haRinominato(frase: String, nome: String, evento: Long) = avvisa(
        frase,
        RigaInPiu(RINOMINATO, nome, icona = { segno(SegnoDiFile.FOGLIO) }) {
            // Prima lei, poi il nome: le righe si spostano una volta sola.
            _avviso.value = null
            val esito = withContext(Dispatchers.Default) { servizi.filo.annulla(evento) }
            if (esito == EsitoAnnulla.NON_RIUSCITA) Toast.makeText(contesto, NON_TORNA, Toast.LENGTH_LONG).show()
            rileggi()
        },
    )

    companion object {
        const val FONTE = "file"

        /** Come la ricerca scrive una voce fra le scelte. */
        private const val PREFISSO = "$FONTE/"
        const val IN_VISTA = 5

        /** Quando la frase non parla di file: devono stare sotto app e persone senza coprirle. */
        private const val IN_FONDO = 3

        const val SPENTA = "La ricerca nei file è spenta · Accendi"
        const val SOLO_QUELLE = "Cerco solo nelle foto che mi hai dato · Aggiungi"
        const val NESSUNA_APP = "Nessuna app del telefono apre questo file"
        const val RINOMINATO = "Rinominato · Annulla"
        const val NON_CE_PIU = "Questo file non c'è più"
        const val NON_TORNA = "Non riesco a rimettere il nome di prima: il file non c'è più, o quel nome adesso è di un altro"

        fun nonPropongo(cosa: Proposta) = when (cosa) {
            Proposta.FOTO -> "Non propongo più di cercare fra le foto"
            Proposta.DOCUMENTI -> "Non propongo più di cercare fra i documenti"
            Proposta.ALTRE_FOTO -> "Non propongo più di aggiungere foto"
        }

        fun conIPunti(numero: Int): String = String.format(Locale.ITALY, "%,d", numero)
    }
}
