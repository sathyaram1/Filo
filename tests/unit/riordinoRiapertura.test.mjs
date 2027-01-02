// #349 — il riordino alla riapertura: la barra si riordina anche senza archiviare, l'avviso c'è sempre e dice cosa è
// successo, un giudizio mancato lascia traccia, l'ultimo uso di ogni scheda sopravvive al riavvio.
// Electron è finto: qui conta cosa fa il gestore delle schede, non la finestra.

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { EventEmitter } from 'node:events';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const finto = { get: (t, k) => (k in t ? t[k] : new Proxy(function () {}, finto)), apply: () => new Proxy(function () {}, finto), construct: () => new Proxy({}, finto) };
const electron = new Proxy({ app: { getPath: () => tmpdir(), on() {}, isPackaged: false, getVersion: () => '0.0.0' } }, finto);
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return electron;
  return origLoad.call(this, request, parent, isMain);
};
const { TabManager } = require(join(ROOT, 'src', 'main', 'tabs.js'));
require(join(ROOT, 'src', 'shared', 'tabTriage.js'));
const T = globalThis.SN_TAB_TRIAGE;

const BLU = 'rgb(40, 80, 200)';
const VERDE = 'rgb(40, 200, 80)';
const ROSSO = 'rgb(200, 40, 40)';

// Aperte blu → verde → rosso: per tinta l'ordine giusto è rosso → verde → blu. L'attiva è la blu, mai candidata.
function gestore() {
  const tm = Object.create(TabManager.prototype);
  const scheda = (id, url, identityColor) => ({ id, url, _salvataPer: url, title: id, identityColor, scrollPct: 0, formDirty: false, view: {}, _dallaSessione: true });
  tm.tabs = [scheda('blu', 'https://blu.example/', BLU), scheda('verde', 'https://verde.example/', VERDE), scheda('rosso', 'https://rosso.example/', ROSSO)];
  tm.activeId = 'blu';
  tm._riapertaAlle = Date.now() - 1000;
  tm.incognito = false;
  tm._sempreAperte = [];
  tm._identityColorCache = new Map();
  tm.avvisi = [];
  tm.azioni = [];
  tm.win = { webContents: { send: (canale, dati) => { if (canale === 'shell:toast') { tm.avvisi.push(dati.text); tm.azioni.push((dati.opts && dati.opts.actions) || []); } } } };
  tm.broadcast = 0;
  tm._broadcast = function () { this.broadcast++; };
  tm._ricontrollaModuli = async () => {};
  tm._caricaSempreAperte = async () => {};
  tm._gatherTriageInput = async (cands) => cands.map((t) => ({ url: t.url, title: t.title }));
  return tm;
}
const ordine = (tm) => tm.tabs.map((t) => t.id);

async function conDecisione(decide, fn) {
  const prima = globalThis.SN_TAB_TRIAGE_DECIDE;
  globalThis.SN_TAB_TRIAGE_DECIDE = decide;
  try { return await fn(); } finally { globalThis.SN_TAB_TRIAGE_DECIDE = prima; }
}

test('alla riapertura, col modello che tiene tutto, la barra si riordina e l’avviso lo dice', async () => {
  const tm = gestore();
  const esito = await conDecisione(async ({ tabs }) => ({ decisions: tabs.map((_, i) => ({ i, action: 'keep' })) }),
    () => tm.runAutoTriage({ trigger: 'reopen' }));
  assert.deepEqual(ordine(tm), ['rosso', 'verde', 'blu']);
  assert.equal(esito.archived, 0);
  assert.equal(esito.reordered, true);
  assert.ok(tm.broadcast > 0, 'la barra non ha saputo del nuovo ordine');
  assert.deepEqual(tm.avvisi, ['Schede riordinate, nessuna da chiudere']);
});

test('alla riapertura le schede chiuse si contano nell’avviso', async () => {
  const tm = gestore();
  const esito = await conDecisione(async ({ tabs }) => ({ decisions: tabs.map((t, i) => ({ i, action: t.title === 'verde' ? 'archive' : 'keep' })) }),
    () => tm.runAutoTriage({ trigger: 'reopen' }));
  assert.equal(esito.archived, 1);
  assert.deepEqual(ordine(tm), ['rosso', 'blu']);
  assert.deepEqual(tm.avvisi, ['Schede riordinate, 1 chiusa. La ritrovi nel filo della home']);
});

test('la pulizia della riapertura giudica solo le schede della sessione di prima non ancora riprese', async () => {
  const tm = gestore();
  // Aperta dopo la riapertura (una ricerca nuova), e una di prima già ripresa in mano: sono del lavoro di adesso.
  tm.tabs.push({ id: 'nuova', url: 'https://cerca.example/?q=x', title: 'nuova', identityColor: null, view: {}, lastInteractionAt: null });
  tm.tabs.find((t) => t.id === 'verde').lastInteractionAt = Date.now();
  let giudicate = [];
  await conDecisione(async ({ tabs }) => { giudicate = tabs.map((t) => t.title); return { decisions: tabs.map((_, i) => ({ i, action: 'archive' })) }; },
    () => tm.runAutoTriage({ trigger: 'reopen' }));
  assert.deepEqual(giudicate, ['rosso']);
  assert.deepEqual(ordine(tm).sort(), ['blu', 'nuova', 'verde']);
});

// #349.2 — il giudizio arriva dopo secondi: alla risposta conta la barra di adesso, non quella mandata al modello.
test('alla risposta del modello una scheda ripresa nell’attesa resta, e una chiusa a mano non si conta né si riapre', async () => {
  const tm = gestore();
  const esito = await conDecisione(async ({ tabs }) => {
    tm.setTabActivity('verde', { lastInteractionAt: Date.now() });
    tm.tabs = tm.tabs.filter((t) => t.id !== 'rosso');
    return { decisions: tabs.map((_, i) => ({ i, action: 'archive' })) };
  }, () => tm.runAutoTriage({ trigger: 'reopen' }));
  assert.equal(esito.archived, 0);
  assert.deepEqual(ordine(tm), ['verde', 'blu']);
  assert.deepEqual(tm.avvisi, ['Schede riordinate, nessuna da chiudere']);
  assert.deepEqual(tm.azioni, [[]]);
});

test('anche fuori dalla riapertura una scheda usata mentre il modello decide non si chiude', async () => {
  const tm = gestore();
  await conDecisione(async ({ tabs }) => {
    tm.setTabActivity('verde', { lastInteractionAt: Date.now() });
    return { decisions: tabs.map((_, i) => ({ i, action: 'archive' })) };
  }, () => tm.runAutoTriage({ trigger: 'idle' }));
  assert.deepEqual(ordine(tm).sort(), ['blu', 'verde']);
});

test('il doppione si decide alla risposta: chiusa a mano la copia da tenere, l’altra resta', async () => {
  const tm = gestore();
  tm.tabs.find((t) => t.id === 'verde').lastInteractionAt = tm._riapertaAlle - 1000;
  tm.tabs.push({ id: 'verde2', url: 'https://verde.example/', title: 'verde2', identityColor: VERDE, view: {}, _dallaSessione: true, lastInteractionAt: tm._riapertaAlle - 3_600_000 });
  const esito = await conDecisione(async ({ tabs }) => {
    tm.tabs = tm.tabs.filter((t) => t.id !== 'verde');
    return { decisions: tabs.map((_, i) => ({ i, action: 'keep' })) };
  }, () => tm.runAutoTriage({ trigger: 'reopen' }));
  assert.equal(esito.archived, 0);
  assert.ok(ordine(tm).includes('verde2'), 'chiusa la copia tenuta, la pulizia ha chiuso anche l’altra');
});

test('l’avviso di una pulizia che ha chiuso schede le riapre con «Riapri», una volta e senza doppioni', async () => {
  const tm = gestore();
  tm._pilaChiuse().dimentica(null);
  const aperte = [];
  tm.openTab = (url, opts) => { aperte.push({ url, opts }); tm.tabs.push({ id: `r${aperte.length}`, url, view: {} }); return `r${aperte.length}`; };
  await conDecisione(async ({ tabs }) => ({ decisions: tabs.map((t, i) => ({ i, action: 'archive' })) }),
    () => tm.runAutoTriage({ trigger: 'reopen' }));
  assert.deepEqual(ordine(tm), ['blu']);
  const [azione] = tm.azioni[0];
  assert.equal(azione.label, 'Riapri');
  // Una delle due l'utente l'ha già riaperta dal filo della home.
  tm.tabs.push({ id: 'giaRiaperta', url: 'https://rosso.example', view: {} });
  const esito = await tm.riapriPulizia(azione.riapriPulizia);
  assert.deepEqual(esito, { ok: true, riaperte: 1 });
  assert.deepEqual(aperte.map((a) => a.url), ['https://verde.example/']);
  assert.equal(aperte[0].opts.activate, false);
  assert.deepEqual(await tm.riapriPulizia(azione.riapriPulizia), { ok: false, error: 'scaduta' });
  assert.notEqual(tm._pilaChiuse().prendi()?.url, 'https://rosso.example/', 'la scorciatoia ne aprirebbe una seconda copia');
});

// #349.3 — tornata e richiusa dall'utente, la scheda non è più della pulizia: «Riapri» e poi la scorciatoia ne farebbero due.
const indirizzo = (tm, chiesto, arrivo) => {
  const wc = new EventEmitter();
  tm._tornataDallaPulizia(chiesto, wc);
  wc.emit('did-navigate', {}, arrivo);
};
for (const [strada, torna] of [
  ['dal filo della home', (tm, voce) => { tm._pilaChiuse().archiviata(voce, { id: 'arch-rosso' }); tm.tornata({ id: 'arch-rosso' }); }],
  ['scrivendo il suo indirizzo', (tm) => indirizzo(tm, 'https://rosso.example/', 'https://rosso.example/')],
  ['scrivendo un indirizzo che rimanda al suo', (tm) => indirizzo(tm, 'http://rosso.example/', 'https://rosso.example/')],
]) {
  test(`«Riapri» non riporta la scheda già tornata ${strada} e richiusa; la scorciatoia la ridà una volta`, async () => {
    const tm = gestore();
    // La pila è una per tutte le finestre: le prove di prima ci hanno lasciato le loro chiuse.
    tm._pilaChiuse().dimentica(null);
    const aperte = [];
    tm.openTab = (url) => { aperte.push(url); tm.tabs.push({ id: `r${aperte.length}`, url, view: {} }); return `r${aperte.length}`; };
    await conDecisione(async ({ tabs }) => ({ decisions: tabs.map((t, i) => ({ i, action: 'archive' })) }),
      () => tm.runAutoTriage({ trigger: 'reopen' }));
    torna(tm, tm._ultimaPulizia.schede.find((x) => /rosso/.test(x.riserva.url)).voce);
    tm._ricordaChiusa({ id: 'richiusa', url: 'https://rosso.example/', _salvataPer: 'https://rosso.example/', title: 'rosso', view: {} });

    assert.deepEqual(await tm.riapriPulizia(tm.azioni[0][0].riapriPulizia), { ok: true, riaperte: 1 });
    assert.deepEqual(aperte, ['https://verde.example/']);
    const pila = tm._pilaChiuse();
    assert.equal(pila.prendi().url, 'https://rosso.example/');
    assert.notEqual(pila.prendi()?.url, 'https://rosso.example/');
  });
}

test('un giro che non chiude niente non offre «Riapri»', async () => {
  const tm = gestore();
  await conDecisione(async ({ tabs }) => ({ decisions: tabs.map((_, i) => ({ i, action: 'keep' })) }),
    () => tm.runAutoTriage({ trigger: 'reopen' }));
  assert.deepEqual(tm.azioni, [[]]);
});

test('alla riapertura, con la barra già in ordine, l’avviso dice che il giro c’è stato', async () => {
  const tm = gestore();
  tm.tabs.reverse();
  tm.activeId = 'rosso';
  await conDecisione(async ({ tabs }) => ({ decisions: tabs.map((_, i) => ({ i, action: 'keep' })) }),
    () => tm.runAutoTriage({ trigger: 'reopen' }));
  assert.deepEqual(ordine(tm), ['rosso', 'verde', 'blu']);
  assert.deepEqual(tm.avvisi, ['Schede già in ordine, nessuna da chiudere']);
});

test('un giudizio che non arriva riordina lo stesso, lo dice all’utente e lascia una riga nel registro', async () => {
  const tm = gestore();
  const avvertito = mock.method(console, 'warn', () => {});
  try {
    const esito = await conDecisione(async () => { throw new Error('crediti finiti'); },
      () => tm.runAutoTriage({ trigger: 'reopen' }));
    assert.equal(esito.giudizioMancato, true);
    assert.deepEqual(ordine(tm), ['rosso', 'verde', 'blu']);
    assert.deepEqual(tm.avvisi, ['La pulizia automatica non è riuscita a valutare le schede.']);
    assert.ok(avvertito.mock.calls.some((c) => c.arguments.join(' ').includes('crediti finiti')), 'nessuna traccia del giudizio mancato');
  } finally {
    avvertito.mock.restore();
  }
});

test('alla riapertura senza schede da giudicare la barra si riordina comunque', async () => {
  const tm = gestore();
  tm._intoccabileDalTriage = () => true;
  let chiesto = false;
  await conDecisione(async () => { chiesto = true; return { decisions: [] }; },
    () => tm.runAutoTriage({ trigger: 'reopen' }));
  assert.equal(chiesto, false, 'senza candidate il modello non va chiamato');
  assert.deepEqual(ordine(tm), ['rosso', 'verde', 'blu']);
  assert.deepEqual(tm.avvisi, ['Schede riordinate, nessuna da chiudere']);
});

test('dopo un riavvio del computer le schede tornano com’erano: niente pulizia né riordino (#4308)', async () => {
  const Riavvio = require(join(ROOT, 'src', 'main', 'services', 'riavvioPc', 'index.js'));
  const vero = Riavvio.appenaRiavviato;
  const giri = [];
  try {
    for (const riavviato of [true, false]) {
      Riavvio.appenaRiavviato = async () => riavviato;
      const tm = gestore();
      tm._readSettings = async () => ({ autoArchive: { enabled: true, onClose: true } });
      tm.codaRiapertura = { finita: async () => {} };
      tm._coloriPronti = async () => {};
      tm.win.isDestroyed = () => false;
      tm.runAutoTriage = async () => { giri.push(riavviato); };
      await tm._maybeTriageOnReopen();
    }
  } finally { Riavvio.appenaRiavviato = vero; }
  assert.deepEqual(giri, [false]);
});

test('fuori dalla riapertura un giro che non chiude niente non mostra avvisi, ma riordina', async () => {
  const tm = gestore();
  await conDecisione(async ({ tabs }) => ({ decisions: tabs.map((_, i) => ({ i, action: 'keep' })) }),
    () => tm.runAutoTriage({ trigger: 'idle' }));
  assert.deepEqual(ordine(tm), ['rosso', 'verde', 'blu']);
  assert.deepEqual(tm.avvisi, []);
});

test('una scheda spostata a mano dopo la riapertura resta dove l’ha messa l’utente, anche dopo «Riapri»', async () => {
  const tm = gestore();
  tm.openTab = (url) => { tm.tabs.push({ id: 'riaperta', url, view: {} }); return 'riaperta'; };
  assert.equal(tm.moveTab('blu', 2), true);
  assert.deepEqual(ordine(tm), ['verde', 'rosso', 'blu']);
  const esito = await conDecisione(async ({ tabs }) => ({ decisions: tabs.map((t, i) => ({ i, action: t.title === 'verde' ? 'archive' : 'keep' })) }),
    () => tm.runAutoTriage({ trigger: 'reopen' }));
  assert.equal(esito.reordered, false);
  assert.deepEqual(ordine(tm), ['rosso', 'blu']);
  assert.deepEqual(tm.avvisi, ['Schede lasciate come le hai messe, 1 chiusa. La ritrovi nel filo della home']);
  tm.tabs.reverse();
  await tm.riapriPulizia(tm.azioni[0][0].riapriPulizia);
  // Torna al posto che aveva, come con Ctrl/Cmd+Shift+T; per colore sarebbe rosso, riaperta, blu.
  assert.deepEqual(ordine(tm), ['riaperta', 'blu', 'rosso']);
});

test('alla riapertura con l’ordine scelto a mano e niente da chiudere, l’avviso dice che la barra è rimasta com’era', async () => {
  const tm = gestore();
  tm.moveTab('blu', 2);
  await conDecisione(async ({ tabs }) => ({ decisions: tabs.map((_, i) => ({ i, action: 'keep' })) }),
    () => tm.runAutoTriage({ trigger: 'reopen' }));
  assert.deepEqual(ordine(tm), ['verde', 'rosso', 'blu']);
  assert.deepEqual(tm.avvisi, ['Schede lasciate come le hai messe, nessuna da chiudere']);
});

test('uno spostamento a mano della sessione di prima non ferma il riordino della riapertura', async () => {
  const tm = gestore();
  tm._spostataAManoAlle = tm._riapertaAlle - 60_000;
  await conDecisione(async ({ tabs }) => ({ decisions: tabs.map((_, i) => ({ i, action: 'keep' })) }),
    () => tm.runAutoTriage({ trigger: 'reopen' }));
  assert.deepEqual(ordine(tm), ['rosso', 'verde', 'blu']);
});

test('testoEsito: un avviso per ogni esito, e niente quando non c’è niente da dire', () => {
  assert.equal(T.testoEsito({ trigger: 'reopen', valutate: 3, archiviate: 2, ordineTuo: true }), 'Schede lasciate come le hai messe, 2 chiuse. Le ritrovi nel filo della home');
  assert.equal(T.testoEsito({ trigger: 'reopen', valutate: 3, archiviate: 1, ordineTuo: true, giudizioMancato: true }),
    'Schede lasciate come le hai messe e 1 doppione chiuso, lo ritrovi nel filo della home. Le altre non sono riuscito a valutarle');
  assert.equal(T.testoEsito({ trigger: 'reopen', valutate: 3, archiviate: 2, riordinate: true }), 'Schede riordinate, 2 chiuse. Le ritrovi nel filo della home');
  assert.equal(T.testoEsito({ trigger: 'idle', valutate: 3, archiviate: 1 }), 'Schede riordinate, 1 chiusa. La ritrovi nel filo della home');
  assert.equal(T.testoEsito({ trigger: 'reopen', valutate: 3, archiviate: 1, giudizioMancato: true }),
    'Schede riordinate e 1 doppione chiuso, lo ritrovi nel filo della home. Le altre non sono riuscito a valutarle');
  assert.equal(T.testoEsito({ trigger: 'reopen', valutate: 3, giudizioMancato: true }), 'Non sono riuscito a valutare quali schede chiudere');
  assert.equal(T.testoEsito({ trigger: 'reopen', valutate: 0, riordinate: false }), '');
  assert.equal(T.testoEsito({ trigger: 'manual', valutate: 3, riordinate: true }), '');
  assert.equal(T.testoEsito({ trigger: 'idle', valutate: 3, giudizioMancato: true }), '');
});

test('l’ultimo uso di ogni scheda va nella sessione, al minuto', () => {
  const tm = gestore();
  const ora = Date.parse('2026-10-20T10:37:42.123Z');
  tm.tabs[0].lastInteractionAt = ora;
  const s = tm.sessionState();
  assert.equal(s.usate.length, s.tabs.length);
  assert.deepEqual(s.usate, ['2026-10-20T10:37:00.000Z', null, null]);
});

// #349.1 — senza, alla riapertura l'articolo lasciato a metà arrivava al giudizio come una pagina mai letta.
test('fin dove era arrivata la lettura va nella sessione, e lo 0 no', () => {
  const tm = gestore();
  tm.tabs[0].scrollPct = 47;
  // Riaperta e non ancora toccata: la pagina ricaricata sta in cima, la lettura è quella salvata.
  Object.assign(tm.tabs[1], { scrollPct: 0, _scrollIgnoto: true, _letturaSalvata: 62 });
  tm.tabs[2].scrollPct = 0;
  assert.deepEqual(tm.sessionState().letture, [47, 62, null]);
});

test('la lettura salvata arriva al giudizio finché l’utente non tocca la scheda', async () => {
  const tm = gestore();
  delete tm._gatherTriageInput;
  Object.assign(tm.tabs[1], { scrollPct: 0, _scrollIgnoto: true, _letturaSalvata: 62 });
  Object.assign(tm.tabs[2], { scrollPct: 0, _scrollIgnoto: true, _letturaSalvata: null });
  let [verde, rosso] = await tm._gatherTriageInput([tm.tabs[1], tm.tabs[2]]);
  assert.equal(verde.scrollPct, 62);
  assert.equal(rosso.scrollPct, null);
  tm.setTabActivity('verde', { scrollPct: 3 });
  [verde] = await tm._gatherTriageInput([tm.tabs[1]]);
  assert.equal(verde.scrollPct, 62, 'lo scroll della pagina ricaricata non è un gesto');
  tm.setTabActivity('verde', { lastInteractionAt: Date.now(), scrollPct: 8 });
  [verde] = await tm._gatherTriageInput([tm.tabs[1]]);
  assert.equal(verde.scrollPct, 8);
});

test('la sessione riaperta rimette a ogni scheda la sua lettura, e la pagina riparte da lì', async () => {
  const tm = gestore();
  delete tm._gatherTriageInput;
  const viste = [];
  const salvata = { tabs: ['https://a.example/', 'https://b.example/', 'https://c.example/'], letture: [55, 'molto', 140], visioni: [null, 30, -2], activeIndex: 0 };
  const prima = globalThis.SN_STORAGE;
  globalThis.SN_STORAGE = { getRaw: async () => salvata, setRaw: async () => {} };
  try {
    Object.assign(tm, {
      tabs: [], _sessioneDaLeggere: true, visite: { giaVista() {} },
      codaRiapertura: { accoda() {}, avanti() {}, finita: () => new Promise(() => {}) },
      activate() {}, _persistSession() {}, _maybeTriageOnReopen() {},
      openTab(url, opz) {
        const t = { id: `t${viste.length}`, url, _salvataPer: url, view: { webContents: {} }, scrollPct: 0, restoreScrollPct: opz.restoreScrollPct ?? null };
        viste.push(opz.restoreScrollPct ?? null);
        tm.tabs.push(t);
        return t.id;
      },
    });
    assert.equal(await tm.restoreSession(), true);
  } finally {
    globalThis.SN_STORAGE = prima;
  }
  assert.deepEqual(viste, [55, null, null]);
  assert.deepEqual(tm.tabs.map((t) => t._letturaSalvata), [55, null, null]);
  const giudizio = await tm._gatherTriageInput(tm.tabs);
  assert.deepEqual(giudizio.map((g) => g.scrollPct), [55, null, null]);
  assert.deepEqual(giudizio.map((g) => g.mediaPct), [null, 30, null]);
});

test('fin dove è arrivato il video va nella sessione e al giudizio, e resta della sua pagina', async () => {
  const tm = gestore();
  delete tm._gatherTriageInput;
  tm.setTabActivity('blu', { mediaPct: 41.6 });
  // Riaperta: la pagina riparte senza suonare, e un clic non azzera quello che era stato visto.
  Object.assign(tm.tabs[1], { _mediaSalvata: 70 });
  tm.setTabActivity('verde', { lastInteractionAt: Date.now() });
  tm.setTabActivity('rosso', { mediaPct: 0 });
  assert.deepEqual(tm.sessionState().visioni, [42, 70, null]);
  let giudizio = await tm._gatherTriageInput(tm.tabs);
  assert.deepEqual(giudizio.map((g) => g.mediaPct), [42, 70, 0]);
  // Un'altra pagina nella stessa scheda non si porta dietro il video di prima.
  tm.tabs[0].url = 'https://blu.example/altra';
  tm.tabs[1].url = 'https://verde.example/altra';
  giudizio = await tm._gatherTriageInput(tm.tabs.slice(0, 2));
  assert.deepEqual(giudizio.map((g) => g.mediaPct), [null, null]);
});

// #349.4 — portata su un'altra pagina senza toccarla, la scheda riaperta salvava la pagina nuova come letta fin lì.
test('la lettura salvata resta della sua pagina: su un’altra non va né al giudizio né nella sessione', async () => {
  const tm = gestore();
  delete tm._gatherTriageInput;
  Object.assign(tm.tabs[1], { scrollPct: 0, _scrollIgnoto: true, _letturaSalvata: 47 });
  // Da un archivio o da una copia: la posizione da rimettere a fine caricamento è la lettura finché la pagina non arriva.
  Object.assign(tm.tabs[2], { scrollPct: 0, restoreScrollPct: 63 });
  tm.tabs[1].url = 'https://verde.example/#commenti';
  assert.deepEqual(tm.sessionState().letture, [null, 47, 63], 'l’ancora non cambia pagina');
  tm.tabs[1].url = 'https://altro.example/pagina';
  tm.tabs[2].url = 'https://rosso.example/altra';
  assert.deepEqual(tm.sessionState().letture, [null, null, null]);
  // La riaperta col riavvio non sa fin dove; l'altra dice la posizione vera della pagina nuova.
  const giudizio = await tm._gatherTriageInput(tm.tabs.slice(1));
  assert.deepEqual(giudizio.map((g) => g.scrollPct), [null, 0]);
  // Tornata sulla pagina su cui era stata misurata, senza essere toccata, la lettura è di nuovo quella.
  tm.tabs[1].url = 'https://verde.example';
  assert.equal(tm.sessionState().letture[1], 47);
});

test('un’ora d’uso nel futuro mandata dalla pagina non resta sulla scheda', () => {
  const tm = gestore();
  tm._lastAppInteractionAt = 0;
  tm.setTabActivity('verde', { lastInteractionAt: Date.now() + 10 * 365 * 24 * 3600 * 1000 });
  assert.ok(tm.tabs[1].lastInteractionAt <= Date.now());
  tm.setTabActivity('verde', { lastInteractionAt: 'adesso' });
  assert.ok(Number.isFinite(tm.tabs[1].lastInteractionAt));
});

test('il riordino della riapertura aspetta il colore di ogni pagina, e non oltre il tetto', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const tm = gestore();
    tm._perScheda = (id) => tm.tabs.find((t) => t.id === id);
    tm._identityColorCache = new Map();
    tm.tabs[0]._identitaNota = true;
    tm.tabs.push({ id: 'casa', url: 'filo://newtab/', view: {} });
    let pronto = null;
    tm._coloriPronti(8000).then((v) => { pronto = v; });
    await Promise.resolve();
    assert.equal(pronto, null, 'è partito senza i colori di verde e rosso');
    tm.setTabIdentityColor('verde', VERDE);
    await Promise.resolve();
    assert.equal(pronto, null, 'è partito senza il colore di rosso');
    // «Nessun colore» è una risposta anche lei.
    tm.setTabIdentityColor('rosso', null);
    await Promise.resolve();
    assert.equal(pronto, true);

    const altro = gestore();
    let alTetto = null;
    altro._coloriPronti(8000).then((v) => { alTetto = v; });
    mock.timers.tick(7999);
    await Promise.resolve();
    assert.equal(alTetto, null);
    mock.timers.tick(1);
    await Promise.resolve();
    assert.equal(alTetto, false);
  } finally {
    mock.timers.reset();
  }
});
