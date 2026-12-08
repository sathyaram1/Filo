// #1835 (#592.5) — la × di «Ho imparato» toglie la lezione anche dopo che il riordino l'ha riscritta con parole sue o
// l'ha unita ad altro (#1835.1: la riga torna a dire il resto), e una lezione già tolta dall'utente si riconosce.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(root, 'src', 'shared', 'constants.js'));
require(join(root, 'src', 'shared', 'quaderno.js'));
require(join(root, 'src', 'shared', 'filoMemory.js'));

const Q = globalThis.SN_QUADERNO;
const M = globalThis.SN_FILO_MEMORY;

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

async function compatta(uscita) {
  const memory = await M.getMemory();
  const buf = await M.getLessonsBuffer();
  const meta = await M.getFonti();
  const { rif } = Q.perCompattatore(memory, meta, buf);
  const letto = Q.leggiCompattatore(M.parseCompactorOutput(uscita), { rif, meta, tolte: meta.nascoste, ora: '2026-12-05T10:00:00.000Z' });
  await M.applicaCompattazione({ patch: letto.patch, righe: letto.righe, usate: buf });
}

async function lezione(testo, fonti = ['ev-1']) {
  await M.appendLesson(testo, { fonti });
  const buf = await M.getLessonsBuffer();
  const l = buf[buf.length - 1];
  return { ts: l.ts, text: l.text };
}

test('riscritta dal riordino con parole sue, anche in due righe, la lezione si toglie tutta', async () => {
  disco();
  await M.setMemory({ PROFILO: 'Vive a Torino', PREFERENZE: '' });
  const l = await lezione('L\'utente si chiama Anna ed è un\'insegnante.');
  await compatta('PROFILO:\nVive a Torino (fonti: R1)\nAnna (fonti: L1)\nInsegna alle medie. (fonti: L1)');
  assert.ok(await M.hideLine({ lezione: l }, { fonti: ['ev-1'] }));
  assert.equal((await M.getMemory()).PROFILO, 'Vive a Torino');
  // Rimessa dal quaderno, torna con la sua origine: la × la ritrova ancora.
  const { nascoste } = await M.getFonti();
  for (const n of nascoste) await M.restoreHidden(n.id);
  assert.match((await M.getMemory()).PROFILO, /Anna/);
  assert.ok(await M.hideLine({ lezione: l }));
  assert.equal((await M.getMemory()).PROFILO, 'Vive a Torino');
});

test('una riga che ha unito la lezione a quello che c\'era torna a dire solo quello che c\'era', async () => {
  disco();
  await M.setMemory({ PROFILO: 'Vive a Torino', PREFERENZE: '' });
  const l = await lezione('L\'utente è un\'insegnante.');
  await compatta('PROFILO:\nInsegnante, vive a Torino (fonti: R1, L1)');
  const ids = await M.hideLesson(l, { fonti: ['ev-1'] });
  assert.equal(ids.length, 1);
  assert.equal((await M.getMemory()).PROFILO, 'Vive a Torino');
  assert.equal(await M.lezioneGiaTolta(l), true);
  const { nascoste } = await M.getFonti();
  assert.deepEqual(nascoste.map((n) => n.testo), ['L\'utente è un\'insegnante.'], 'fra le tolte va la lezione, non la riga unita');
});

test('#1835.1 «non bevo alcol» e «sono vegetariano» unite in una riga: la × su una tiene l\'altra, e si rimette', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  const alcol = await lezione('L\'utente non beve alcol.', ['ev-1']);
  const veg = await lezione('L\'utente è vegetariano.', ['ev-2']);
  await compatta('PREFERENZE:\nÈ vegetariano e non beve alcol (fonti: L1, L2)');
  assert.equal((await M.getMemory()).PREFERENZE, 'È vegetariano e non beve alcol');
  const ids = await M.hideLesson(veg, { fonti: ['ev-2'] });
  assert.equal(ids.length, 1);
  const dopo = (await M.getMemory()).PREFERENZE;
  assert.doesNotMatch(dopo, /vegetarian/i, 'il messaggio dopo non porta più «vegetariano» al modello');
  assert.match(dopo, /alcol/);
  assert.equal(await M.lezioneGiaTolta(veg), true);
  // L'altra cosa imparata resta sua: la sua × la ritrova da sola.
  assert.equal((await M.hideLesson(alcol)).length, 1);
  assert.equal((await M.getMemory()).PREFERENZE, '');
  // Rimesse, tornano tutte e due (fra le lezioni da riordinare, con la loro origine).
  for (const n of (await M.getFonti()).nascoste) assert.ok(await M.restoreHidden(n.id));
  const testi = (await M.getLessonsBuffer()).map((x) => x.text).concat((await M.getMemory()).PREFERENZE);
  assert.ok(testi.some((t) => /vegetarian/.test(t)) && testi.some((t) => /alcol/.test(t)), testi.join(' | '));
  // Riordinate di nuovo, la × le ritrova ancora.
  await compatta('PREFERENZE:\nNon beve alcol ed è vegetariano (fonti: R1, L1)');
  assert.equal((await M.hideLesson(veg)).length, 1);
  assert.match((await M.getMemory()).PREFERENZE, /alcol/);
  assert.doesNotMatch((await M.getMemory()).PREFERENZE, /vegetarian/i);
});

test('#1835.2 riga sua e riga unita: ×, «Rimetti», di nuovo ×, e la lezione non resta in nessun posto', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  await lezione('L\'utente non beve alcol.', ['ev-1']);
  const veg = await lezione('L\'utente è vegetariano.', ['ev-2']);
  await compatta('PREFERENZE:\nÈ vegetariano (fonti: L2)\nNon mangia carne e non beve alcol (fonti: L1, L2)');
  const dove = async () => `${(await M.getMemory()).PREFERENZE}\n${(await M.getLessonsBuffer()).map((l) => l.text).join('\n')}`;
  const ids = await M.hideLesson(veg, { fonti: ['ev-2'] });
  assert.equal(ids.length, 2);
  assert.doesNotMatch(await dove(), /vegetarian|carne/i);
  // «Rimetti» la riporta in tutti e due i posti: la riga sua e quella da riordinare.
  for (const id of ids) assert.ok(await M.restoreHidden(id));
  assert.match((await M.getMemory()).PREFERENZE, /vegetariano/);
  assert.ok((await M.getLessonsBuffer()).some((l) => l.text === veg.text));
  const ancora = await M.hideLesson(veg, { fonti: ['ev-2'] });
  assert.equal(ancora.length, 2, 'la seconda × toglie la riga e la copia da riordinare');
  assert.doesNotMatch(await dove(), /vegetarian/i);
  assert.match(await dove(), /alcol/);
  // E si rimette ancora, una copia per posto.
  for (const id of ancora) assert.ok(await M.restoreHidden(id));
  assert.equal((await M.getLessonsBuffer()).filter((l) => l.text === veg.text).length, 1);
  assert.equal(((await M.getMemory()).PREFERENZE.match(/vegetariano/g) || []).length, 1);
});

test('#1835.2 la × del quaderno sulla lezione da riordinare toglie quella e non la riga che il quaderno mostra a sé', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  await lezione('L\'utente non beve alcol.', ['ev-1']);
  const veg = await lezione('L\'utente è vegetariano.', ['ev-2']);
  await compatta('PREFERENZE:\nÈ vegetariano (fonti: L2)\nNon mangia carne e non beve alcol (fonti: L1, L2)');
  for (const id of await M.hideLesson(veg, { fonti: ['ev-2'] })) await M.restoreHidden(id);
  assert.ok((await M.getLessonsBuffer()).some((l) => l.text === veg.text));
  assert.ok(await M.hideLine({ lezione: veg }));
  assert.ok(!(await M.getLessonsBuffer()).some((l) => l.text === veg.text));
  assert.match((await M.getMemory()).PREFERENZE, /^È vegetariano$/m);
});

test('#1835.3 la lezione in due posti è ricordata finché uno dei due è in memoria, comunque sia stato toccato l’altro', async () => {
  const prepara = async () => {
    disco();
    await M.setMemory({ PROFILO: '', PREFERENZE: '' });
    await lezione('L\'utente non beve alcol.', ['ev-1']);
    const veg = await lezione('L\'utente è vegetariano.', ['ev-2']);
    await compatta('PREFERENZE:\nÈ vegetariano (fonti: L2)\nNon mangia carne e non beve alcol (fonti: L1, L2)');
    const ids = await M.hideLesson(veg, { fonti: ['ev-2'] });
    const { nascoste } = await M.getFonti();
    const riga = nascoste.find((n) => n.testo === 'È vegetariano').id;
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
  // Un posto rimesso dal quaderno: è già ricordata prima che la chat rimetta l'altro.
  assert.ok(await M.restoreHidden(riga));
  assert.equal(await M.lezioneRicordata(veg), true);

  ({ veg, riga, altra } = await prepara());
  // Cancellata per sempre da tutti e due i posti: non c'è niente da rimettere.
  assert.ok(await M.forgetHiddenForever(riga));
  assert.ok(await M.forgetHiddenForever(altra));
  assert.equal(await M.lezioneRicordata(veg), false);
});

test('#1835.3 una riga di prima dei segni si riconosce ricordata dalle fonti, come la ritrova la ×', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  const veg = await lezione('L\'utente è vegetariano.', ['ev-2']);
  await compatta('PREFERENZE:\nÈ vegetariano (fonti: L1)');
  const meta = await M.getFonti();
  for (const l of Object.values(meta.righe)) for (const r of l) { delete r.lezioni; delete r.pezzi; }
  await globalThis.chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.FILO_MEMORY_FONTI]: meta });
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
  await lezione('L\'utente non beve alcol.', ['ev-1']);
  const veg = await lezione('L\'utente è vegetariano.', ['ev-2']);
  await compatta('PREFERENZE:\nÈ vegetariano e non beve alcol (fonti: L1, L2)');
  const [id] = await M.hideLesson(veg, { fonti: ['ev-2'] });
  // Compattatore e creatore di lezioni la ricevono fra le tolte; ridetta dallo stesso tratto non rientra.
  assert.ok((await M.righeTolte()).some((t) => t.testo === 'L\'utente è vegetariano.' && t.fonti.includes('ev-2')));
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
    [globalThis.SN_CONST.STORAGE_KEYS.FILO_MEMORY_FONTI]: {
      righe: { PREFERENZE: [{ testo: 'È vegetariano e non beve alcol', fonti: [], nata: null, lezioni: [Q.chiaveLezione(l), 'Lffffffff'] }] },
      nascoste: [], versione: 1,
    },
  });
  assert.deepEqual(await M.hideLesson(l), []);
  assert.equal((await M.getMemory()).PREFERENZE, 'È vegetariano e non beve alcol');
  assert.equal(await M.lezioneGiaTolta(l), false);
});

test('l\'origine passa di riordino in riordino', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  const l = await lezione('L\'utente è vegetariano.');
  await compatta('PREFERENZE:\nÈ vegetariano (fonti: L1)');
  await M.appendLesson('L\'utente ama il cinema.', { fonti: ['ev-2'] });
  await compatta('PREFERENZE:\nNon mangia carne (fonti: R1)\nAma il cinema (fonti: L1)');
  assert.ok(await M.hideLine({ lezione: l }));
  assert.equal((await M.getMemory()).PREFERENZE, 'Ama il cinema');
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
  await compatta('PREFERENZE:\nAppassionato di film (fonti: L1)');
  const riga = (await M.getMemory()).PREFERENZE;
  await M.hideLine({ modulo: 'PREFERENZE', riga });
  assert.equal(await M.lezioneGiaTolta(b), true, 'tolta la riga nata da lei, dal quaderno');
  assert.equal(await M.lezioneGiaTolta({ ts: b.ts, text: 'altro' }), false);
});
