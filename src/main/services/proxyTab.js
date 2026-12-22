// Proxy per-tab «Apri da un altro paese»: (paese, tier) → config proxy per una session.
// Nessun provider integrato: l'endpoint è un template con `{country}`, da env o settings.
// Con socks5 i nomi li risolve il proxy. Niente electron qui: la parte pura gira sotto node.

'use strict';

// Location curate per la UI; `resolve` accetta comunque qualsiasi codice a due lettere: il
// linguaggio naturale può chiedere paesi fuori lista.
const LOCATIONS = [
  { code: 'us', label: 'Stati Uniti', flag: '🇺🇸' },
  { code: 'gb', label: 'Regno Unito', flag: '🇬🇧' },
  { code: 'fr', label: 'Francia', flag: '🇫🇷' },
  { code: 'de', label: 'Germania', flag: '🇩🇪' },
  { code: 'es', label: 'Spagna', flag: '🇪🇸' },
  { code: 'nl', label: 'Paesi Bassi', flag: '🇳🇱' },
  { code: 'jp', label: 'Giappone', flag: '🇯🇵' },
];

// Datacenter di default, residenziale quando il sito blocca gli IP datacenter; la decisione
// sta nelle regole d'azione, qui c'è solo la selezione.
const TIERS = { DATACENTER: 'datacenter', RESIDENTIAL: 'residential' };

function normalizeCountry(country) {
  const c = String(country || '').trim().toLowerCase();
  return /^[a-z]{2}$/.test(c) ? c : null;
}

function normalizeTier(tier) {
  return tier === TIERS.RESIDENTIAL ? TIERS.RESIDENTIAL : TIERS.DATACENTER;
}

// env > impostazioni; `env` è iniettabile per i test.
function configFrom(settings, env = process.env) {
  const s = (settings && settings.proxy) || {};
  return {
    datacenter: String(env.FILO_PROXY_DATACENTER || s.datacenter || '').trim(),
    residential: String(env.FILO_PROXY_RESIDENTIAL || s.residential || '').trim(),
    bypass: String(env.FILO_PROXY_BYPASS || s.bypass || '').trim(),
  };
}

function isConfigured(settings, env = process.env) {
  return !!configFrom(settings, env).datacenter;
}

// Host del fornitore (mai le credenziali del template): la pagina Sicurezza lo
// dichiara a chi apre schede da un altro paese. '' se manca o non si legge.
function providerHost(settings, env = process.env) {
  const tmpl = configFrom(settings, env).datacenter;
  if (!tmpl) return '';
  const ep = endpointFor(tmpl, 'us');
  if (!ep) return '';
  try { return new URL(ep.proxyRules).hostname || ''; } catch (_) { return ''; }
}

// Sostituisce {country}/{COUNTRY} nel template e separa le credenziali dall'endpoint: Chromium non le accetta dentro
// proxyRules, per i proxy HTTP passano dall'evento `login` (sotto). La lettura è SN_CONST.leggiProxy, la stessa dei
// segreti custoditi (#2134.2).
function endpointFor(template, country) {
  const filled = String(template)
    .replace(/\{country\}/g, country)
    .replace(/\{COUNTRY\}/g, country.toUpperCase());
  if (!globalThis.SN_CONST) require('../../shared/constants.js');
  const p = globalThis.SN_CONST.leggiProxy(filled);
  if (!p || !p.uso) return null;
  if (!p.senzaSchema) return p.uso;
  const indirizzo = p.uso.proxyRules.replace(/^[^:]+:\/\//, '');
  const sentito = schemaSentito.get(chiaveSentito(indirizzo, p.uso.auth));
  return sentito ? { ...p.uso, proxyRules: `${sentito}://${indirizzo}` } : { ...p.uso, daSentire: indirizzo };
}

// Uno schema non scritto è un'ipotesi (SN_CONST.leggiProxy): chi parla solo socks5 si perderebbe in http, e viceversa
// (#2646.1). Lo si chiede al fornitore la prima volta: un socks5 risponde 0x05, un proxy http «HTTP/». Con le
// credenziali si chiede prima l'http, perché in socks5 Chromium non le manda e chi parla i due sulla stessa porta
// (gli elenchi di Webshare) va preso in http. Restano solo le risposte certe; senza, vale l'ipotesi.
const schemaSentito = new Map(); // chiaveSentito → 'socks5' | 'http'
const chiaveSentito = (indirizzo, auth) => `${auth && auth.username ? 'c' : ''}|${indirizzo}`;
const SONDA_MS = 2500;
const SALUTO = Buffer.from([0x05, 0x01, 0x00, 0x0d, 0x0a, 0x0d, 0x0a]);
const DOMANDA_HTTP = Buffer.from('GET / HTTP/1.0\r\n\r\n', 'latin1');
async function sondaSchema(indirizzo, { ms = SONDA_MS, primaHttp = false } = {}) {
  let u;
  try { u = new URL(`http://${indirizzo}`); } catch (_) { return null; }
  if (!u.port) return null;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const domande = primaHttp ? [DOMANDA_HTTP, SALUTO] : [SALUTO];
  const scadenza = Date.now() + ms;
  for (let i = 0; i < domande.length; i++) {
    const resto = scadenza - Date.now();
    if (resto <= 0) return null;
    // Un socks5 che tace davanti all'http non deve mangiarsi anche il tempo del saluto socks5.
    const r = await chiediSchema(host, Number(u.port), domande[i], Math.floor(resto / (domande.length - i)));
    if (r) return r;
  }
  return null;
}

function chiediSchema(host, port, domanda, ms) {
  return new Promise((fine) => {
    let s = null;
    let finito = false;
    const chiudi = (x) => {
      if (finito) return;
      finito = true;
      clearTimeout(t);
      try { s.destroy(); } catch (_) {}
      fine(x);
    };
    const t = setTimeout(() => chiudi(null), ms);
    try { s = require('net').connect({ host, port }); } catch (_) { chiudi(null); return; }
    s.on('error', () => chiudi(null));
    s.on('close', () => chiudi(null));
    s.once('connect', () => s.write(domanda));
    s.once('data', (b) => chiudi(b[0] === 0x05 ? 'socks5' : b.toString('latin1', 0, 5) === 'HTTP/' ? 'http' : null));
  });
}

// resolve, con lo schema non scritto chiesto al fornitore la prima volta: lo usano la scheda e i programmi che
// scaricano per lei, così escono dalla stessa porta.
async function resolveSentito(country, opzioni = {}, { sonda = sondaSchema } = {}) {
  const r = resolve(country, opzioni);
  if (!r || !r.daSentire) return r;
  const primaHttp = !!(r.auth && r.auth.username);
  const schema = await sonda(r.daSentire, { primaHttp });
  if (schema === 'socks5' || schema === 'http') schemaSentito.set(chiaveSentito(r.daSentire, r.auth), schema);
  return resolve(country, opzioni);
}

// Niente fallback fra tier: la scelta è del chiamante. null se il tier non è configurato.
function resolve(country, { tier, settings, env } = {}) {
  const code = normalizeCountry(country);
  if (!code) return null;
  const t = normalizeTier(tier);
  const cfg = configFrom(settings, env || process.env);
  const template = t === TIERS.RESIDENTIAL ? cfg.residential : cfg.datacenter;
  if (!template) return null;
  const ep = endpointFor(template, code);
  if (!ep) return null;
  return {
    country: code,
    tier: t,
    proxyRules: ep.proxyRules,
    bypassRules: cfg.bypass || '',
    auth: ep.auth,
    ...(ep.daSentire ? { daSentire: ep.daSentire } : {}),
  };
}

// Chromium chiede le credenziali del proxy con l'evento `login` su app: si mappa la session
// della partition alle sue, e l'handler globale risponde solo per quelle registrate.

// Accanto alle credenziali, le regole: chi esce per conto della scheda (la finestra nascosta dei link) le ripete uguali.
const authBySession = new Map(); // partition → { ses, auth, rete: { proxyRules, proxyBypassRules } | null }
let loginWired = false;

function wireLoginHandler() {
  if (loginWired) return;
  let app = null;
  try { ({ app } = require('electron')); } catch (_) { return; }
  if (!app || typeof app.on !== 'function') return;
  loginWired = true;
  app.on('login', (event, webContents, _request, authInfo, callback) => {
    if (!authInfo || !authInfo.isProxy || !webContents) return;
    const auth = credenzialiDellaSessione(webContents.session);
    if (!auth) return;
    event.preventDefault();
    try { callback(auth.username, auth.password); } catch (_) {}
  });
}

// L'ultima registrazione di ogni sessione, anche dopo clearPartitionAuth: la sessione la ricorda lei, col suo proxy.
const ultimaReteDi = new WeakMap(); // ses → { chiave, partition, paese }

// Chromium ricorda la password del proxy per indirizzo: un fornitore col paese nel nome utente ha lo stesso indirizzo
// per ogni paese, e senza dimenticare le credenziali vecchie si uscirebbe dal paese di prima (#1272).
function dimenticaSeCambia(ses, ultima) {
  if (!ses || typeof ses !== 'object') return null;
  const prima = ultimaReteDi.get(ses);
  ultimaReteDi.set(ses, ultima);
  if (prima === undefined || prima.chiave === ultima.chiave) return null;
  return Promise.resolve()
    .then(() => (typeof ses.clearAuthCache === 'function' ? ses.clearAuthCache() : null))
    .then(() => (typeof ses.closeAllConnections === 'function' ? ses.closeAllConnections() : null))
    .catch(() => {});
}

// La partition proxata con regole e credenziali di `resolved` (quello di resolve()). Torna la promessa da aspettare
// prima di caricare quando le credenziali vecchie vanno dimenticate, altrimenti null.
function registraRete(partition, ses, { proxyRules = '', bypassRules = '', auth = null, country = '', tier = '' } = {}) {
  const conAuth = auth && auth.username ? auth : null;
  const rete = proxyRules ? { proxyRules, ...(bypassRules ? { proxyBypassRules: bypassRules } : {}) } : null;
  const paese = paeseDi({ country, tier });
  const chiave = JSON.stringify([proxyRules, bypassRules, conAuth && conAuth.username, conAuth && conAuth.password]);
  const dimentica = dimenticaSeCambia(ses, { chiave, partition, paese });
  if (!conAuth && !rete) { authBySession.delete(partition); return dimentica; }
  authBySession.set(partition, { ses, auth: conAuth, rete, paese });
  if (conAuth) wireLoginHandler();
  return dimentica;
}

// La sessione di `partition` pronta a uscire da `resolved` (quello di resolve()), da aspettare prima di usarla: nuova, o
// quella di una scheda già chiusa. La stessa strada per la scheda e per un suo file rifatto. `scope`: la partizione
// della finestra incognito a cui appartiene, di cui segue le protezioni. Rifiuta se il proxy non si può applicare.
function creaSessione(partition, scope) {
  const crea = () => require('electron').session.fromPartition(partition);
  return scope ? require('./sessioni').diIncognito(crea, scope) : crea();
}
async function instrada(partition, resolved, { scope = '', crea = creaSessione } = {}) {
  const ses = crea(partition, scope);
  await ses.setProxy({
    proxyRules: resolved.proxyRules,
    ...(resolved.bypassRules ? { proxyBypassRules: resolved.bypassRules } : {}),
  });
  await registraRete(partition, ses, resolved);
  return ses;
}

// { partition, paese } dell'ultimo paese da cui è uscita la sessione, anche a scheda chiusa; null se non ne ha avuto uno.
function ultimaUscitaDi(ses) {
  const u = ses && typeof ses === 'object' ? ultimaReteDi.get(ses) : null;
  return u && u.paese ? { partition: u.partition, paese: u.paese } : null;
}

function clearPartitionAuth(partition) {
  authBySession.delete(partition);
}

function voceDellaSessione(ses) {
  if (!ses) return null;
  for (const v of authBySession.values()) if (v.ses === ses) return v;
  return null;
}

function credenzialiDellaSessione(ses) {
  const v = voceDellaSessione(ses);
  return v && v.auth ? v.auth : null;
}

// { proxyRules, proxyBypassRules?, auth } della sessione proxata, o null per una sessione che esce come il sistema.
function reteDellaSessione(ses) {
  const v = voceDellaSessione(ses);
  return v && v.rete ? { ...v.rete, auth: v.auth } : null;
}

// La regola «apri sempre da un altro paese» (#152) che vale per `url`, o null: la sceglie qui sia la scheda che naviga sia
// chi decide se un sito si può contattare dalla connessione vera (#1273.3).
function regolaPer(url, regole) {
  if (!regole || !/^https?:\/\//i.test(String(url || ''))) return null;
  const dom = require('../../shared/stessoSito').voceSalvata(String(url), Object.keys(regole));
  return (dom && regole[dom] && regole[dom].country && regole[dom]) || null;
}

// Le regole lette dalla memoria di Filo. Un errore si propaga: chi le chiede per contattare un sito, nel dubbio non lo contatta.
async function leggiRegole() {
  const FM = globalThis.SN_FILO_MEMORY;
  return (FM && (await FM.listProxyRules())) || {};
}

// Un programma esterno (yt-dlp) vuole il proxy come indirizzo intero; i socks con i nomi risolti dal proxy, come fa
// Chromium: il DNS di casa direbbe il sito a chi guarda la rete. '' per uno schema che il programma non sa usare.
const SCHEMI_PROGRAMMA = Object.freeze({ http: 'http', https: 'https', socks4: 'socks4a', socks5: 'socks5h' });
function indirizzoPerProgramma(proxyRules, auth = null) {
  let u;
  try { u = new URL(String(proxyRules || '').trim()); } catch (_) { return ''; }
  const schema = SCHEMI_PROGRAMMA[u.protocol.replace(/:$/, '').toLowerCase()];
  if (!schema || !u.hostname) return '';
  const chi = auth && auth.username ? `${encodeURIComponent(auth.username)}:${encodeURIComponent(auth.password || '')}@` : '';
  return `${schema}://${chi}${u.host}`;
}

// La regola unica di un paese valido, anche per quello scritto sulla riga di uno scaricamento (downloads.js).
const paeseDi = (p) => (p && normalizeCountry(p.country) ? { country: normalizeCountry(p.country), tier: normalizeTier(p.tier) } : null);
const stessoPaese = (a, b) => !!a && !!b && a.country === b.country && a.tier === b.tier;

// Il paese da cui esce una sessione proxata ancora viva, o null.
function paeseDellaSessione(ses) {
  const v = voceDellaSessione(ses);
  return (v && v.rete && v.paese) || null;
}

// Da dove esce chi rifà un lavoro per conto di una scheda (#2301, #2301.1): `{ voce }` dal proxy vivo della sua
// sessione, `{ resolved }` dal paese già scelto per quel lavoro (`paese`, per «Riprova») o dalla regola del sito, `{}`
// diretto. Il paese del lavoro vince sulla scheda, che nel frattempo può essere passata a un altro. Se un paese vale ma non si può usare, `{ rifiuto }`: mai la connessione vera al suo posto. `paese` torna solo
// se non viene dalla regola, che si rilegge. La usano i programmi esterni (uscitaPerProgramma) e i file rifatti.
async function sceltaUscita({ ses = null, url = '', paese = null, regole = leggiRegole,
  impostazioni = async () => globalThis.SN_STORAGE?.getSettings?.(), sonda = sondaSchema } = {}) {
  const voce = voceDellaSessione(ses);
  let scelta = paeseDi(paese);
  if (voce && voce.rete && (!scelta || stessoPaese(voce.paese, scelta))) return { voce, paese: voce.paese || null };
  const tieni = scelta;
  if (!scelta) {
    try { scelta = paeseDi(regolaPer(url, await regole())); } catch (_) { return { rifiuto: true, paese: null }; }
  }
  if (!scelta) return { paese: null };
  let settings = null;
  try { settings = await impostazioni(); } catch (_) {}
  const resolved = await resolveSentito(scelta.country, { tier: scelta.tier, settings }, { sonda });
  return resolved ? { resolved, paese: tieni } : { rifiuto: true, paese: tieni };
}

async function uscitaPerProgramma(opzioni = {}) {
  const u = await sceltaUscita(opzioni);
  if (u.rifiuto) return u;
  let proxy = '';
  if (u.voce) proxy = indirizzoPerProgramma(u.voce.rete.proxyRules, u.voce.auth);
  else if (u.resolved) proxy = indirizzoPerProgramma(u.resolved.proxyRules, u.resolved.auth);
  else return { proxy: '', paese: null };
  return proxy ? { proxy, paese: u.paese } : { rifiuto: true, paese: u.paese };
}

module.exports = {
  regolaPer,
  leggiRegole,
  LOCATIONS,
  TIERS,
  normalizeCountry,
  normalizeTier,
  configFrom,
  isConfigured,
  providerHost,
  endpointFor,
  resolve,
  resolveSentito,
  sondaSchema,
  paeseDi,
  stessoPaese,
  registraRete,
  instrada,
  ultimaUscitaDi,
  clearPartitionAuth,
  credenzialiDellaSessione,
  reteDellaSessione,
  indirizzoPerProgramma,
  uscitaPerProgramma,
  sceltaUscita,
  paeseDellaSessione,
};
