// Lista curata di eTLD+1 fidati per IDENTITÀ, confronto ESATTO: un sosia ha sempre un eTLD+1
// diverso. Se combacia si saltano impersonazione e LLM, ma NON certifica la sicurezza:
// certificato, contenuto misto e download girano comunque. Allungarla è sicuro.

'use strict';

const { BRANDS } = require('./brands');
const { getDomainInfo } = require('./psl');

const EXTRA = [
  'bing.com', 'duckduckgo.com', 'wikipedia.org', 'wikimedia.org',
  'reddit.com', 'quora.com', 'medium.com', 'stackoverflow.com',
  'stackexchange.com',
  // Domini ufficiali che contengono "google": senza, il match combosquat li segnalerebbe.
  'youtube.com', 'youtu.be', 'google.co.uk', 'google.de', 'google.fr',
  'google.es', 'android.com', 'chromium.org', 'gstatic.com',
  'googleusercontent.com', 'googleapis.com', 'googletagmanager.com',
  'google-analytics.com', 'youtube-nocookie.com', 'ggpht.com', 'doubleclick.net', 'withgoogle.com',
  'goo.gl', 'recaptcha.net', 'googleblog.com', 'googlesource.com', 'googlevideo.com', 'googlesyndication.com',
  'googleadservices.com', 'youtubekids.com', 'youtube.github.io',
  // CDN e infrastruttura di altri brand: contengono il token del brand ma sono ufficiali.
  'fbcdn.net', 'cdninstagram.com', 'licdn.com', 'twimg.com',
  'paypalobjects.com', 'icloud-content.com', 'amazon-adsystem.com',
  'media-amazon.com', 'ssl-images-amazon.com', 'images-amazon.com',
  'githubusercontent.com', 'githubassets.com', 'githubstatus.com', 'netflixtechblog.com', 'facebookmail.com',
  // Microsoft / Apple ecosistema
  'bing.net', 'msn.com', 'skype.com', 'xbox.com', 'windows.com',
  'sharepoint.com', 'onedrive.com', 'azure.com', 'visualstudio.com',
  'gitlab.com', 'bitbucket.org', 'npmjs.com', 'pypi.org', 'cloudflare.com',
  'jsdelivr.net', 'unpkg.com', 'vercel.app', 'netlify.app', 'heroku.com',
  'digitalocean.com', 'aws.amazon.com', 'amazonaws.com',
  'bbc.com', 'bbc.co.uk', 'cnn.com', 'nytimes.com', 'theguardian.com',
  'repubblica.it', 'corriere.it', 'ilsole24ore.com', 'ansa.it', 'rai.it',
  'gazzetta.it', 'lastampa.it',
  'spotify.com', 'twitch.tv', 'primevideo.com', 'disneyplus.com',
  'soundcloud.com', 'vimeo.com', 'fandom.com',
  // Servizi / produttività
  'notion.so', 'slack.com', 'zoom.us', 'trello.com', 'atlassian.com',
  'figma.com', 'canva.com', 'adobe.com', 'wordpress.com', 'wordpress.org',
  'mozilla.org', 'archive.org', 'imdb.com',
  'gov.it', 'agid.gov.it', 'inps.it', 'agenziaentrate.gov.it',
  'spid.gov.it', 'pagopa.it', 'governo.it',
  // Siti veri di altri che portano il nome di un marchio dell'elenco
  'aruba.com', 'visitaruba.com', 'arubanetworks.com', 'arubainstanton.com', 'mediolanumforum.it', 'finecooking.com',
  'intesa.it', 'laposte.fr', 'laposte.net', 'laposte.com', 'lapostegroupe.com', 'lapostemobile.fr',
  'openai.com', 'anthropic.com', 'claude.ai', 'chatgpt.com',
  'huggingface.co', 'perplexity.ai', 'gemini.google.com',
];

const WHITELIST = new Set();
for (const b of BRANDS) for (const d of b.domains) WHITELIST.add(d);
for (const d of EXTRA) WHITELIST.add(d);

// Una voce che è essa stessa un suffisso pubblico (gov.it, dove registra solo lo Stato) copre ogni sito sotto di lei:
// salute.gov.it è un sito a sé per cookie e impronte, ma resta fidato. Le piattaforme (vercel.app) non sono suffissi qui.
const SUFFISSI_FIDATI = new Set([...WHITELIST].filter((d) => (getDomainInfo(d) || {}).suffixOnly));

// Confronto esatto dell'eTLD+1 normalizzato con la lista.
function isWhitelisted(registrable) {
  if (!registrable) return false;
  return WHITELIST.has(registrable) || SUFFISSI_FIDATI.has(registrable.slice(registrable.indexOf('.') + 1));
}

// Le pagine che chiunque pubblica sotto un dominio in whitelist (il dominio dice chi ospita, non chi ha scritto) e chi
// ne è il proprietario nel percorso: l'elenco è uno solo, in src/shared/piattaformeCondivise.js.
const { hostedPlatform, hostedOwner, pagePath } = require('../../../shared/piattaformeCondivise.js');

module.exports = { WHITELIST, isWhitelisted, hostedPlatform, hostedOwner, pagePath };
