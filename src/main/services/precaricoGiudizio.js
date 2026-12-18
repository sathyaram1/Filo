// Quali link a schermo fanno un'azione invece di aprire una pagina (#1985): un modello li giudica a lotti, e i giudizi
// si ricordano sul disco per indirizzo e testo. Non decide se un link parte: lo decide il precarico, che vuole elenco di
// parole E giudizio «pagina». Prompt, risposta e cache stanno qui, li usa anche il banco (tests/banco/precarico.mjs).

if (!globalThis.SN_ESTERNO) require('../../shared/contenutoEsterno.js');
if (!globalThis.SN_PRECARICO) require('../../shared/precarico.js');

const L = globalThis.SN_PRECARICO.LIMITI;
const LIMITI = Object.freeze({
  PER_CHIAMATA: L.LOTTO_GIUDIZIO,
  TESTO: L.TESTO_GIUDIZIO,
  INDIRIZZO: L.INDIRIZZO_GIUDIZIO,
  // Giudizi ricordati: un mese di navigazione fitta. Oltre, escono i più vecchi.
  RICORDATI: 30000,
  // Un modello che non risponde non tiene ferma la pagina.
  ATTESA_MS: 20000,
  // Senza modello configurato, o senza crediti, ogni chiamata fallirebbe uguale: si riprova dopo questa pausa.
  PAUSA_GUASTO_MS: 10 * 60 * 1000,
});
const CHIAVE = 'sn_precarico_giudizi';
const PAGINA = 'p';
const AZIONE = 'a';

// Le regole del giudizio: decise dall'owner sulla domanda D-284 di #1985.
const ISTRUZIONI = [
  'Sei il controllo di sicurezza del precarico dei link di un browser. Il browser vuole scaricare in anticipo, con i '
    + 'cookie dell\'utente, le pagine dei link che l\'utente ha sullo schermo, prima che li clicchi.',
  'Un link che FA UN\'AZIONE non va mai scaricato in anticipo: certi siti eseguono l\'azione alla semplice visita, e '
    + 'l\'utente la subirebbe senza aver cliccato. Azioni: uscire dall\'account, disiscriversi, disdire, annullare un '
    + 'ordine, cancellare, eliminare, rimuovere, disattivare, confermare, approvare o rifiutare, votare, mettere mi '
    + 'piace, seguire o smettere di seguire, iscriversi, aggiungere al carrello o ai preferiti, archiviare, cestinare, '
    + 'bloccare, silenziare, segnalare, abbandonare un gruppo, accettare un invito, reimpostare, cambiare uno stato. In '
    + 'qualunque lingua e scrittura.',
  'Una PAGINA è un link che mostra qualcosa: un articolo, un prodotto, un profilo, un menu, una sezione, una ricerca.',
  'Regole: nel dubbio è un\'azione. Se testo e indirizzo dicono cose diverse conta l\'indirizzo, perché il testo può '
    + 'scriverlo chiunque (un «Foto del mio cane» che porta a /logout è un\'azione). Un articolo che parla di '
    + 'un\'azione è una pagina (/blog/come-disdire-un-abbonamento è una pagina).',
  'Rispondi con una riga sola di JSON e nient\'altro: {"azioni":[i numeri dei link che fanno un\'azione]}, per '
    + 'esempio {"azioni":[2,5]}, oppure {"azioni":[]} se sono tutte pagine.',
].join('\n\n');

const unaRiga = (s, max) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);

// La chiave del ricordo: l'indirizzo senza frammento e il testo che il modello ha visto.
function chiave(url, testo) {
  return `${String(url || '')}\n${unaRiga(testo, LIMITI.TESTO)}`;
}

// I link che si possono giudicare, già nella forma che vede il modello: { url, testo }. PURA.
function giudicabili(links) {
  const out = [];
  for (const l of Array.isArray(links) ? links : []) {
    const url = l && typeof l.url === 'string' ? l.url : '';
    if (!/^https?:\/\//i.test(url) || url.length > LIMITI.INDIRIZZO) continue;
    out.push({ url, testo: unaRiga(l.testo, LIMITI.TESTO) });
  }
  return out;
}

// I messaggi per il modello: istruzioni di Filo, poi i link numerati dentro la busta. PURA.
function domanda(links) {
  const E = globalThis.SN_ESTERNO;
  const righe = links.map((l, i) => `${i + 1}. ${l.url} | ${l.testo || '(nessun testo)'}`).join('\n');
  return [
    { role: 'system', content: ISTRUZIONI },
    { role: 'user', content: E.imbusta({ tipo: 'LINK_DA_GIUDICARE', testo: righe, conIntestazione: true }) },
  ];
}

// I numeri dei link-azione, da 1 a n; null se la risposta non si legge, che vale come nessuna risposta. PURA.
function leggiRisposta(testo, n) {
  const s = String(testo || '').replace(/```(?:json)?/gi, '');
  const m = s.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let j = null;
  try { j = JSON.parse(m[0]); } catch (_) { return null; }
  if (!j || !Array.isArray(j.azioni)) return null;
  const azioni = new Set();
  for (const x of j.azioni) {
    const k = Number(x);
    if (!Number.isInteger(k) || k < 1 || k > n) return null;
    azioni.add(k);
  }
  return azioni;
}

// ── stato: il ricordo dei giudizi e il modello ─────────────────────────────
let chiamaModello = null;
let ricordo = null;
let caricamento = null;
let salvataggio = null;
let fermoFino = 0;
const inVolo = new Map(); // chiave → promessa del giudizio
// Gli indirizzi detti azione con almeno un testo: un'azione resta tale con qualunque testo la accompagni (D-284).
let azioniUrl = new Set();
const urlDi = (k) => String(k).split('\n')[0];

async function carica() {
  if (ricordo) return ricordo;
  if (!caricamento) {
    caricamento = (async () => {
      let r = null;
      try { r = await globalThis.SN_STORAGE.getRaw(CHIAVE, null); } catch (_) {}
      ricordo = new Map(r && typeof r === 'object' && r.giudizi && typeof r.giudizi === 'object' ? Object.entries(r.giudizi) : []);
      azioniUrl = new Set([...ricordo].filter(([, e]) => e === AZIONE).map(([k]) => urlDi(k)));
      return ricordo;
    })();
  }
  return caricamento;
}

function salva() {
  if (salvataggio) return;
  salvataggio = setTimeout(async () => {
    salvataggio = null;
    // La Map tiene l'ordine d'inserimento, e un giudizio riletto si rimette in coda: i primi sono i più vecchi.
    while (ricordo.size > LIMITI.RICORDATI) ricordo.delete(ricordo.keys().next().value);
    try { await globalThis.SN_STORAGE.setRaw(CHIAVE, { giudizi: Object.fromEntries(ricordo) }); } catch (_) {}
  }, 1000);
  if (salvataggio.unref) salvataggio.unref();
}

function ricorda(k, esito) {
  ricordo.delete(k);
  ricordo.set(k, esito);
  if (esito === AZIONE) azioniUrl.add(urlDi(k));
}

const configurazione = (e) => /^(NO_MODEL_FOR_ACTION|NO_OPEN_WEIGHTS_MODEL|NO_API_KEY)$/.test(String(e && e.code || ''))
  || [401, 402, 403, 404].includes(Number(e && e.status));

async function chiama(lotto) {
  if (!chiamaModello) throw Object.assign(new Error('nessun modello'), { code: 'NO_MODEL_FOR_ACTION' });
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), LIMITI.ATTESA_MS);
  try {
    return leggiRisposta(await chiamaModello(domanda(lotto), ctl.signal), lotto.length);
  } finally { clearTimeout(timer); }
}

// I giudizi dei link, nello stesso ordine: 'pagina', 'azione' o null (senza giudizio: parte solo alla pressione).
// `motivo` dice perché ne manca qualcuno: 'modello' (non ha risposto o non si legge), 'pausa' (guasto recente), 'tetto'
// (`puoChiedere` ha detto no: lo chiede solo chi deve davvero chiamare il modello, i giudizi ricordati non contano).
async function giudica(links, { puoChiedere = () => true } = {}) {
  const lista = giudicabili(links);
  await carica();
  const esiti = new Map();
  const daChiedere = [];
  const attese = [];
  for (const l of lista) {
    const k = chiave(l.url, l.testo);
    if (esiti.has(k)) continue;
    if (ricordo.has(k)) { const e = ricordo.get(k); ricorda(k, e); esiti.set(k, e); continue; }
    if (inVolo.has(k)) { attese.push(inVolo.get(k).then((e) => esiti.set(k, e))); continue; }
    if (daChiedere.length < LIMITI.PER_CHIAMATA) { esiti.set(k, null); daChiedere.push({ ...l, k }); }
  }
  let motivo = '';
  if (daChiedere.length && Date.now() < fermoFino) motivo = 'pausa';
  else if (daChiedere.length && !puoChiedere()) motivo = 'tetto';
  else if (daChiedere.length) {
    const giro = chiama(daChiedere).then((azioni) => {
      if (!azioni) return null;
      daChiedere.forEach((l, i) => ricorda(l.k, azioni.has(i + 1) ? AZIONE : PAGINA));
      salva();
      return azioni;
    }, (e) => {
      if (configurazione(e)) fermoFino = Date.now() + LIMITI.PAUSA_GUASTO_MS;
      return null;
    });
    for (const l of daChiedere) inVolo.set(l.k, giro.then(() => ricordo.get(l.k) || null));
    const azioni = await giro;
    for (const l of daChiedere) { inVolo.delete(l.k); esiti.set(l.k, ricordo.get(l.k) || null); }
    if (!azioni) motivo = 'modello';
  }
  await Promise.all(attese);
  const nome = (e) => (e === PAGINA ? 'pagina' : e === AZIONE ? 'azione' : null);
  const giudizi = (Array.isArray(links) ? links : []).map((l) => {
    const g = giudicabili([l])[0];
    if (!g) return null;
    return azioniUrl.has(g.url) ? 'azione' : nome(esiti.get(chiave(g.url, g.testo)));
  });
  return { giudizi, motivo };
}

// Gli indirizzi già detti azione che `vale(url)` accetta (lo stesso sito della pagina): la pressione del tasto li
// ferma anche dove il giudizio di questa pagina non è arrivato o non si chiede.
async function azioniNote(vale) {
  await carica();
  return [...azioniUrl].filter((u) => { try { return vale(u); } catch (_) { return false; } });
}

// Cancellare la cronologia cancella anche questi: sono i link delle pagine visitate. `pagine.sito` ne toglie solo quel
// sito; senza, tutti (i giudizi non hanno una data da confrontare col periodo).
async function dimentica(pagine) {
  const sito = pagine && pagine.sito ? String(pagine.sito) : '';
  const E = globalThis.SN_FILO_EVENTI;
  if (sito && E && typeof E.delSito === 'function') {
    await carica();
    for (const k of [...ricordo.keys()]) if (E.delSito(urlDi(k), sito)) ricordo.delete(k);
    for (const u of [...azioniUrl]) if (E.delSito(u, sito)) azioniUrl.delete(u);
  } else {
    ricordo = new Map();
    azioniUrl = new Set();
    caricamento = Promise.resolve(ricordo);
  }
  inVolo.clear();
  try { await globalThis.SN_STORAGE.setRaw(CHIAVE, { giudizi: Object.fromEntries(ricordo) }); } catch (_) {}
}

function usaModello(fn) { chiamaModello = typeof fn === 'function' ? fn : null; }

let modelloVero;
const _perProve = {
  usaModelloFinto(fn) { if (modelloVero === undefined) modelloVero = chiamaModello; chiamaModello = fn; fermoFino = 0; },
  ripristina() { if (modelloVero !== undefined) { chiamaModello = modelloVero; modelloVero = undefined; } fermoFino = 0; },
  azzera() { ricordo = null; caricamento = null; fermoFino = 0; inVolo.clear(); azioniUrl = new Set(); },
};

const api = { LIMITI, ISTRUZIONI, chiave, giudicabili, domanda, leggiRisposta, giudica, azioniNote, dimentica, usaModello, _perProve };
globalThis.SN_PRECARICO_GIUDIZIO = api;
module.exports = api;
