// Una scheda aperta da una pagina col clic dell'utente: la voleva, o è pubblicità che sfrutta il clic (#3254)? Qui stanno
// istruzioni, domanda, lettura della risposta e memoria per coppia di siti; non nasconde né chiude schede: lo fa
// src/main/tabs/schedeInGiudizio.js. Il banco che lo tara: tests/banco/schede-giudizio.mjs.

if (!globalThis.SN_ESTERNO) require('../../shared/contenutoEsterno.js');
if (!globalThis.SN_STESSO_SITO) require('../../shared/stessoSito.js');

const LIMITI = Object.freeze({
  // Oltre, la scheda compare come senza giudizio: chi ha cliccato non aspetta un modello lento.
  ATTESA_MS: 1500,
  // La risposta arrivata dopo serve ancora: si ricorda per la volta dopo.
  RISPOSTA_MS: 15000,
  // Senza modello o senza crediti ogni chiamata fallirebbe uguale: intanto le schede non si nascondono nemmeno.
  PAUSA_GUASTO_MS: 10 * 60 * 1000,
  TITOLO: 160,
  TESTO: 80,
  INDIRIZZO: 300,
  RICORDATE: 20000,
});
const CHIAVE = 'sn_schede_giudizi';
const VOLUTA = 'voluta';
const PUBBLICITA = 'pubblicita';

const ISTRUZIONI = [
  'Sei il blocco delle pubblicità di un browser. Un sito ha appena aperto una scheda nuova sfruttando un clic o un tasto '
    + 'dell\'utente. Devi dire se l\'utente voleva quella scheda o se è pubblicità che il sito ha agganciato al suo gesto.',
  'VOLUTA: la scheda è la conseguenza di quello che l\'utente ha toccato. Per esempio un pagamento o un accesso, un '
    + 'documento o una fattura, la condivisione su un social, una riunione, una mappa, una chat di assistenza, un negozio '
    + 'raggiunto da un pulsante che ne parla, il lettore di un video, un sito del progetto o dell\'azienda.',
  'PUBBLICITA: la scheda non c\'entra con quello che l\'utente ha toccato. Tipico: il clic è caduto su un paragrafo, su '
    + 'uno spazio vuoto, su «Play», su «Download» o in un campo, e la scheda porta a una rete pubblicitaria, a scommesse, '
    + 'incontri, premi, estensioni o programmi da installare, sondaggi, criptovalute, o a un dominio senza senso.',
  'Come decidere:\n'
    + '- Confronta sempre quello che è stato toccato con l\'indirizzo della scheda: conta se il secondo è la '
    + 'conseguenza del primo.\n'
    + '- Un codice di affiliazione o di campagna nell\'indirizzo (utm_, ref, tag, aff, un rinvio che conta i clic) non '
    + 'basta a farne una pubblicità, se la scheda mostra ciò che il pulsante nomina.\n'
    + '- Se l\'utente ha toccato lui stesso un annuncio e la scheda porta a quell\'annuncio, è voluta.\n'
    + '- Un pulsante o un\'immagine senza testo dice poco: guarda se il sito della scheda è un servizio che una pagina '
    + 'così userebbe.\n'
    + '- I valori lunghi o personali dell\'indirizzo sono stati tolti e sostituiti da «…»: non è un segnale.\n'
    + '- I due errori pesano uguale: non pendere da una parte.',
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
  const prima = acceso;
  acceso = !(s && s.giudizio === false);
  // Riacceso, o cambiato il modello: un guasto di prima non vale più.
  if (!prima || acceso) fermoFino = 0;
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
