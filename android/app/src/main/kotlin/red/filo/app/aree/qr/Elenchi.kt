package red.filo.app.aree.qr

import android.net.Uri
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

// Gli stessi elenchi del controllo degli indirizzi sul PC (`src/main/services/safebrowse/`), che il telefono non può leggere:
// se là ne cambia uno, `tests/unit/android.test.mjs` è rossa finché non cambia anche qui.

internal val ACCORCIATORI = setOf(
    "bit.ly", "bitly.com", "j.mp", "bit.do", "tinyurl.com", "tiny.cc", "tiny.one", "is.gd", "v.gd", "x.gd",
    "ow.ly", "buff.ly", "t.co", "lnkd.in", "rebrand.ly", "rb.gy", "cutt.ly", "shorturl.at", "t.ly", "bl.ink",
    "short.gy", "s.id", "dub.sh", "ift.tt", "dlvr.it", "trib.al", "hubs.ly", "hubs.la", "mailchi.mp", "goo.gl",
    "shorte.st", "sh.st", "adf.ly", "ouo.io", "bc.vc", "clck.ru", "u.to", "vk.cc", "gg.gg", "qrco.de", "urlz.fr",
    "kutt.it", "t2m.io", "surl.li", "me2.do", "han.gl", "tny.im", "soo.gd", "cli.gs", "po.st",
)

/** I nomi che qualcuno prova a imitare. */
internal val MARCHI = setOf(
    "paypal", "stripe", "venmo", "wise", "revolut", "chase", "wellsfargo", "bankofamerica", "unicredit", "intesa", "intesasanpaolo",
    "isybank", "poste", "bancoposta", "nexi", "bper", "bancobpm", "bnl", "montepaschi", "mediolanum", "fineco", "inps", "agenziaentrate",
    "agenziadelleentrate", "spid", "aruba", "telepass", "brt", "gls", "dhl", "coinbase", "binance", "metamask", "kraken", "ledger",
    "google", "gmail", "microsoft", "outlook", "office365", "apple", "icloud", "dropbox", "yahoo", "proton", "facebook", "instagram",
    "whatsapp", "twitter", "linkedin", "tiktok", "telegram", "discord", "netflix", "youtube", "steam", "amazon", "ebay", "aliexpress",
    "shopify", "github", "gitlab",
)

/** I Paesi che scrivono in cirillico, greco o armeno: lì una parola intera in quelle lettere è una parola, non un travestimento. */
internal val PAESI_CON_ALTRE_LETTERE = setOf("ru", "su", "by", "ua", "kz", "bg", "mk", "rs", "me", "ba", "kg", "mn", "tj", "uz", "gr", "cy", "am")

/** A quale lettera somiglia un segno: prima il segno, poi la lettera. */
internal val SEMBRANO: Map<Char, Char> = (
    "аa еe оo рp сc хx уy іi јj кk мm нh тt вb ѕs ԁd һh ӏl ԛq ԝw ɡg ёe ўy яr αa οo ρp ϲc τt υu νv κk ιi χx γy ηn μu ωw βb εe " +
        "ոn օo սu գg զq àa áa âa ãa äa åa èe ée êe ëe ìi íi îi ïi òo óo ôo õo öo øo ùu úu ûu üu ñn çc ýy ßb 0o 1l 3e 4a 5s 7t"
    ).split(' ').associate { it[0] to it[1] }

/** Un'asticella senza puntino, che a occhio è una «i» in «fıneco» e una «l» in «paypaı». */
internal const val ASTICELLA = 'ı'

/** Le lettere latine che ne sembrano un'altra e non si scompongono in quella più un segno. Sul PC le prende la distanza fra i nomi. */
internal val LATINE: Map<Char, Char> = "ɩı ɪı ɨı ȷj ɑa ʟl łl ɫl đd ɗd ðd ħh ɦh ŧt ƙk ĸk ɓb ƈc ɠg ɢg ɴn ɲn ŋn ƥp ɵo ʀr ɾr ʂs ʏy ƴy ʋv ʉu ƶz".split(' ').associate { it[0] to it[1] }

/** Un sito che non porta a sé ma altrove. [parametri]: dove scrive la destinazione, nell'ordine; [leggi]: per chi la scrive in un suo formato. */
internal class Rimando(host: String, percorso: String, private vararg val parametri: String, private val leggi: ((HttpUrl) -> String?)? = null) {
    private val host = Regex(host)
    private val percorso = Regex(percorso)

    fun riconosce(url: HttpUrl) = host.containsMatchIn(url.host.removeSuffix(".")) && percorso.containsMatchIn(url.encodedPath)

    fun porta(url: HttpUrl): HttpUrl? =
        if (leggi != null) leggi(url)?.trim()?.toHttpUrlOrNull() else parametri.firstNotNullOfOrNull { url.queryParameter(it)?.trim()?.toHttpUrlOrNull() }
}

/** Solo siti conosciuti: chiunque può scrivere l'indirizzo di una banca dentro al proprio, e poi non portarci nessuno. */
internal val RIMANDI = listOf(
    Rimando("""^(www\.)?google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$""", """^/url$""", "q", "url"),
    Rimando("""^(l|lm)\.facebook\.com$""", """^/l\.php$""", "u"),
    Rimando("""^l\.messenger\.com$""", """^/l\.php$""", "u"),
    Rimando("""^l\.(instagram\.com|threads\.net)$""", """^/$""", "u"),
    Rimando("""^(www\.|m\.)?youtube\.com$""", """^/redirect$""", "q"),
    Rimando("""^out\.reddit\.com$""", """^/""", "url"),
    Rimando("""^(www\.)?linkedin\.com$""", """^/(redir/redirect|safety/go)/?$""", "url"),
    Rimando("""^(m\.)?vk\.com$""", """^/away\.php$""", "to"),
    Rimando("""^steamcommunity\.com$""", """^/linkfilter/?$""", "url", "u"),
    Rimando("""^slack-redir\.net$""", """^/link$""", "url"),
    Rimando("""\.safelinks\.protection\.outlook\.com$""", """^/""", "url"),
    Rimando("""^duckduckgo\.com$""", """^/l/?$""", "uddg"),
    Rimando("""^t\.umblr\.com$""", """^/redirect$""", "z"),
    Rimando("""^exit\.sc$""", """^/""", "url"),
    Rimando("""^go\.redirectingat\.com$""", """^/""", "url"),
    Rimando("""^click\.linksynergy\.com$""", """^/""", "murl"),
    Rimando("""^(www\.)?awin1\.com$""", """^/cread\.php$""", "ued", "p"),
    Rimando("""^href\.li$""", """^/$""") { Uri.decode(it.encodedQuery) },
    // Proofpoint: v2 scrive l'indirizzo in `u` con «-» al posto di «%» e «_» al posto di «/»; v3 lo tiene fra «__».
    Rimando("""^urldefense\.proofpoint\.com$""", """^/v2/url$""") { Uri.decode(it.queryParameter("u")?.replace('-', '%')?.replace('_', '/')) },
    Rimando("""^urldefense\.(com|proofpoint\.com)$""", """^/v3/__""") { Regex("/v3/__(.+?)__;").find("$it")?.groupValues?.get(1) },
)

/** Portano altrove senza scrivere dove: si dicono come un indirizzo accorciato. */
internal val TRACCIATORI = listOf(
    Rimando("""(^|\.)list-manage\.com$""", """^/track/click"""),
    Rimando("""(^|\.)ct\.sendgrid\.net$""", """^/ls/click"""),
)
