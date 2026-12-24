// Una scheda aperta da una pagina col clic dell'utente: la voleva, o è pubblicità che sfrutta il clic (#3254)? Qui stanno
// istruzioni, domanda, lettura della risposta e memoria per coppia di siti; non nasconde né chiude schede: lo fa
// src/main/tabs/schedeInGiudizio.js. Il banco che lo tara: tests/banco/schede-giudizio.mjs.

if (!globalThis.SN_ESTERNO) require('../../shared/contenutoEsterno.js');
if (!globalThis.SN_STESSO_SITO) require('../../shared/stessoSito.js');
const { memoria, inutileRiprovare, PAUSA_GUASTO_MS } = require('./giudiziRicordati');
const { indirizzoPerModello } = require('./indirizzoPerModello');

const LIMITI = Object.freeze({
  // Oltre, la scheda compare come senza giudizio: chi ha cliccato non aspetta un modello lento.
  ATTESA_MS: 1500,
  // La risposta arrivata dopo serve ancora: si ricorda per la volta dopo.
  RISPOSTA_MS: 15000,
  // Senza modello o senza crediti ogni chiamata fallirebbe uguale: intanto le schede non si nascondono nemmeno.
  PAUSA_GUASTO_MS,
  TITOLO: 160,
  TESTO: 80,
  RICORDATE: 20000,
});
const CHIAVE = 'sn_schede_giudizi';
const VOLUTA = 'voluta';
const PUBBLICITA = 'pubblicita';

const ISTRUZIONI = [
  'Una pagina web ha aperto una scheda nuova al clic o al tasto dell\'utente. Di\' se l\'utente la voleva o se è '
    + 'pubblicità agganciata al suo gesto.',
  'Guarda dove porta la scheda, nell\'ordine:\n'
    + '1. A un annuncio che l\'utente ha toccato di sua volontà, o a ciò che il pulsante o il collegamento '
    + 'nomina (un sito o un negozio chiamato per nome, «Compra» e una chat o un negozio): voluta.\n'
    + '2. A un servizio noto a cui le pagine mandano di proposito (social, chat, videochiamate, calendari, documenti '
    + 'condivisi, mappe, pagamenti, donazioni, negozi di app): voluta, anche se il testo toccato è generico o manca.\n'
    + '3. A un grande negozio o a un sito di viaggi: voluta se la pagina o il pulsante parlano di acquisti o di viaggi, o '
    + 'se è un pulsante; pubblicità se il clic è caduto su un video, su un testo, su uno spazio vuoto o in un sito di '
    + 'film, musica o file da scaricare.\n'
    + '4. A una rete pubblicitaria, scommesse, incontri, investimenti, sondaggi, premi, programmi da installare, '
    + 'promozioni, o a un dominio senza senso o che con la pagina non c\'entra: pubblicità, anche se il pulsante dice '
    + '«Play» o «Download».',
  'Un codice di affiliazione o di campagna (utm_, tag, aff, un rinvio che conta i clic) da solo non dice niente: '
    + 'lo portano anche le schede volute. «…» sta per un valore tolto da Filo. Nemmeno un titolo che manca '
    + 'o un sito personale dicono niente.',
  'Rispondi con una sola parola: voluta oppure pubblicita.',
].join('\n\n');

const unaRiga = (s, max) => {
  // Gli a capo e i separatori di riga scriverebbero una riga finta fra quelle di Filo.
  const t = String(s == null ? '' : s).replace(/[\s\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

const S = () => globalThis.SN_STESSO_SITO;
const sitoDi = (url) => {
  if (!/^https?:/i.test(String(url || ''))) return '';
  try { return S().sitoDi(url) || new URL(url).host; } catch (_) { return ''; }
};

// ── l'indirizzo che vede il modello ─────────────────────────────────────────
// Un indirizzo può portare quello che l'utente ha scritto (una ricerca, un'email) o un gettone d'accesso: al modello
// vanno sito, percorso e nomi dei parametri; dei valori solo quelli che dicono da quale campagna arriva il clic.
const PARAMETRI_DI_CAMPAGNA = /^(utm_[a-z]+|ref|ref_?src|source|src|aff|affid|aff_?id|affiliate|partner|campaign|camp|medium|tag|pid|zone|zone_?id|banner_?id|offer|offer_?id)$/i;
const VALORE_BREVE = /^[a-z0-9][a-z0-9_.-]{0,30}$/i;

function pezzoLeggibile(p) {
  let t = p;
  try { t = decodeURIComponent(p); } catch (_) {}
  if (/@|\s{2,}/.test(t)) return '…';
  // Un codice: cifre e lettere mischiate, senza le pause di un nome.
  const parole = t.split(/[-_.\s]+/);
  if (parole.some((x) => x.length > 24 || (x.length > 9 && /\d/.test(x) && /[a-z]/i.test(x)))) return '…';
  return unaRiga(t, 60);
}

// PURA.
function indirizzoPerModello(url) {
  let u = null;
  try { u = new URL(String(url || '')); } catch (_) { return ''; }
  if (!/^https?:$/.test(u.protocol)) return `${u.protocol}…`;
  const percorso = u.pathname.split('/').map((p) => (p ? pezzoLeggibile(p) : '')).join('/').replace(/(…\/)+…/g, '…');
  const params = [];
  for (const [k, v] of u.searchParams) {
    const nome = pezzoLeggibile(k);
    let valore = '…';
    if (PARAMETRI_DI_CAMPAGNA.test(k) && VALORE_BREVE.test(v)) valore = pezzoLeggibile(v);
    // Un rinvio porta la meta dentro un parametro: il suo sito dice dove si va davvero.
    else if (/^https?:\/\//i.test(v)) { const s = sitoDi(v); if (s) valore = `(${s})`; }
    params.push(`${nome}=${valore}`);
    if (params.length >= 12) break;
  }
  return unaRiga(`${u.protocol}//${u.host}${percorso}${params.length ? `?${params.join('&')}` : ''}`, LIMITI.INDIRIZZO);
}

// ── il gesto ────────────────────────────────────────────────────────────────
// Le parole le scrive Filo da un elenco chiuso; dalla pagina arriva solo il testo dell'elemento toccato.
const COSA = Object.freeze({
  pulsante: 'un pulsante', collegamento: 'un collegamento', immagine: 'un\'immagine', paragrafo: 'un testo della pagina',
  vuoto: 'uno spazio vuoto', video: 'il lettore di un video', campo: 'un campo da compilare', scelta: 'una casella o un menu a tendina',
});

function gestoInParole(gesto) {
  const g = gesto && typeof gesto === 'object' ? gesto : {};
  const cosa = Object.prototype.hasOwnProperty.call(COSA, g.tipo) ? COSA[g.tipo] : '';
  const testo = unaRiga(g.testo, LIMITI.TESTO);
  const base = g.tasto
    ? (g.tipo === 'campo' ? 'un tasto premuto in un campo da compilare' : cosa ? `un tasto premuto su ${cosa}` : 'un tasto premuto nella pagina')
    : (cosa ? `un clic su ${cosa}` : 'un clic, non si sa su cosa');
  return testo ? `${base}: «${testo}»` : base;
}

// PURA.
function domanda({ pagina, titolo, gesto, url } = {}) {
  const righe = [
    `Sito della pagina: ${sitoDi(pagina) || '(sconosciuto)'}`,
    `Titolo della pagina: ${unaRiga(titolo, LIMITI.TITOLO) || '(nessuno)'}`,
    `Gesto dell'utente: ${gestoInParole(gesto)}`,
  ];
  const riquadro = gesto && gesto.riquadro ? sitoDi(gesto.riquadro) : '';
  if (riquadro && riquadro !== sitoDi(pagina)) righe.push(`Il gesto è caduto in un riquadro di: ${riquadro}`);
  righe.push(`Indirizzo della scheda: ${indirizzoPerModello(url)}`);
  return [
    { role: 'system', content: ISTRUZIONI },
    { role: 'user', content: globalThis.SN_ESTERNO.imbusta({ tipo: 'SCHEDA_DA_GIUDICARE', testo: righe.join('\n'), conIntestazione: true }) },
  ];
}

// 'voluta', 'pubblicita' o null: una risposta fuori dall'elenco, o che le dice tutte e due, vale come nessuna. PURA.
function leggiRisposta(testo) {
  const t = String(testo || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const si = /\bvoluta\b/.test(t) && !/\bnon\s+voluta\b/.test(t);
  const no = /\bpubblicita\b/.test(t);
  if (si === no) return null;
  return si ? VOLUTA : PUBBLICITA;
}

// ── la memoria ──────────────────────────────────────────────────────────────
let acceso = true;
let chiamaModello = null;
let ricordo = null;
let caricamento = null;
let salvataggio = null;
let fermoFino = 0;
const inVolo = new Map();
// Quello che si impara in una finestra in incognito vive con lei, mai sul disco.
const inIncognito = new WeakMap();

const coppia = (pagina, url) => {
  const a = sitoDi(pagina); const b = sitoDi(url);
  return a && b ? `${a}\t${b}` : '';
};

function carica() {
  if (ricordo) return Promise.resolve(ricordo);
  if (!caricamento) {
    caricamento = (async () => {
      let r = null;
      try { r = await globalThis.SN_STORAGE.getRaw(CHIAVE, null); } catch (_) {}
      const c = r && typeof r === 'object' && r.coppie && typeof r.coppie === 'object' ? r.coppie : {};
      ricordo = new Map(Object.entries(c).filter(([, v]) => v === VOLUTA || v === PUBBLICITA));
      return ricordo;
    })();
  }
  return caricamento;
}

const scrivi = () => globalThis.SN_STORAGE.setRaw(CHIAVE, { coppie: Object.fromEntries(ricordo) });

function salva() {
  if (salvataggio) return;
  salvataggio = setTimeout(() => {
    salvataggio = null;
    while (ricordo.size > LIMITI.RICORDATE) ricordo.delete(ricordo.keys().next().value);
    Promise.resolve().then(scrivi).catch(() => {});
  }, 500);
  if (salvataggio.unref) salvataggio.unref();
}

// `finestra`: chi tiene le schede in incognito (il TabManager), null per una finestra normale.
function ricorda(k, esito, finestra = null) {
  if (!k) return;
  if (finestra) {
    if (!inIncognito.has(finestra)) inIncognito.set(finestra, new Map());
    inIncognito.get(finestra).set(k, esito);
    return;
  }
  carica().then((m) => { m.delete(k); m.set(k, esito); salva(); }).catch(() => {});
}

// Il giudizio già dato per questa coppia di siti, o null. Sincrono: lo chiede il gestore delle finestre.
function noto(pagina, url, { finestra = null } = {}) {
  const k = coppia(pagina, url);
  if (!k) return null;
  const suo = finestra && inIncognito.get(finestra);
  if (suo && suo.has(k)) return suo.get(k);
  return (ricordo && ricordo.get(k)) || null;
}

// «Apri» sull'avviso: l'utente la voleva, e la volta dopo si apre senza chiedere.
function segnaVoluta(pagina, url, { finestra = null } = {}) {
  ricorda(coppia(pagina, url), VOLUTA, finestra);
}

// ── il giudizio ─────────────────────────────────────────────────────────────
const configurazione = (e) => /^(NO_MODEL_FOR_ACTION|NO_OPEN_WEIGHTS_MODEL|NO_API_KEY)$/.test(String(e && e.code || ''))
  || [401, 402, 403, 404].includes(Number(e && e.status));

// Vero se una scheda va nascosta e giudicata: l'interruttore è acceso, e una chiamata può servire a qualcosa.
function attivo() { return acceso && !!chiamaModello && Date.now() >= fermoFino; }

async function chiama(dati) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), LIMITI.RISPOSTA_MS);
  try { return leggiRisposta(await chiamaModello(domanda(dati), ctl.signal)); } finally { clearTimeout(timer); }
}

// 'voluta', 'pubblicita' o null (nessun giudizio: la scheda compare come oggi). `wc`: la pagina che apre.
async function giudica({ pagina, titolo, gesto, url }, { finestra = null, wc = null } = {}) {
  const k = coppia(pagina, url);
  if (!k) return null;
  await carica();
  const gia = noto(pagina, url, { finestra });
  if (gia) return gia;
  if (!attivo()) return null;
  let privacy = 'campi';
  try { privacy = await globalThis.SN_DELICATE.chiede(pagina, { incognito: !!finestra, tipo: 'testo', wc }); } catch (_) {}
  if (privacy) return null;
  // Due aperture insieme verso la stessa coppia fanno una domanda; quelle in incognito non si mischiano con le altre.
  const volo = finestra ? null : inVolo.get(k);
  if (volo) return volo;
  const giro = chiama({ pagina, titolo, gesto, url }).then((esito) => {
    // «Apri» premuto mentre il modello rispondeva vince.
    const deciso = noto(pagina, url, { finestra });
    if (esito && !deciso) ricorda(k, esito, finestra);
    return deciso || esito;
  }, (e) => {
    if (configurazione(e)) fermoFino = Date.now() + LIMITI.PAUSA_GUASTO_MS;
    return null;
  });
  if (finestra) return giro;
  inVolo.set(k, giro);
  try { return await giro; } finally { inVolo.delete(k); }
}

// Cancellare la cronologia cancella anche queste coppie: dicono dove l'utente è stato. `pagine.sito` ne toglie uno solo.
async function dimentica(pagine) {
  const sito = pagine && pagine.sito ? String(pagine.sito) : '';
  await carica();
  const E = globalThis.SN_FILO_EVENTI;
  if (sito && E && typeof E.delSito === 'function') {
    for (const k of [...ricordo.keys()]) if (k.split('\t').some((s) => E.delSito(`https://${s}/`, sito))) ricordo.delete(k);
  } else ricordo.clear();
  try { await scrivi(); } catch (_) {}
}

function configureFromSettings(settings) {
  const s = settings && settings.schedePagine;
  acceso = !(s && s.giudizio === false);
  // Cambiate le preferenze, forse anche il modello o la chiave: un guasto di prima non vale più.
  fermoFino = 0;
  if (acceso) carica().catch(() => {});
}

function usaModello(fn) { chiamaModello = typeof fn === 'function' ? fn : null; }

let modelloVero;
const _perProve = {
  usaModelloFinto(fn) { if (modelloVero === undefined) modelloVero = chiamaModello; chiamaModello = fn; fermoFino = 0; },
  ripristina() { if (modelloVero !== undefined) { chiamaModello = modelloVero; modelloVero = undefined; } fermoFino = 0; },
  azzera() { ricordo = null; caricamento = null; fermoFino = 0; acceso = true; inVolo.clear(); clearTimeout(salvataggio); salvataggio = null; },
};

const api = {
  LIMITI, VOLUTA, PUBBLICITA, ISTRUZIONI, COSA, indirizzoPerModello, gestoInParole, domanda, leggiRisposta, sitoDi,
  noto, segnaVoluta, giudica, attivo, dimentica, configureFromSettings, usaModello, _perProve,
};
globalThis.SN_SCHEDE_GIUDIZIO = api;
module.exports = api;
