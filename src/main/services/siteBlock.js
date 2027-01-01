// Blocco apertura siti in blacklist (#170.3) e delle categorie scelte (#984): decide se un indirizzo va bloccato.
// Non notifica e non conosce le schede: lo chiamano _decisioneBlocco di tabs.js, l'unico passaggio di ogni cambio
// d'indirizzo (#590), e riquadriBloccati.js per i riquadri incorporati (#1277.1). Regole: tests/unit/siteBlock.test.mjs.

const NomiSito = require('../../shared/nomiSito.js');
const Sito = require('../../shared/stessoSito');

let enabled = true;
let useAdblockLists = true;
let userBlacklist = new Set(); // domini extra inseriti dall'utente

// Una voce salvata dall'utente letta con la regola di pagine e chat (#1275): una sola lettura per tutti gli elenchi.
function normalizeDomain(raw) {
  return NomiSito.daScritto(raw);
}

// Una voce come "facebook" o un IP non è mai un host reale: non entra nel Set dando falsa sicurezza.
function isValidDomain(host) {
  return NomiSito.valido(host);
}

function toBlacklistSet(list) {
  return new Set(list.map(normalizeDomain).filter(isValidDomain));
}

// Match per suffisso: "a.b.example.com" matcha "example.com".
function matchesSuffix(host, set) {
  if (!host || !set || !set.size) return false;
  let h = host;
  while (h) {
    if (set.has(h)) return true;
    const dot = h.indexOf('.');
    if (dot < 0) break;
    h = h.slice(dot + 1);
  }
  return false;
}

// Le voci di `voci` (la lista dell'utente com'è salvata) che fermano `url`, acceso o spento il blocco: la regola di
// isBlacklistedHost, per chi chiede «è già fra i bloccati?» e per chi ce lo mette o lo toglie (#1813.1).
function vociCheBloccano(url, voci) {
  let host = '';
  try { host = new URL(String(url || '')).hostname.toLowerCase().replace(/\.+$/, ''); } catch (_) { return []; }
  if (!host || !Array.isArray(voci)) return [];
  return voci.filter((v) => {
    const d = typeof v === 'string' ? normalizeDomain(v) : '';
    return isValidDomain(d) && matchesSuffix(host, new Set([d]));
  });
}

// L'host è in blacklist? (blacklist dedicata dell'utente, oppure — se
// abilitato — le liste pubbliche dell'ad-blocker.)
function isBlacklistedHost(host) {
  if (!host) return false;
  if (matchesSuffix(host, userBlacklist)) return true;
  if (useAdblockLists) {
    try {
      const ad = require('./adblock');
      if (ad && typeof ad.isBlockedSite === 'function' && ad.isBlockedSite(host)) return true;
    } catch (_) {}
  }
  return false;
}

// Decisione centrale. Ritorna { block, host, reason }. Nessuna eccezione per
// provenienza, nemmeno una ricerca (#590, scelta dell'owner): scavalca solo «Apri comunque».
// Una categoria scelta a parole (#984) ferma anche a blacklist spenta: reason 'categoria', `categoria` il suo testo.
function shouldBlockNavigation(targetUrl) {
  const res = { block: false, host: '', reason: '' };

  let u;
  try {
    u = new URL(targetUrl);
  } catch (_) {
    return res; // URL non valido: non interferiamo
  }
  // Solo navigazioni web top-level: le pagine interne di Filo non si bloccano mai.
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return res;

  // «sito.it.» è lo stesso host di «sito.it» per il DNS: senza, il punto finale aggira la lista.
  const host = u.hostname.toLowerCase().replace(/\.+$/, '');
  // Il nome come lo legge l'utente (münchen.de, non xn--mnchen-3ya.de): va in notifica e in chat.
  res.host = NomiSito.leggibile(host);

  if (enabled && isBlacklistedHost(host)) {
    res.block = true;
    res.reason = matchesSuffix(host, userBlacklist) ? 'blacklist' : 'lists';
    return res;
  }
  let cat = null;
  try { cat = require('./categorieSiti').categoriaDi(host); } catch (_) {}
  if (!cat) return res;
  res.block = true;
  res.reason = 'categoria';
  res.categoria = cat.testo;
  return res;
}

// Il motivo come lo sente il modello. Le liste pubbliche non sono la lista dell'utente: se il modello dice «la tua lista»,
// lui la cerca in Preferenze e non lo trova.
function motivoPerModello(reason) {
  if (reason === 'lists') return 'è fra i siti di pubblicità e tracciamento che Filo blocca da sé (non è nella lista dell\'utente)';
  if (reason === 'categoria') return 'è in una categoria di siti che l\'utente ha scelto di bloccare (Sicurezza, «Categorie bloccate»)';
  return 'è nella lista dei siti bloccati dell\'utente';
}

function configureFromSettings(settings) {
  const sb = (settings && settings.security && settings.security.siteBlock) || {};
  enabled = sb.enabled !== false;
  useAdblockLists = sb.useAdblockLists !== false;
  const list = Array.isArray(sb.blacklist) ? sb.blacklist : [];
  userBlacklist = toBlacklistSet(list);
  try { require('./categorieSiti').configura(sb); } catch (_) {}
}

// Per i test: imposta lo stato senza passare da settings.
function setForTest({ enabled: en, useAdblockLists: ual, blacklist } = {}) {
  if (en !== undefined) enabled = !!en;
  if (ual !== undefined) useAdblockLists = !!ual;
  if (Array.isArray(blacklist)) {
    userBlacklist = toBlacklistSet(blacklist);
  }
}

function status() {
  return {
    enabled,
    useAdblockLists,
    blacklistSize: userBlacklist.size,
  };
}

// Il sito su cui valgono un «Apri comunque» (#590) e un verdetto del modello (#985): il blog di una piattaforma che ospita
// i siti di chiunque (wordpress.com, medium.com) è suo, non di tutta la piattaforma.
function sitoDellHost(host) {
  return Sito.sitoDi(host, { tutteLePiattaforme: true }) || null;
}

// Lo stesso, da un indirizzo: null fuori dal web.
function sitoDi(url) {
  const s = String(url || '');
  return /^https?:\/\//i.test(s) ? sitoDellHost(s) : null;
}

module.exports = {
  sitoDi,
  sitoDellHost,
  configureFromSettings,
  shouldBlockNavigation,
  motivoPerModello,
  isBlacklistedHost,
  vociCheBloccano,
  matchesSuffix,
  normalizeDomain,
  setForTest,
  status,
};
