package red.filo.app.aree.qr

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
