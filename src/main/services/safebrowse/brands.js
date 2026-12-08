// L'unico elenco dei marchi imitati e dei loro indirizzi veri, per l'apertura, il tasto destro e il clic (#725.8).
// `domains` sono gli eTLD+1 legittimi; `gestori` usano il nome per conto del marchio senza esserne il sito (SPID);
// `unaLetteraAvvisa`: il refuso avvisa e blocca solo con un altro segnale. Mai token generici come «pay» o «mail».

'use strict';

const BRANDS = [
  // Pagamenti / finanza
  { token: 'paypal', display: 'PayPal', domains: ['paypal.com', 'paypal.me', 'paypal.it', 'paypal.de', 'paypal.fr', 'paypal.es', 'paypal.co.uk', 'paypalobjects.com', 'paypal-communication.com', 'paypal-community.com'] },
  { token: 'stripe', display: 'Stripe', domains: ['stripe.com', 'stripe.network', 'stripe.dev'] },
  { token: 'venmo', display: 'Venmo', domains: ['venmo.com'] },
  { token: 'wise', display: 'Wise', domains: ['wise.com', 'transferwise.com'] },
  { token: 'revolut', display: 'Revolut', domains: ['revolut.com', 'revolut.me'] },
  { token: 'chase', display: 'Chase', domains: ['chase.com', 'jpmorganchase.com'] },
  { token: 'wellsfargo', display: 'Wells Fargo', domains: ['wellsfargo.com', 'wf.com'] },
  { token: 'bankofamerica', display: 'Bank of America', domains: ['bankofamerica.com'] },
  { token: 'unicredit', display: 'UniCredit', domains: ['unicredit.it', 'unicreditgroup.eu', 'unicredit.eu', 'unicredit.ro', 'unicreditbank.cz', 'unicreditbank.hu', 'unicreditbank.si', 'unicreditbank.rs', 'unicreditbank.ba', 'unicreditbulbank.bg'] },
  { token: 'intesa', display: 'Intesa Sanpaolo', domains: ['intesasanpaolo.com', 'intesasanpaolovita.it', 'intesasanpaoloassicura.com', 'intesasanpaoloprivatebanking.it'] },
  { token: 'intesasanpaolo', display: 'Intesa Sanpaolo', domains: ['intesasanpaolo.com', 'intesasanpaolovita.it', 'intesasanpaoloassicura.com', 'intesasanpaoloprivatebanking.it'] },
  { token: 'isybank', unaLetteraAvvisa: true, display: 'Isybank', domains: ['isybank.com', 'isybank.it'] },
  { token: 'poste', display: 'Poste Italiane', domains: ['poste.it', 'posteitaliane.it', 'postemobile.it', 'postevita.it', 'postel.it', 'postepay.it'] },
  { token: 'bancoposta', unaLetteraAvvisa: true, display: 'Poste Italiane', domains: ['poste.it', 'posteitaliane.it'] },
  { token: 'nexi', display: 'Nexi', domains: ['nexi.it', 'nexigroup.com'] },
  { token: 'bper', unaLetteraAvvisa: true, display: 'BPER Banca', domains: ['bper.it'] },
  { token: 'bancobpm', unaLetteraAvvisa: true, display: 'Banco BPM', domains: ['bancobpm.it'] },
  { token: 'bnl', unaLetteraAvvisa: true, display: 'BNL', domains: ['bnl.it'] },
  { token: 'montepaschi', unaLetteraAvvisa: true, display: 'Monte dei Paschi di Siena', domains: ['mps.it', 'gruppomps.it'] },
  { token: 'mediolanum', unaLetteraAvvisa: true, display: 'Banca Mediolanum', domains: ['bancamediolanum.it', 'mediolanum.com', 'mediolanum.it'] },
  { token: 'fineco', unaLetteraAvvisa: true, display: 'Fineco', domains: ['finecobank.com', 'fineco.it'] },

  // Enti e servizi italiani imitati nelle mail truffa
  { token: 'inps', unaLetteraAvvisa: true, display: 'INPS', domains: ['inps.it'] },
  { token: 'agenziaentrate', unaLetteraAvvisa: true, display: 'Agenzia delle Entrate', domains: ['agenziaentrate.gov.it', 'agenziaentrateriscossione.gov.it'] },
  { token: 'agenziadelleentrate', unaLetteraAvvisa: true, display: 'Agenzia delle Entrate', domains: ['agenziaentrate.gov.it', 'agenziaentrateriscossione.gov.it'] },
  // Le pagine d'accesso SPID stanno sui domini dei gestori (spid.register.it, loginspid.infocamere.it): #725.8.
  { token: 'spid', unaLetteraAvvisa: true, display: 'SPID', domains: ['spid.gov.it'],
    gestori: ['aruba.it', 'infocert.it', 'intesa.it', 'lepida.it', 'namirialtsp.com', 'poste.it', 'register.it', 'sieltecloud.it',
      'tim.it', 'intesigroup.com', 'teamsystem.com', 'eht.eu', 'infocamere.it'] },
  { token: 'aruba', unaLetteraAvvisa: true, display: 'Aruba', domains: ['aruba.it', 'arubapec.it', 'arubacloud.com', 'cloud.it'] },
  { token: 'telepass', unaLetteraAvvisa: true, display: 'Telepass', domains: ['telepass.com'] },
  { token: 'brt', unaLetteraAvvisa: true, display: 'BRT', domains: ['brt.it'] },
  { token: 'gls', unaLetteraAvvisa: true, display: 'GLS', domains: ['gls-italy.com', 'gls-group.eu', 'gls-group.com', 'gls-pakete.de', 'gls-us.com', 'gls-canada.com',
    'gls-spain.es', 'gls-portugal.pt', 'gls-hungary.com', 'gls-czech.com', 'gls-slovakia.sk', 'gls-croatia.com', 'gls-slovenia.com', 'gls-romania.ro', 'gls-poland.com', 'gls-info.nl'] },
  { token: 'dhl', unaLetteraAvvisa: true, display: 'DHL', domains: ['dhl.com', 'dhl.it', 'dhl.de', 'dhl.co.uk', 'express.dhl', 'dhlparcel.nl', 'dhlparcel.co.uk', 'dhlparcel.be', 'dhlparcel.es', 'dhlecommerce.co.uk'] },

  // Crypto
  { token: 'coinbase', display: 'Coinbase', domains: ['coinbase.com'] },
  { token: 'binance', display: 'Binance', domains: ['binance.com', 'binance.us'] },
  { token: 'metamask', display: 'MetaMask', domains: ['metamask.io'] },
  { token: 'kraken', display: 'Kraken', domains: ['kraken.com'] },
  { token: 'ledger', display: 'Ledger', domains: ['ledger.com', 'ledgerwallet.com'] },

  // Email / account / cloud
  { token: 'google', display: 'Google', domains: ['google.com', 'google.it', 'google.co', 'gmail.com', 'googlemail.com', 'googleblog.blogspot.com', 'google.ch', 'google.at', 'google.nl', 'google.be', 'google.pl', 'google.pt', 'google.ca', 'google.com.au', 'google.co.jp', 'google.com.br', 'google.co.in', 'google.co.uk', 'google.de', 'google.fr', 'google.es', 'google.se', 'google.dk', 'google.no', 'google.fi', 'google.ie', 'google.gr', 'google.ro', 'google.hu', 'google.cz', 'google.sk', 'google.si', 'google.hr', 'google.lu', 'google.com.mx', 'google.com.ar', 'google.com.tr', 'google.co.za', 'googleusercontent.com', 'googleapis.com', 'googlevideo.com', 'googlesyndication.com', 'googleadservices.com', 'googletagmanager.com', 'google-analytics.com', 'google-research.github.io', 'google-deepmind.github.io', 'google-developers.appspot.com'] },
  { token: 'gmail', display: 'Gmail', domains: ['gmail.com', 'google.com'] },
  { token: 'microsoft', display: 'Microsoft', domains: ['microsoft.com', 'live.com', 'office.com', 'office365.com', 'microsoft.sharepoint.com', 'microsoftonline.com', 'microsoft365.com', 'cloud.microsoft', 'microsoft.net', 'microsoftonline-p.com', 'microsoftstore.com', 'officecdn-microsoft-com.akamaized.net'] },
  { token: 'outlook', display: 'Outlook', domains: ['outlook.com', 'live.com', 'microsoft.com'] },
  { token: 'office365', display: 'Microsoft 365', domains: ['office.com', 'office365.com', 'microsoft.com', 'microsoft365.com'] },
  { token: 'apple', display: 'Apple', domains: ['apple.com', 'icloud.com', 'me.com', 'apple.co', 'apple.news', 'cdn-apple.com', 'apple-cloudkit.com'] },
  { token: 'icloud', display: 'iCloud', domains: ['icloud.com', 'apple.com', 'icloud.com.cn', 'icloud-content.com'] },
  { token: 'dropbox', display: 'Dropbox', domains: ['dropbox.com', 'dropboxusercontent.com', 'dropboxstatic.com', 'dropboxapi.com'] },
  { token: 'yahoo', display: 'Yahoo', domains: ['yahoo.com', 'yahoo.it', 'yahoo.co.jp', 'yahoo.co.uk', 'yahoo.fr', 'yahoo.de', 'yahoo.es', 'yahoo.net'] },
  { token: 'proton', display: 'Proton', domains: ['proton.me', 'protonmail.com', 'protonmail.ch', 'protonvpn.com', 'proton.ch'] },

  // Social / comunicazione
  { token: 'facebook', display: 'Facebook', domains: ['facebook.com', 'fb.com', 'facebook.net', 'facebookmail.com', 'fbcdn.net'] },
  { token: 'instagram', display: 'Instagram', domains: ['instagram.com', 'instagr.am', 'cdninstagram.com', 'instagram-engineering.com'] },
  { token: 'whatsapp', display: 'WhatsApp', domains: ['whatsapp.com', 'whatsapp.net', 'wa.me'] },
  { token: 'twitter', display: 'X (Twitter)', domains: ['twitter.com', 'x.com', 't.co', 'twimg.com'] },
  { token: 'linkedin', display: 'LinkedIn', domains: ['linkedin.com', 'lnkd.in', 'licdn.com'] },
  { token: 'tiktok', display: 'TikTok', domains: ['tiktok.com', 'tiktokcdn.com', 'tiktokv.com'] },
  { token: 'telegram', display: 'Telegram', domains: ['telegram.org', 't.me', 'telegram.me', 'telegra.ph', 'telegram.dog'] },
  { token: 'discord', display: 'Discord', domains: ['discord.com', 'discord.gg', 'discordapp.com', 'discordapp.net', 'discord.media', 'discordstatus.com', 'discord.new', 'discord.gift'] },
  { token: 'netflix', display: 'Netflix', domains: ['netflix.com', 'netflix.net', 'netflixtechblog.com'] },
  { token: 'youtube', display: 'YouTube', domains: ['youtube.com', 'youtu.be', 'withyoutube.com', 'youtube-nocookie.com', 'youtubekids.com', 'youtube.it', 'youtube.de', 'youtube.fr', 'youtube.es', 'youtube.co.uk', 'youtube.ch', 'youtube.at', 'youtube.nl', 'youtube.be', 'youtube.pl', 'youtube.pt', 'youtube.ca', 'youtube.com.br', 'youtube.co.jp', 'youtube.com.au'] },
  { token: 'steam', display: 'Steam', domains: ['steampowered.com', 'steamcommunity.com', 'steamstatic.com', 'steamgames.com', 'steamdeck.com', 'steamusercontent.com', 'steamcommunity-a.akamaihd.net', 'steamstore-a.akamaihd.net', 'steamuserimages-a.akamaihd.net', 'steamcdn-a.akamaihd.net'] },

  // Shopping
  { token: 'amazon', display: 'Amazon', domains: ['amazon.com', 'amazon.it', 'amazon.co.uk', 'amazon.de', 'amazon.fr', 'amazon.es', 'amazon.nl', 'amazon.ca', 'amazon.se', 'amazon.pl', 'amazon.ae', 'amazon.sg', 'amazon.in', 'amazon.co.jp', 'amazon.com.au', 'amazon.com.br', 'amazon.com.mx', 'amazon.com.tr', 'amazon.eg', 'amazon.sa', 'amazon.cn', 'amazoncognito.com', 'amazon.jobs', 'amazon.science', 'aboutamazon.com', 'aboutamazon.it', 'aboutamazon.co.uk', 'aboutamazon.de', 'aboutamazon.fr', 'aboutamazon.es', 'media-amazon.com', 'ssl-images-amazon.com', 'amazonses.com', 'amazontrust.com', 'amazon-science.github.io'] },
  { token: 'ebay', display: 'eBay', domains: ['ebay.com', 'ebay.it', 'ebay.de', 'ebay.co.uk', 'ebay.fr', 'ebay.es', 'ebay.ca', 'ebay.com.au', 'ebay.at', 'ebay.ch', 'ebay.nl', 'ebay.be', 'ebay.ie', 'ebay.pl', 'ebayinc.com', 'ebaystatic.com', 'ebayimg.com'] },
  { token: 'aliexpress', display: 'AliExpress', domains: ['aliexpress.com', 'aliexpress.us', 'aliexpress.ru'] },
  { token: 'shopify', display: 'Shopify', domains: ['shopify.com', 'myshopify.com', 'shopify.dev'] },

  // Dev / lavoro
  { token: 'github', display: 'GitHub', domains: ['github.com', 'github.io', 'github.dev', 'githubusercontent.com', 'githubassets.com', 'githubstatus.com', 'githubapp.com', 'github.blog', 'githubuniverse.com'] },
  { token: 'gitlab', display: 'GitLab', domains: ['gitlab.com', 'gitlab.io', 'gitlab-static.net'] },
];

// Gli altri indirizzi veri dei marchi: i loro siti sulle piattaforme (il nome lì è l'account del marchio) e i server
// di file e servizi. Uno che manca dà al sito vero l'avviso del suo stesso marchio (cdn.discordapp.com, google.github.io).
const ALTRI_INDIRIZZI = {
  google: [
    'google.github.io', 'googlechromelabs.github.io', 'googlechrome.github.io', 'googlecloudplatform.github.io',
    'googlesamples.github.io', 'googleapis.github.io', 'googlefonts.github.io', 'googlemaps.github.io',
    'googlecodelabs.github.io', 'googleworkspace.github.io', 'google-gemini.github.io',
    'googleonlinesecurity.blogspot.com', 'googlewebmastercentral.blogspot.com', 'googleresearch.blogspot.com',
    'googledevelopers.blogspot.com', 'googleappsupdates.blogspot.com', 'googlechromereleases.blogspot.com',
    'googleprojectzero.blogspot.com', 'googletesting.blogspot.com', 'googlecloudplatform.blogspot.com',
    'google.org', 'googleblog.com', 'googledrive.com', 'googlevideo.com', 'googlesyndication.com', 'googleadservices.com', 'googlesource.com',
    'googlecreativelab.github.io', 'googlearchive.github.io', 'googleprojectzero.github.io', 'google-ai-edge.github.io',
    'googleads.github.io', 'googlecontainertools.github.io', 'googlegenomics.github.io', 'google-marketing-solutions.github.io',
    'google-pay.github.io', 'googlecolab.github.io', 'google-developer-training.github.io', 'googleforgames.github.io',
    'google-github-actions.github.io', 'google-coral.github.io', 'googlevr.github.io', 'google-ar.github.io',
    'googleanalytics.github.io', 'googlecast.github.io', 'google-wallet.github.io',
    'gmailblog.blogspot.com', 'googleitalia.blogspot.com',
  ],
  microsoft: [
    'microsoft.github.io', 'microsoftedge.github.io', 'microsoftdocs.github.io', 'microsoftgraph.github.io',
    'microsoftlearning.github.io', 'microsoftonline-p.com', 'microsoftazuread-sso.com', 'microsoftstore.com',
    'microsoftedge.com', 'microsoft.it', 'microsoft-my.sharepoint.com', 'microsofttranslator.com',
  ],
  apple: ['apple.github.io', 'apple-oss-distributions.github.io', 'apple-cloudkit.com', 'apple-dns.net'],
  icloud: ['icloud.com.cn'],
  facebook: [
    'facebook.github.io', 'facebookresearch.github.io', 'facebookincubator.github.io', 'facebookexperimental.github.io',
    'facebookarchive.github.io', 'facebook.net', 'facebookblueprint.com',
  ],
  instagram: ['instagram.github.io'],
  whatsapp: ['whatsapp.github.io', 'whatsapp.net'],
  twitter: ['twitter.github.io', 'twitterdev.github.io'],
  linkedin: ['linkedin.github.io', 'linkedin.cn'],
  tiktok: ['tiktok.github.io', 'tiktokcdn.com', 'tiktokv.com'],
  telegram: ['telegram.me', 'telegram.dog'],
  discord: [
    'discord.github.io', 'discordapp.com', 'discordapp.net', 'discord.media', 'discord.gift', 'discord.new', 'discord.co',
    'discord.dev',
  ],
  netflix: [
    'netflix.github.io', 'netflix-skunkworks.github.io', 'netflixtechblog.com', 'netflixstudios.com', 'netflix.app.link',
    'netflix.shop',
  ],
  unicredit: ['unicreditbank.sk'],
  dhl: ['dhlparcel.pl'],
  steam: ['steam-chat.com'],
  paypal: ['paypal.github.io', 'krakenjs.github.io'],
  stripe: ['stripe.github.io', 'stripe.press', 'stripecdn.com'],
  wise: ['transferwise.github.io'],
  chase: ['jpmorganchase.github.io', 'chase.co.uk'],
  wellsfargo: ['wellsfargoadvisors.com', 'wellsfargomedia.com'],
  ledger: ['ledgerhq.github.io'],
  amazon: [
    'amazontrust.com', 'amazonpay.com', 'amazon.jobs', 'amazon.com.be', 'amazon-ion.github.io', 'amazon-archives.github.io',
    'amazon-connect.github.io',
  ],
  ebay: ['ebay.com.my', 'ebay.ph', 'ebay.com.hk', 'ebay.com.sg', 'ebay.in', 'ebay.us', 'ebay.to', 'ebay.github.io'],
  coinbase: ['coinbase.github.io'],
  binance: ['binance.github.io'],
  metamask: ['metamask.github.io'],
  proton: ['protonmail.github.io'],
  yahoo: ['yahoo.github.io', 'yahoojapan.github.io', 'yahooapis.com', 'yahoo.co.jp', 'yahooinc.com'],
  dropbox: ['dropbox.github.io', 'dropboxapi.com', 'dropboxstatic.com', 'dropbox.tech', 'dropboxforum.com'],
  shopify: ['shopify.github.io', 'shopify.dev'],
  github: [
    'github.github.io', 'githubnext.github.io', 'github.blog', 'githubassets.com', 'githubstatus.com', 'githubcopilot.com',
    'github-releases.githubusercontent.com', 'github-cloud.s3.amazonaws.com',
    'github-production-user-asset-6210df.s3.amazonaws.com', 'github-production-release-asset-2e65be.s3.amazonaws.com',
    'github-production-repository-file-5c1aeb.s3.amazonaws.com',
  ],
  gitlab: ['gitlab-org.gitlab.io', 'gitlab-com.gitlab.io', 'gitlab.net', 'gitlab-static.net'],
};
for (const b of BRANDS) b.domains.push(...(ALTRI_INDIRIZZI[b.token] || []));

// Marchi che sono anche parole, o stanno dentro parole comuni (pineapple, otherwise, purchase, steampunk): contano
// solo da soli fra punti e trattini, o in una delle loro forme tipiche; gli altri anche attaccati (paypallogin) (#732).
// Elenco unico per il controllo all'apertura e per l'avviso sui link: un marchio nuovo che è una parola va aggiunto qui.
// Un nome di quattro lettere o meno segue la stessa regola anche senza voce: sta dentro troppi nomi (bperfect, thebay).
const MARCHI_PAROLA = new Map([
  ['apple', ['appleid', 'applepay', 'applesupport', 'applecare', 'appleaccount']],
  ['wise', ['transferwise', 'wisetransfer']],
  ['chase', ['chasebank', 'chaseonline']],
  ['steam', ['steamcommunity', 'steampowered', 'steamgift', 'steamguard']],
  ['poste', ['posteitaliane', 'postepay', 'posteid']],
  ['kraken', ['krakenexchange', 'krakenpro']],
  ['ledger', ['ledgerlive', 'ledgerwallet']],
  ['stripe', ['stripepay', 'stripecheckout']],
  ['proton', ['protonmail', 'protonvpn']],
  ['intesa', ['intesasanpaolo', 'bancaintesa']],
  ['revolut', []],
  ['nexi', ['nexipay']],
  ['discord', ['discordapp', 'discordnitro']],
  ['outlook', ['outlookweb', 'outlooklogin']],
  ['telegram', ['telegramweb']],
  ['gls', ['glsitaly']],
  ['dhl', ['dhlexpress', 'dhlparcel']],
]);
const CORTO = 4;
// La forma tipica di un sosia, per tutti i marchi-parola: il marchio con accanto solo queste parole, intere
// (krakenlogin, securechase, postespedizioni). Le radici italiane prendono la desinenza (rimborso, notifiche).
const PAROLE_TRUFFA = [
  'login', 'logon', 'signin', 'accedi', 'accesso', 'access', 'auth', 'verify', 'verifica', 'verification', 'secure',
  'security', 'sicurezza', 'account', 'conto', 'support', 'supporto', 'assistenza', 'help', 'service', 'servizi',
  'refund', 'rimbors', 'gift', 'nitro', 'promo', 'bonus', 'reward', 'premi', 'claim', 'giveaway', 'airdrop',
  'wallet', 'bank', 'banca', 'pay', 'pagament', 'billing', 'fattur', 'invoice', 'card', 'carta', 'online', 'update',
  'aggiorna', 'aggiornament', 'unlock', 'sblocc', 'recover', 'restore', 'recuper', 'confirm', 'conferm', 'alert',
  'avviso', 'notific', 'store', 'shop', 'trade', 'connect', 'sync', 'token', 'dispute', 'official', 'ufficial',
  'center', 'centre', 'centro', 'portal', 'mail', 'app', 'mobile', 'sms', 'otp', 'my',
  'spedizion', 'pacc', 'giacenz', 'consegn', 'tracking', 'delivery', 'parcel',
];
const DESINENZA = /^(?:s|h[ei]|[aeio])/;
const DESINENZA_IT = /^(?:h[ei]|[aeio])/;

// Vero se `s` è fatta solo di parole da truffa intere, e di numeri: «premier», «helper», «myers» non sono premi,
// help, my. Le parole prendono il plurale e la desinenza italiana (gifts, rimborso, notifiche); con `soloItaliane`
// solo la seconda.
function soloTruffa(s, soloItaliane = false, visti = new Map()) {
  if (!s) return true;
  if (!visti.has(s)) {
    const numero = /^\d+/.exec(s);
    const desinenza = soloItaliane ? DESINENZA_IT : DESINENZA;
    visti.set(s, (!!numero && soloTruffa(s.slice(numero[0].length), soloItaliane, visti))
      || PAROLE_TRUFFA.some((w) => {
        if (!s.startsWith(w)) return false;
        const resto = s.slice(w.length);
        const des = desinenza.exec(resto);
        return soloTruffa(resto, soloItaliane, visti) || (!!des && soloTruffa(resto.slice(des[0].length), soloItaliane, visti));
      }));
  }
  return visti.get(s);
}

// Fra i siti più visitati ci finisce anche qualche sosia popolare (#1816): il marchio nel nome resta un avviso se il resto
// del nome è quello di una truffa (netflixsurveys, payindia-google, b2bamazon186, apple-paypal-inr, discord-ch).
const PAROLE_TRUFFA_VISITATI = [...PAROLE_TRUFFA, 'survey', 'safety', 'safe', 'club'].filter((w) => w.length >= 3);
function restoDaTruffa(sld, token) {
  const unito = sld.replace(/-/g, '');
  const i = unito.indexOf(token);
  if (i < 0) return false;
  const resto = unito.slice(0, i) + unito.slice(i + token.length);
  return resto.length <= 2 || /\d{2}/.test(resto)
    || PAROLE_TRUFFA_VISITATI.some((w) => resto.startsWith(w) || resto.endsWith(w) || resto.endsWith(w + 's'))
    || BRANDS.some((b) => b.token !== token && b.token.length >= 5 && resto.includes(b.token));
}
// …e il marchio distintivo con una lettera sbagliata (winance, cocbase, googll): una parola vera non lo è quasi mai.
function refusoDiMarchio(token, dist) {
  return dist === 1 && token.length >= 6 && !MARCHI_PAROLA.has(token);
}

// Un marchio-parola di quattro lettere sta dentro troppe parole, e wise è anche un suffisso (shopwise, likewise):
// conta solo davanti a parole da truffa, senza plurale inglese (wiselogin e nexirimborso sì, shopwise e wisecards no).
// Un numero da solo non è una parola da truffa: steam2024 è una festa della scienza, steamlogin2024 un sosia.
// Un nome corto che non è una parola né un suffisso (ebay, inps) conta anche dopo parole da truffa (myebay).
function attaccatoATruffa(pezzo, tok, ancheDopo = false) {
  const parola = (x) => !/^\d*$/.test(x);
  if (tok.length < 5 && !ancheDopo) {
    const dopo = pezzo.slice(tok.length);
    return pezzo.startsWith(tok) && parola(dopo) && soloTruffa(dopo, true);
  }
  for (let i = pezzo.indexOf(tok); i >= 0; i = pezzo.indexOf(tok, i + 1)) {
    const prima = pezzo.slice(0, i);
    const dopo = pezzo.slice(i + tok.length);
    if ((parola(prima) || parola(dopo)) && soloTruffa(prima) && soloTruffa(dopo)) return true;
  }
  return false;
}

// Gli errori di chi scrive in fretta, o di chi vuole sembrare il sito vero: una lettera in più o in meno, due vicine
// scambiate, una raddoppiata al posto della seguente, o una che a schermo ne sembra un'altra (communlty, povered).
const SOMIGLIANTI = new Set(['il', 'li', 'ij', 'ji', 'lj', 'jl', 'iy', 'yi', 'vw', 'wv', 'uv', 'vu', 'mn', 'nm']);
function costoScambio(f, j, c) {
  return SOMIGLIANTI.has(f[j] + c) || f[j - 1] === c || f[j + 1] === c ? 1 : 2;
}
function distanzaErrori(p, f) {
  const d = Array.from({ length: p.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= f.length; j++) d[0][j] = j;
  for (let i = 1; i <= p.length; i++) {
    for (let j = 1; j <= f.length; j++) {
      const sub = p[i - 1] === f[j - 1] ? 0 : costoScambio(f, j - 1, p[i - 1]);
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + sub);
      if (i > 1 && j > 1 && p[i - 1] === f[j - 2] && p[i - 2] === f[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[p.length][f.length];
}

// La forma tipica conta col seguito che vuole (steamcommunityoffer), ma davanti solo parole da truffa: in
// purchaseonline c'è chaseonline, ed è un'altra parola.
function formaIntera(pezzo, forma) {
  for (let i = pezzo.indexOf(forma); i >= 0; i = pezzo.indexOf(forma, i + 1)) {
    if (soloTruffa(pezzo.slice(0, i))) return true;
  }
  return false;
}

// La forma tipica con un errore, col marchio intero (steamcommunlty, posteitalia), e intorno solo parole da truffa
// (posteitaliaonline). Quante lettere può sbagliare dipende da quante ne ha oltre il marchio; con due sole, solo una
// al posto di un'altra, così posted non è posteid.
function formaConErrore(pezzo, forma, token) {
  const oltre = forma.length - token.length;
  const soglia = oltre >= 8 ? 2 : oltre >= 2 ? 1 : 0;
  if (!soglia || !pezzo.includes(token)) return false;
  const inizi = [];
  const fini = [];
  for (let k = 0; k <= pezzo.length; k++) {
    if (soloTruffa(pezzo.slice(0, k))) inizi.push(k);
    if (soloTruffa(pezzo.slice(k))) fini.push(k);
  }
  for (const a of inizi) {
    for (const b of fini) {
      const parte = pezzo.slice(a, b);
      if (parte === forma || !parte.includes(token) || Math.abs(parte.length - forma.length) > soglia) continue;
      if (oltre === 2 && parte.length !== forma.length) continue;
      if (distanzaErrori(parte, forma) <= soglia) return true;
    }
  }
  return false;
}

// Vero se `nome` (un'etichetta o più, separate da punti) porta il marchio `token` secondo la regola sopra.
// `scheletro` porta ogni pezzo alla forma con cui si legge a schermo (omoglifi, sosia).
function nominaMarchio(nome, token, scheletro = (x) => x) {
  if (!nome || !token || token.length < 3) return false; // un nome di una o due lettere sta in ogni parola (x-plane)
  const tok = scheletro(token);
  const forme = MARCHI_PAROLA.get(token) || (token.length <= CORTO ? [] : null);
  if (forme) {
    // Ogni pezzo com'è scritto (i numeri restano numeri) e come si legge (app1e è apple); marchi e forme sono già così.
    const letture = nome.split(/[.-]/).filter(Boolean).flatMap((p) => [p, scheletro(p)]);
    return letture.some((p) => p === token || attaccatoATruffa(p, token, !MARCHI_PAROLA.has(token)))
      || forme.some((f) => letture.some((p) => formaIntera(p, f) || formaConErrore(p, f, token)));
  }
  // Il trattino non spezza un marchio distintivo: pay-pal resta paypal.
  return nome.split('.').some((l) => {
    const unito = PAROLE_CON_MARCHIO.reduce((x, w) => x.split(w).join(' '), l.replace(/-/g, ''));
    return unito.includes(token) || scheletro(unito).includes(tok);
  });
}

// Parole che contengono un marchio distintivo senza c'entrare (amazonia, rosebay): si tolgono prima di cercarlo (#732).
// amazonas resta un sosia: amazonas-tours è nell'elenco deciso dall'owner sul #730.
const PAROLE_CON_MARCHIO = ['amazonian', 'amazonia', 'amazonite', 'amazonstone', 'stramazon', 'rosebay', 'forebay', 'bebay'];

// Indice per lookup veloce: eTLD+1 legittimo → brand (per non flaggare il vero).
const LEGIT_DOMAINS = new Map();
for (const b of BRANDS) {
  for (const d of b.domains) LEGIT_DOMAINS.set(d, b);
}

// Vero se l'eTLD+1 dato è un dominio legittimo di un brand noto.
function isLegitBrandDomain(registrable) {
  return LEGIT_DOMAINS.has(registrable);
}

// Il marchio di cui il sito è ufficiale; null se non lo è. Un indirizzo ufficiale che non è un sito intero (amazon.com.be
// sotto com.be, che la Public Suffix List non elenca) si trova dall'host, ma mai sopra il dominio registrabile: lì
// github.io coprirebbe chiunque ci pubblichi.
function legitBrandOf(registrable, host = '') {
  const b = LEGIT_DOMAINS.get(registrable);
  if (b || !registrable) return b || null;
  for (let h = String(host); h.length > registrable.length && h.endsWith('.' + registrable); h = h.slice(h.indexOf('.') + 1)) {
    const x = LEGIT_DOMAINS.get(h);
    if (x) return x;
  }
  return null;
}

module.exports = { BRANDS, LEGIT_DOMAINS, isLegitBrandDomain, legitBrandOf, MARCHI_PAROLA, nominaMarchio, restoDaTruffa, refusoDiMarchio };
