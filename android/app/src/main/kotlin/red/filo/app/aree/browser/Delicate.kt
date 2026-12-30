package red.filo.app.aree.browser

/** Quanto Filo manda ai modelli: i livelli di `src/shared/livelliPrivacy.js`, con gli stessi nomi. Il nome del valore si salva. */
enum class Livello(val nome: String) {
    ANTICIPO("Tutto in anticipo"),
    DELICATE("Chiedi sulle delicate"),
    SEMPRE("Chiedi sempre"),
}

/** Le pagine che parlano di cose private: gli elenchi di `src/shared/pagineDelicate.js` (sentinella in tests/unit/android.test.mjs). */
enum class Delicata(val siti: List<String>) {
    POSTA(
        """
        mail.google.com inbox.google.com outlook.live.com outlook.office.com outlook.office365.com outlook.cloud.microsoft
        mail.yahoo.com mail.aol.com mail.proton.me mail.protonmail.com icloud.com app.tuta.com mail.tutanota.com fastmail.com
        mail.zoho.com mail.zoho.eu mail.yandex.com mail.yandex.ru e.mail.ru navigator.gmx.net navigator.gmx.com navigator.web.de
        posteo.de mailbox.org hey.com mail.libero.it mail1.libero.it mail.virgilio.it mail1.virgilio.it mail.tiscali.it
        webmail.tiscali.it mail.tim.it webmail.aruba.it webmail.pec.it webmail.register.it legalmail.infocert.it email.it
        """,
    ),
    BANCHE(
        """
        intesasanpaolo.com isybank.com unicredit.it bancobpm.it webank.it bper.it mps.it credem.it bnl.it ing.it finecobank.com
        bancamediolanum.it chebanca.it mediobancapremier.com widiba.it hype.it poste.it postepay.it bancasella.it sella.it
        credit-agricole.it deutsche-bank.it bancaetica.it bancagenerali.it allianzbank.it popso.it bancaifis.it illimity.com
        inbank.it relaxbanking.it nexi.it americanexpress.com paypal.com satispay.com revolut.com n26.com wise.com bunq.com
        directa.it degiro.it degiro.com traderepublic.com scalable.capital chase.com bankofamerica.com wellsfargo.com citi.com
        capitalone.com usbank.com hsbc.com hsbc.co.uk barclays.co.uk lloydsbank.com natwest.com santander.com santander.co.uk
        bbva.es caixabank.es bnpparibas societegenerale.fr credit-agricole.fr labanquepostale.fr deutsche-bank.de commerzbank.de
        sparkasse.de ing.de comdirect.de dkb.de ing.es ing.nl abnamro.nl rabobank.nl ubs.com postfinance.ch
        """,
    ),
    SANITA(
        """
        fascicolosanitario.gov.it fascicolo-sanitario.it sanita.finanze.it fascicolosanitario.regione.lombardia.it salutelazio.it
        synlab.it cdi.it lifebrain.it miodottore.it idoctors.it doctolib.it doctolib.fr doctolib.de mychart.com
        nhsapp.service.nhs.uk patientaccess.com unisalute.it
        sinfonia.regione.campania.it apss.tn.it trentinosalute.net sabes.it asrem.org asppalermo.org aspct.it aspag.it aspcl.it
        asptrapani.it aspbasilicata.it aressardegna.it atssardegna.it asur.marche.it asst-settelaghi.it ats-milano.it ats-brescia.it
        ats-bergamo.it ats-brianza.it ats-insubria.it ats-montagna.it ats-pavia.it ats-valpadana.it aopd.veneto.it aovr.veneto.it
        humanitas.it hsr.it grupposandonato.it gavazzeni.it auxologico.it ieo.it multimedica.it istitutotumori.mi.it
        istituto-besta.it gaslini.org meyer.it operapadrepio.it ismett.edu icsmaugeri.it gvmnet.it ifo.it santagostino.it affidea.it
        bianalisi.it cerbahealthcare.it cup2000.it cup24.it cupweb.it cupsolidale.it dottori.it topdoctors.it monespacesante.fr
        aphp.fr jameda.de quironsalud.com kaiserpermanente.org followmyhealth.com healow.com
        """,
    ),
    PA(
        """
        inps.it inail.it agenziaentrate.gov.it agenziaentrate.it agenziaentrateriscossione.gov.it pagopa.gov.it pagopa.it
        noipa.mef.gov.it anagrafenazionale.interno.it servizicie.interno.gov.it portaleautomobilista.gov.it pst.giustizia.it
        irs.gov ssa.gov tax.service.gov.uk impots.gouv.fr ameli.fr elster.de agenciatributaria.gob.es sede.seg-social.gob.es
        """,
    ),
    ;

    constructor(siti: String) : this(siti.split(Regex("\\s+")).filter { it.isNotEmpty() })
}

private val DI_CHI: Map<String, Delicata> = Delicata.entries.flatMap { d -> d.siti.map { it to d } }.toMap()

/** Un sottodominio di un sito delicato lo è anche lui. Ospedali e ASL sono troppi per un elenco: li dice il nome. */
fun delicata(indirizzo: String): Delicata? {
    val ospite = ospiteDi(indirizzo).trim('.')
    return suffissi(ospite).firstNotNullOfOrNull(DI_CHI::get) ?: Delicata.SANITA.takeIf { sanitaNelNome(ospite, indirizzo) }
}

// Le regole di `sanitaNelNome` in src/shared/pagineDelicate.js, dove sta il perché di ognuna: la stessa sentinella le confronta.
private val SANITA_NEL_NOME = regola(
    """
    fascicolo|sanita(?!r|er|ir|ti|lia|ly)|(?:azienda|socio|servizio?|polo)-?sanitari|referti|(?:^|[.-])nhs[.-]|ospedal(?!ett)|policlinic|mychart
    |patient-?portal|hospital(?!i[tdz]|et)|hopita(?:l|ux)|krankenh(?:aus|aeus)|klinikum
    """,
)
private val SANITA_ITALIANA = regola("""salute|(?:^|[.-])(?:a?usl|asl|a?ulss)|^ao[.-]|(?:^|[.-])(?:asst|asp|aou|aorn|aosp|irccs|fse|cup)\d*[.-]""")
private val SITO_ITALIANO = regola("""\.(?:it|ch|sm)$""")
private val CARTELLA_MYCHART = regola("""^https?:\/\/[^/?#]+\/mychart(?:[-_]?(?:prd|prod|web))?(?:[/?#]|$)""")

private fun regola(scritta: String) = Regex(scritta.filterNot { it.isWhitespace() }, RegexOption.IGNORE_CASE)

private fun sanitaNelNome(ospite: String, indirizzo: String) = SANITA_NEL_NOME in ospite ||
    (SITO_ITALIANO in ospite && SANITA_ITALIANA in ospite) || CARTELLA_MYCHART in indirizzo.trim()

/** Il nome e ciò che ne resta togliendo i pezzi da sinistra: «a.b.it», «b.it», «it». */
internal fun suffissi(ospite: String): Sequence<String> =
    generateSequence(ospite.lowercase().trim('.').takeIf { it.isNotEmpty() }) { it.substringAfter('.', "").ifEmpty { null } }

/**
 * Se la domanda su questa pagina parte solo dopo un sì. Banche, sanità, una password e l'incognito chiedono a ogni livello:
 * lo vuole la richiesta di questa parte dell'app, che è più prudente del PC.
 */
fun chiedePrima(livello: Livello, delicata: Delicata?, password: Boolean, incognito: Boolean): Boolean =
    livello == Livello.SEMPRE || password || incognito || delicata == Delicata.BANCHE || delicata == Delicata.SANITA ||
        (livello == Livello.DELICATE && delicata != null)
