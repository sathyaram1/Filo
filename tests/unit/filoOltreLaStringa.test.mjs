// #1525.1: un filo più grande di una stringa di V8 si esporta, si pulisce dalle chiavi e si importa a pezzi. Qui il filo
// è di qualche MB e una spia guarda che nessuno lo componga mai in una stringa sola: i 512 MB veri non si provano.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import '../../src/shared/constants.js';
import '../../src/shared/chatArchive.js';
import '../../src/shared/filoEventi.js';

const require = createRequire(import.meta.url);
globalThis.chrome = { storage: { local: { get: async () => ({}), set: async () => {}, remove: async () => {} } } };
const { creaFilo } = require('../../src/main/services/ilFilo.js');
const { perRiga, blocchi, tagliaBlocchi } = require('../../src/main/services/leggiARighe.js');
const { pezziExportZip, readExportZip } = require('../../src/main/services/exportData.js');
const { leggiArchivio, troppoGrande } = require('../../src/main/services/esportazione.js');
const E = globalThis.SN_FILO_EVENTI;

const MB = 1 << 20;
const PAGINE = 6000;
// Finta, e composta a pezzi: scritta intera somiglia a una chiave vera e il controllo dei segreti ferma la fusione.
const CHIAVE = ['sk', 'or', 'v1', '0123456789abcdef'.repeat(2)].join('-');
const base = cartellaTemporanea('filo-oltre-stringa-');
after(() => togliCartella(base));

function profilo(nome) {
  const cartella = join(base, nome);
  mkdirSync(cartella, { recursive: true });
  return { f: creaFilo({ cartella }), file: join(cartella, 'eventi.jsonl') };
}

// La stringa più lunga che nasce da un Buffer o ci entra, mentre `fn` lavora.
async function stringaPiuLunga(fn) {
  const { toString } = Buffer.prototype;
  const { from } = Buffer;
  let massimo = 0;
  Buffer.prototype.toString = function (...a) { const s = toString.apply(this, a); massimo = Math.max(massimo, s.length); return s; };
  Buffer.from = function (v, ...a) { if (typeof v === 'string') massimo = Math.max(massimo, v.length); return from.call(this, v, ...a); };
  try { return { esito: await fn(), massimo }; } finally { Buffer.prototype.toString = toString; Buffer.from = from; }
}

test('esportare con una chiave salvata e importare altrove: la chiave non c\'è, le pagine tutte, e il filo mai in una stringa', async () => {
  const a = profilo('esporta');
  const eventi = [];
  for (let i = 0; i < PAGINE; i++) {
    const titolo = `${i % 1000 === 0 ? `la mia ${CHIAVE} ` : ''}Pagina ${i} perché è ${'🙂à'.repeat(150)}`;
    eventi.push(E.riga(E.crea(E.TIPI.NAVIGAZIONE, { url: `https://sito.example/${i}`, titolo }, { dispositivo: 'prova' })));
  }
  writeFileSync(a.file, eventi.join(''), 'utf8');
  const peso = readFileSync(a.file).length;
  assert.ok(peso > 4 * MB, `il filo della prova è troppo piccolo (${peso}) per stare in più blocchi`);

  const { esito: zip, massimo: inUscita } = await stringaPiuLunga(async () => {
    const filo = await a.f.esporta();
    return Buffer.concat(pezziExportZip({ settings: { apiKeys: { openrouter: CHIAVE } } }, { filo }));
  });
  assert.ok(inUscita < 2 * MB, `l'esportazione ha composto una stringa di ${inUscita} caratteri`);
  assert.equal(zip.indexOf(CHIAVE), -1, 'la chiave è nell\'archivio');

  const percorso = join(base, 'backup.zip');
  writeFileSync(percorso, zip);
  const b = profilo('importa');
  const { esito: r, massimo: inEntrata } = await stringaPiuLunga(async () => b.f.importa(readExportZip(await leggiArchivio(percorso)).filo));
  assert.ok(inEntrata < 2 * MB, `l'importazione ha composto una stringa di ${inEntrata} caratteri`);
  assert.deepEqual(r, { aggiunti: PAGINE, scartate: 0 });
  const pagine = await b.f.pagine();
  assert.equal(new Set(pagine.map((p) => p.url)).size, PAGINE);
  const conLaChiave = pagine.find((p) => p.url.endsWith('/1000'));
  assert.match(conLaChiave.titolo, /^la mia \[chiave tolta dall’esportazione\] Pagina 1000 perché è 🙂à/);
});

test('un\'esportazione che non sta in uno zip si ferma con un errore suo, prima di dare un archivio', () => {
  let errore = null;
  try { pezziExportZip({}, { filo: [{ length: 2 ** 32 }] }); } catch (e) { errore = e; }
  assert.equal(errore?.message, 'zip_too_big');
  assert.equal(troppoGrande(errore), true);
  let lunga = null;
  try { 'x'.repeat(2 ** 30); } catch (e) { lunga = e; }
  assert.equal(troppoGrande(lunga), true, 'una stringa oltre il tetto di V8 è «troppo grande»');
  assert.equal(troppoGrande(new Error('zip_damaged')), false);
  assert.equal(troppoGrande(new TypeError('x is not a function')), false);
});

const leggiRighe = async (fonte, opzioni) => {
  const righe = [];
  const r = await perRiga(fonte, (x) => { righe.push(x); }, opzioni);
  return { righe, ...r };
};

test('le righe lette a pezzi sono quelle del testo intero, dal file, da un Buffer e dai blocchi', async () => {
  const lunga = 'è🙂'.repeat(MB / 2); // più di un blocco, coi caratteri a cavallo dei tagli
  const file = join(base, 'righe.txt');
  for (const [nome, testo, aCapo] of [
    ['vuoto', '', true], ['solo a capo', '\n', true], ['righe vuote', 'a\n\nb\n', true], ['senza a capo in fondo', 'a\nb', false],
    ['riga più lunga di un blocco', `prima\n${lunga}\nultima\n`, true], ['tante righe', 'riga di prova\n'.repeat(200_000), true],
  ]) {
    const attese = testo.split('\n');
    if (aCapo) attese.pop();
    writeFileSync(file, testo, 'utf8');
    const buf = Buffer.from(testo, 'utf8');
    for (const [da, fonte] of [['file', file], ['Buffer', buf], ['blocchi', [...tagliaBlocchi(buf)]]]) {
      const r = await leggiRighe(fonte);
      assert.ok(r.righe.length === attese.length && r.righe.every((x, i) => x === attese[i]), `${nome}, da ${da}: righe diverse`);
      assert.equal(r.aCapo, aCapo, `${nome}, da ${da}`);
    }
  }
});

test('`fino` ferma la lettura del file a quei byte, e i blocchi finiscono a fine riga', async () => {
  const file = join(base, 'fino.txt');
  writeFileSync(file, 'uno\ndue\ntre\n', 'utf8');
  assert.deepEqual((await leggiRighe(file, { fino: 8 })).righe, ['uno', 'due']);
  assert.deepEqual((await leggiRighe(file, { fino: 0 })).righe, []);
  writeFileSync(file, 'riga di prova\n'.repeat(200_000), 'utf8');
  let quanti = 0;
  for await (const b of blocchi(file)) { quanti++; assert.equal(b[b.length - 1], 10); }
  assert.ok(quanti > 1, 'un file di quasi 3 MB è arrivato in un blocco solo');
});
