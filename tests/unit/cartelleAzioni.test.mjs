// #4486 — le cartelle chieste in chat: Filo muove solo ciò che ha mostrato, dove ha detto, e con due cartelle omonime non
// sceglie di nascosto. Cartelle vere in una cartella temporanea.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
const base = cartellaTemporanea('filo-azioni-cartelle-');
const doc = join(base, 'Documenti'); const giu = join(base, 'Download'); const usb = join(base, 'Dischi', 'CHIAVETTA');
for (const d of [doc, giu, usb]) mkdirSync(d, { recursive: true });
Object.assign(process.env, { NODE_ENV: 'test', HOME: base, USERPROFILE: base, FILO_POSTI_DIR: base, FILO_DOCUMENTI_DIR: doc, FILO_DOWNLOAD_DIR: giu });
require(join(SRC, 'main', 'services', 'loader.js'));
const Az = require(join(SRC, 'main', 'services', 'azioni', 'cartelle.js'));
const registro = require(join(SRC, 'main', 'services', 'registroCambi.js'));
const cambi = [];
registro.registra = (e) => { cambi.push(e); return { id: `c${cambi.length}` }; };
after(() => togliCartella(base));

const L = globalThis.SN_ACTION_LEVELS;
const sender = { id: 1, getURL: () => 'filo://newtab/' };
const scrivi = (p) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, 'x'); return p; };
const fai = async (action) => {
  const no = await Az.prepara[action.type](action, { sender });
  const esito = no || await Az[action.type](action, { sender });
  return { esito, dice: Az.perModello(action.type, action, esito) };
};
const testoDi = (d) => (Array.isArray(d) ? d.map((x) => (typeof x === 'string' ? x : x.cita || x.testo || (x.elenco || []).join('\n') || JSON.stringify(x))).join('') : String(d));

test('«mettili nella pratica Rossi»: la cartella si trova dal nome, i file ci vanno, e il popup li nomina', async () => {
  mkdirSync(join(doc, 'Pratiche', 'Rossi'), { recursive: true });
  for (const n of ['uno.pdf', 'due.pdf', 'foto.jpg']) scrivi(join(giu, n));
  const a = { type: 'SPOSTA_FILE', percorsi: ['*.pdf'], da: 'Download', dove: 'Documenti/Pratiche/Rossi' };
  assert.equal(await Az.prepara.SPOSTA_FILE(a, { sender }), null);
  assert.equal(L.costoFor(a), 2);
  const d = testoDi(L.REGISTRY.SPOSTA_FILE.describe(a));
  assert.match(d, /uno\.pdf/); assert.match(d, /due\.pdf/); assert.match(d, /Rossi/);
  const r = await Az.SPOSTA_FILE(a, { sender });
  assert.equal(r.output.portati, 2);
  assert.deepEqual(readdirSync(join(doc, 'Pratiche', 'Rossi')).sort(), ['due.pdf', 'uno.pdf']);
  assert.deepEqual(readdirSync(giu), ['foto.jpg']);
  assert.equal(cambi.length, 1, 'c\'è il suo «Annulla»');
});

test('due cartelle con lo stesso nome: niente si muove, e il modello le ha tutte per scegliere o chiedere', async () => {
  mkdirSync(join(doc, 'Bianchi'), { recursive: true }); mkdirSync(join(giu, 'Bianchi'), { recursive: true });
  const f = scrivi(join(giu, 'contratto.pdf'));
  const { esito, dice } = await fai({ type: 'SPOSTA_FILE', percorsi: [f], dove: 'Bianchi' });
  assert.equal(esito.executed, false);
  assert.equal(existsSync(f), true);
  assert.match(dice, new RegExp(join(doc, 'Bianchi').replace(/[\\.]/g, '\\$&')));
  assert.match(dice, new RegExp(join(giu, 'Bianchi').replace(/[\\.]/g, '\\$&')));
});

test('verso la chiavetta si copia, e si chiede anche se è una copia: sta fuori dalla cartella personale', async () => {
  const f = scrivi(join(doc, 'relazione.txt'));
  process.env.HOME = doc; process.env.USERPROFILE = doc;
  const a = { type: 'SPOSTA_FILE', percorsi: [f], dove: usb };
  assert.equal(await Az.prepara.SPOSTA_FILE(a, { sender }), null);
  process.env.HOME = base; process.env.USERPROFILE = base;
  assert.equal(a.copia, true);
  assert.match(L.REGISTRY.SPOSTA_FILE.consenso(a), /fuori dalla tua cartella personale/);
  const r = await Az.SPOSTA_FILE(a, { sender });
  assert.equal(r.output.copia, true);
  assert.equal(existsSync(f) && existsSync(join(usb, 'relazione.txt')), true);
});

test('«crea una cartella Trasloco»: in Documenti, e se c\'è già non si tocca', async () => {
  const a = await fai({ type: 'CREA_CARTELLA', nome: 'Trasloco' });
  assert.equal(a.esito.executed, true);
  assert.equal(existsSync(join(doc, 'Trasloco')), true);
  const b = await fai({ type: 'CREA_CARTELLA', nome: 'Trasloco' });
  assert.equal(b.esito.output.gia, true);
  assert.equal(readdirSync(doc).filter((n) => /Trasloco/.test(n)).length, 1);
});

test('dall\'assistente sopra una pagina le cartelle non si toccano', async () => {
  const f = scrivi(join(giu, 'fermo.pdf'));
  const a = { type: 'SPOSTA_FILE', percorsi: [f], dove: 'Documenti' };
  const r = await Az.prepara.SPOSTA_FILE(a, { sender, assistente: true });
  assert.equal(r.executed, false);
  assert.equal((await Az.APRI_CARTELLA({ cartella: 'Documenti' }, { sender, assistente: true })).executed, false);
  assert.equal(existsSync(f), true);
});
