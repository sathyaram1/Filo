// #1835 (#592.5) — la × di «Ho imparato» toglie la memoria scritta da Filo dovunque sia: nella sua riga, anche spostata
// in una memoria per argomento, e nelle righe che il riordino di prima della fase 6 aveva scritto con parole sue o unito
// ad altro (#1835.1: la riga torna a dire il resto). Una memoria già tolta dall'utente si riconosce.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(root, 'src', 'shared', 'constants.js'));
require(join(root, 'src', 'shared', 'quaderno.js'));
require(join(root, 'src', 'shared', 'memorie.js'));
require(join(root, 'src', 'shared', 'filoMemory.js'));

const Q = globalThis.SN_QUADERNO;
const M = globalThis.SN_FILO_MEMORY;
const FONTI = globalThis.SN_CONST.STORAGE_KEYS.FILO_MEMORY_FONTI;

function disco() {
  const store = {};
  globalThis.chrome = {
    storage: {
      local: {
        async get(key) { return { [key]: store[key] === undefined ? undefined : JSON.parse(JSON.stringify(store[key])) }; },
        async set(obj) { for (const [k, v] of Object.entries(obj)) store[k] = JSON.parse(JSON.stringify(v)); },
      },
    },
  };
}

// Una memoria scritta da Filo adesso: subito una riga, col suo segno.
async function lezione(testo, fonti = ['ev-1']) {
  const w = await M.scriviLezione(testo, { fonti });
  return { ts: w.riga.ts, text: w.riga.text };
}

// Una lezione di prima della fase 6, finita nel buffer e poi riordinata: in memoria c'è solo quello che il riordino ne
// ha scritto (`righeDiPrima`).
let n = 0;
const lezioneDiPrima = (testo, fonti = ['ev-1']) => ({ ts: `2026-11-0${(n++ % 9) + 1}T10:00:00.000Z`, text: testo, fonti });
const segnoRiga = (testo) => `R${testo.length.toString(16).padStart(8, '0')}`;

// Le righe come le aveva lasciate il riordino di prima: ognuna coi segni delle lezioni da cui viene (`da`) e, per una
// riga che c'era già (`cera`), il suo testo fra i pezzi.
async function righeDiPrima(modulo, righe) {
  const mem = await M.getMemory();
  const meta = await M.getFonti();
  const testi = Q.righeDi(mem[modulo]);
  meta.righe[modulo] = meta.righe[modulo] || [];
  for (const { testo, da = [], cera = null } of righe) {
    testi.push(testo);
    const pezzi = {};
    const lezioni = [];
    if (cera) { lezioni.push(segnoRiga(cera)); pezzi[segnoRiga(cera)] = { testo: cera, nata: null }; }
    for (const l of da) { lezioni.push(Q.chiaveLezione(l)); pezzi[Q.chiaveLezione(l)] = { testo: l.text, nata: l.ts }; }
    meta.righe[modulo].push({ testo, fonti: Q.unisci(...da.map((l) => l.fonti)), nata: da[0] ? da[0].ts : null, lezioni, pezzi });
  }
  await M.setMemory({ ...mem, [modulo]: testi.join('\n') });
  await globalThis.chrome.storage.local.set({ [FONTI]: meta });
}

test('riscritta dal riordino di prima con parole sue, anche in due righe, la lezione si toglie tutta', async () => {
  disco();
  await M.setMemory({ PROFILO: 'Vive a Torino', PREFERENZE: '' });
  const l = lezioneDiPrima('L\'utente si chiama Anna ed è un\'insegnante.');
  await righeDiPrima('PROFILO', [{ testo: 'Anna', da: [l] }, { testo: 'Insegna alle medie.', da: [l] }]);
  assert.ok(await M.hideLine({ lezione: l }, { fonti: ['ev-1'] }));
  assert.equal((await M.getMemory()).PROFILO, 'Vive a Torino');
  // Rimessa dal quaderno, torna con la sua origine: la × la ritrova ancora.
  for (const x of (await M.getFonti()).nascoste) await M.restoreHidden(x.id);
  assert.match((await M.getMemory()).PROFILO, /Anna/);
  assert.ok(await M.hideLine({ lezione: l }));
  assert.equal((await M.getMemory()).PROFILO, 'Vive a Torino');
});

test('una riga che ha unito la lezione a quello che c\'era torna a dire solo quello che c\'era', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  const l = lezioneDiPrima('L\'utente è un\'insegnante.');
  await righeDiPrima('PROFILO', [{ testo: 'Insegnante, vive a Torino', da: [l], cera: 'Vive a Torino' }]);
  const ids = await M.hideLesson(l, { fonti: ['ev-1'] });
  assert.equal(ids.length, 1);
  assert.equal((await M.getMemory()).PROFILO, 'Vive a Torino');
  assert.equal(await M.lezioneGiaTolta(l), true);
  const { nascoste } = await M.getFonti();
  assert.deepEqual(nascoste.map((x) => x.testo), ['L\'utente è un\'insegnante.'], 'fra le tolte va la lezione, non la riga unita');
});

test('#1835.1 «non bevo alcol» e «sono vegetariano» unite in una riga: la × su una tiene l\'altra, e si rimette', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  const alcol = lezioneDiPrima('L\'utente non beve alcol.', ['ev-1']);
  const veg = lezioneDiPrima('L\'utente è vegetariano.', ['ev-2']);
  await righeDiPrima('PREFERENZE', [{ testo: 'È vegetariano e non beve alcol', da: [alcol, veg] }]);
  const ids = await M.hideLesson(veg, { fonti: ['ev-2'] });
  assert.equal(ids.length, 1);
  const dopo = (await M.getMemory()).PREFERENZE;
  assert.doesNotMatch(dopo, /vegetarian/i, 'il messaggio dopo non porta più «vegetariano» al modello');
  assert.match(dopo, /alcol/);
  assert.equal(await M.lezioneGiaTolta(veg), true);
  // L'altra cosa imparata resta sua: la sua × la ritrova da sola.
  assert.equal((await M.hideLesson(alcol)).length, 1);
  assert.equal((await M.getMemory()).PREFERENZE, '');
  // Rimesse, tornano tutte e due fra le preferenze, con la loro origine: la × le ritrova ancora.
  for (const x of (await M.getFonti()).nascoste) assert.ok(await M.restoreHidden(x.id));
  assert.match((await M.getMemory()).PREFERENZE, /vegetarian/);
  assert.match((await M.getMemory()).PREFERENZE, /alcol/);
  assert.equal((await M.hideLesson(veg)).length, 1);
  assert.match((await M.getMemory()).PREFERENZE, /alcol/);
  assert.doesNotMatch((await M.getMemory()).PREFERENZE, /vegetarian/i);
});

test('#1835.2 riga sua e riga unita: ×, «Rimetti», di nuovo ×, e la lezione non resta in nessun posto', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  const alcol = lezioneDiPrima('L\'utente non beve alcol.', ['ev-1']);
  const veg = lezioneDiPrima('L\'utente è vegetariano.', ['ev-2']);
  await righeDiPrima('PREFERENZE', [{ testo: 'È vegetariano', da: [veg] }, { testo: 'Non mangia carne e non beve alcol', da: [alcol, veg] }]);
  const dove = async () => (await M.getMemory()).PREFERENZE;
  const ids = await M.hideLesson(veg, { fonti: ['ev-2'] });
  assert.equal(ids.length, 2);
  assert.doesNotMatch(await dove(), /vegetarian|carne/i);
  // «Rimetti» la riporta in tutti e due i posti: la riga sua e la lezione staccata dalla riga unita.
  for (const id of ids) assert.ok(await M.restoreHidden(id));
  assert.match(await dove(), /^È vegetariano$/m);
  const ancora = await M.hideLesson(veg, { fonti: ['ev-2'] });
  assert.equal(ancora.length, 2, 'la seconda × toglie tutte e due le righe nate da lei');
  assert.doesNotMatch(await dove(), /vegetarian/i);
  assert.match(await dove(), /alcol/);
  // E si rimette ancora, una copia per posto.
  for (const id of ancora) assert.ok(await M.restoreHidden(id));
  assert.equal(((await dove()).match(/vegetariano/g) || []).length, 2);
});

test('#1835.3 la lezione in due posti è ricordata finché uno dei due è in memoria, comunque sia stato toccato l’altro', async () => {
  const prepara = async () => {
    disco();
    await M.setMemory({ PROFILO: '', PREFERENZE: '' });
    const alcol = lezioneDiPrima('L\'utente non beve alcol.', ['ev-1']);
    const veg = lezioneDiPrima('L\'utente è vegetariano.', ['ev-2']);
    await righeDiPrima('PREFERENZE', [{ testo: 'È vegetariano', da: [veg] }, { testo: 'Non mangia carne e non beve alcol', da: [alcol, veg] }]);
    const ids = await M.hideLesson(veg, { fonti: ['ev-2'] });
    const { nascoste } = await M.getFonti();
    const riga = nascoste.find((x) => x.testo === 'È vegetariano').id;
    return { veg, riga, altra: ids.find((id) => id !== riga) };
  };
  let { veg, riga, altra } = await prepara();
  assert.equal(await M.lezioneRicordata(veg), false, 'tolta da tutti e due i posti');
  // Un posto cancellato per sempre, l'altro rimesso: il modello la vede.
  assert.ok(await M.forgetHiddenForever(riga));
  assert.equal(await M.restoreHidden(riga), false);
  assert.equal(await M.lezioneRicordata(veg), false);
  assert.ok(await M.restoreHidden(altra));
  assert.equal(await M.lezioneRicordata(veg), true);

  ({ veg, riga, altra } = await prepara());
  assert.ok(await M.restoreHidden(riga));
  assert.equal(await M.lezioneRicordata(veg), true);

  ({ veg, riga, altra } = await prepara());
  assert.ok(await M.forgetHiddenForever(riga));
  assert.ok(await M.forgetHiddenForever(altra));
  assert.equal(await M.lezioneRicordata(veg), false);
});

test('#1835.3 una riga di prima dei segni si riconosce ricordata dalle fonti, come la ritrova la ×', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: 'È vegetariano' });
  await globalThis.chrome.storage.local.set({ [FONTI]: { righe: { PREFERENZE: [{ testo: 'È vegetariano', fonti: ['ev-2'], nata: null }] }, nascoste: [] } });
  const veg = lezioneDiPrima('L\'utente è vegetariano.', ['ev-2']);
  assert.equal(await M.lezioneRicordata(veg, { fonti: ['ev-2'] }), true);
  const [id] = await M.hideLesson(veg, { fonti: ['ev-2'] });
  assert.ok(id);
  assert.equal(await M.lezioneRicordata(veg, { fonti: ['ev-2'] }), false);
  assert.ok(await M.restoreHidden(id));
  assert.equal(await M.lezioneRicordata(veg, { fonti: ['ev-2'] }), true);
});

test('#1835.1 tolta, la lezione è fra quelle che non tornano, e la cancellazione per sempre non lascia il suo testo', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  const alcol = lezioneDiPrima('L\'utente non beve alcol.', ['ev-1']);
  const veg = lezioneDiPrima('L\'utente è vegetariano.', ['ev-2']);
  await righeDiPrima('PREFERENZE', [{ testo: 'È vegetariano e non beve alcol', da: [alcol, veg] }]);
  const [id] = await M.hideLesson(veg, { fonti: ['ev-2'] });
  // Ridetta dallo stesso tratto non rientra.
  assert.ok((await M.getFonti()).nascoste.some((x) => x.testo === 'L\'utente è vegetariano.' && x.fonti.includes('ev-2')));
  const w = await M.scriviLezione('L\'utente è vegetariano', { fonti: ['ev-2'] });
  assert.equal(w.scritta, false);
  assert.ok(await M.forgetHiddenForever(id));
  assert.ok(!JSON.stringify(await M.getFonti()).includes('vegetariano'));
  assert.equal(await M.lezioneGiaTolta(veg), true);
});

test('#1835.1 una riga unita prima che il riordino tenesse le origini non si spezza: la lezione resta e lo si dice', async () => {
  disco();
  const l = { ts: '2026-12-01T10:00:00.000Z', text: 'L\'utente è vegetariano.' };
  await M.setMemory({ PROFILO: '', PREFERENZE: 'È vegetariano e non beve alcol' });
  await globalThis.chrome.storage.local.set({
    [FONTI]: {
      righe: { PREFERENZE: [{ testo: 'È vegetariano e non beve alcol', fonti: [], nata: null, lezioni: [Q.chiaveLezione(l), 'Lffffffff'] }] },
      nascoste: [], versione: 1,
    },
  });
  assert.deepEqual(await M.hideLesson(l), []);
  assert.equal((await M.getMemory()).PREFERENZE, 'È vegetariano e non beve alcol');
  assert.equal(await M.lezioneGiaTolta(l), false);
});

test('l\'origine passa con lo spostamento in una memoria per argomento', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  const l = await lezione('Ha visto tutti i film di Kubrick.');
  await M.scriviLezione('Ama il cinema.', { fonti: ['ev-2'] });
  await M.applicaRiordino({ sposta: [{ modulo: 'PREFERENZE', riga: l.text, argomento: 'Cinema' }], unisci: [] });
  assert.equal((await M.getMemory()).Cinema, l.text);
  assert.ok(await M.hideLine({ lezione: l }));
  assert.equal((await M.getMemory()).Cinema, '');
  assert.equal((await M.getMemory()).PREFERENZE, 'Ama il cinema.');
});

test('già tolta dall\'utente, tra le nascoste o cancellata per sempre, la lezione si riconosce', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  const a = await lezione('L\'utente è vegetariano.');
  const idA = await M.hideLine({ lezione: a });
  assert.equal(await M.hideLine({ lezione: a }), null);
  assert.equal(await M.lezioneGiaTolta(a), true);
  await M.forgetHiddenForever(idA);
  assert.equal(await M.lezioneGiaTolta(a), true, 'cancellata per sempre: resta l\'impronta, non il testo');
  assert.ok(!JSON.stringify(await M.getFonti()).includes('vegetariano'));

  const b = await lezione('L\'utente ama il cinema.', ['ev-2']);
  await M.hideLine({ modulo: 'PREFERENZE', riga: b.text });
  assert.equal(await M.lezioneGiaTolta(b), true, 'tolta la riga nata da lei, dal quaderno');
  assert.equal(await M.lezioneGiaTolta({ ts: b.ts, text: 'altro' }), false);
});
