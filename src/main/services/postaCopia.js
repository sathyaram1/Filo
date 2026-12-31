// La copia invisibile di Gmail in cui il giro legge (#535): stesso accesso della scheda dell'utente, che non si muove mai.
// Una sola pagina, un gesto alla volta; una mail da leggere ci torna subito dopo. I gesti sono quelli di postaGmail.js.
// Prove: tests/posta-giro.spec.mjs.

'use strict';

const Schede = require('./schedeAperte');
const Gmail = require('./postaGmail');
const Resa = require('./paginaResa');

const { chiama, attendi, assesta } = Schede;

const TETTO_APERTURA = 45000;
const PAGINE_MAX = 5;

let vista = null;

// Riprovare la mail dopo non cambierebbe niente: il giro si ferma e dice perché. `riprovaMin`: dopo quanto si ritenta da sé.
function fermo(messaggio, riprovaMin = 60) {
  return Object.assign(new Error(messaggio), { ferma: true, riprovaMin });
}

const viva = () => !!vista && !vista.wc.isDestroyed();

let coda = Promise.resolve();
function unoAllaVolta(fn) {
  const p = coda.then(fn);
  coda = p.then(() => {}, () => {});
  return p;
}

async function apri({ url, sessione = null }) {
  const E = require('electron');
  const pulito = String(url).replace(/#.*$/, '');
  const view = Resa.vistaNascosta(E, sessione || await Resa.sessioneDellUtente(E, pulito), new URL(pulito).hostname);
  const wc = view.webContents;
  wc._filoPostaCopia = true;
  vista = { view, wc, query: '', fidati: false };
  wc.on('will-navigate', (ev, u) => { if (!Gmail.eGmail(u) && !Gmail.accessoGmail(u)) { try { ev.preventDefault(); } catch (_) {} } });
  let caduta = false;
  Promise.resolve(wc.loadURL(pulito)).catch((e) => { caduta = !/ERR_ABORTED/.test(String(e && e.message)); });
  let st = null;
  await attendi(async () => {
    if (caduta || Schede.vietata(wc.getURL())) return true;
    st = Gmail.eGmail(wc.getURL()) ? await Gmail.stato(wc) : null;
    return st && st.dentro;
  }, { tetto: TETTO_APERTURA, passo: 300 });
  if (st && st.dentro) { await assesta(wc); return st; }
  const accesso = !wc.isDestroyed() && Schede.vietata(wc.getURL());
  chiudi();
  if (accesso) throw fermo('Gmail chiede di entrare: apri una scheda di Gmail e accedi, poi riprendo da solo', 30);
  throw fermo(caduta ? 'Gmail non risponde, forse manca la rete' : 'Gmail non ha mostrato la casella', 15);
}

async function pronta(casella) {
  if (viva()) {
    const st = await Gmail.stato(vista.wc).catch(() => null);
    if (st && st.dentro) return st;
    chiudi();
  }
  return apri(casella);
}

function chiudi() {
  const v = vista;
  vista = null;
  if (v) Resa.chiudiVista(v.wc);
}

async function vaiAllaRicerca(query) {
  const { wc } = vista;
  // Da un elenco già aperto sulla stessa ricerca Gmail non cambia niente: si passa dalla posta in arrivo.
  if (vista.query === query) {
    const r = await chiama(wc, 'posta.vaiA', ['arrivo']);
    if (r && r.ok) await attendi(async () => { const s = await Gmail.stato(wc); return s && s.vista === 'elenco' && s.cartella === 'arrivo'; });
  }
  const c = await Gmail.cercaIn(wc, query);
  if (!c.ok) throw fermo('non trovo la casella di ricerca di Gmail');
  vista.query = query;
}

const firme = async (wc) => ((await chiama(wc, 'posta.righe', [100])) || []);
async function paginaDopo(prima) {
  const { wc } = vista;
  const r = await chiama(wc, 'posta.menoRecenti');
  if (!r || !r.ok) return false;
  const era = prima.map((x) => x.firma).join('\n');
  const ok = await attendi(async () => { const l = await firme(wc); return l.length && l.map((x) => x.firma).join('\n') !== era; }, { tetto: 6000 });
  await assesta(wc);
  return !!ok;
}

// Le righe dell'elenco per quella ricerca, fino a `max`. `intero`: non ce ne sono altre.
async function elenca(casella, { query, max }) {
  return unoAllaVolta(async () => {
    const st = await pronta(casella);
    if (!vista.fidati) { vista.fidati = true; await Gmail.forseInviati(vista.wc, st).catch(() => {}); }
    await vaiAllaRicerca(query);
    const viste = new Map();
    let altre = true;
    for (let p = 0; altre && p < PAGINE_MAX && viste.size < max; p++) {
      const righe = await firme(vista.wc);
      for (const r of righe) if (viste.size < max && !viste.has(r.firma)) viste.set(r.firma, r);
      altre = viste.size < max && righe.length > 0 && await paginaDopo(righe);
    }
    return { righe: [...viste.values()], intero: viste.size < max, account: st.account || '' };
  });
}

async function apriRiga(riga, query) {
  const { wc } = vista;
  const st = await Gmail.stato(wc);
  if (st && st.vista === 'conversazione' && wc.navigationHistory.canGoBack()) {
    wc.navigationHistory.goBack();
    await attendi(async () => { const s = await Gmail.stato(wc); return s && s.vista === 'elenco'; }, { tetto: 6000 });
    await assesta(wc);
  }
  let r = await chiama(wc, 'posta.apriRiga', [{ firma: riga.firma }]);
  if (!r || !r.ok) {
    await vaiAllaRicerca(query);
    for (let p = 0; p < PAGINE_MAX; p++) {
      r = await chiama(wc, 'posta.apriRiga', [{ firma: riga.firma }]);
      if ((r && r.ok) || !(await paginaDopo(await firme(wc)))) break;
    }
  }
  if (!r || !r.ok) throw new Error('la mail non è più nella posta in arrivo');
  const aperta = await attendi(async () => { const s = await Gmail.stato(wc); return s && s.vista === 'conversazione'; });
  if (!aperta) throw new Error('la mail non si è aperta');
  return r.riga;
}

// La discussione di una riga: { oggetto, messaggi, account }. Aprirla la segna come letta anche per l'utente: ci torna subito.
async function leggi(casella, riga, query) {
  return unoAllaVolta(async () => {
    const st = await pronta(casella);
    const aperta = await apriRiga(riga, query);
    let conv = null;
    try { conv = await Gmail.leggiConversazione(vista.wc); } finally {
      if (aperta.nuovo && viva()) {
        const r = await chiama(vista.wc, 'posta.daLeggere').catch(() => null);
        if (!r || !r.ok) throw fermo('in Gmail non trovo il comando «Segna come da leggere»: mi fermo per non farti risultare lette le mail che non hai aperto', 24 * 60);
        await assesta(vista.wc);
      }
    }
    if (!conv.messaggi.length) throw new Error('nella mail non ho trovato testo da leggere');
    return { ...conv, account: st.account || '' };
  });
}

module.exports = { elenca, leggi, chiudi: () => unoAllaVolta(chiudi), fermo };
