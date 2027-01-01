// #2795: l'archivio esportato compare nel posto scelto solo intero. Un disco che si riempie a metà non lascia lì un
// archivio troncato e non rovina il backup di prima con lo stesso nome. Electron è finto, il disco è vero.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import fsp from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const userData = cartellaTemporanea('filo-esporta-intera-');
process.env.FILO_USER_DATA = userData;
writeFileSync(join(userData, 'storage.json'), JSON.stringify({ settings: { theme: 'dark' }, filo_memory: { PROFILO: 'Chi esporta' } }), 'utf8');

let destinazione = '';
const electronFinto = {
  app: { getPath: () => userData },
  safeStorage: { isEncryptionAvailable: () => false },
  dialog: { showSaveDialog: async () => ({ canceled: false, filePath: destinazione }) },
};
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return electronFinto;
  if (request === './ilFilo' && /esportazione\.js$/.test(parent?.filename || '')) return { esporta: async () => [] };
  return caricaOriginale.call(this, request, parent, isMain);
};

globalThis.self = globalThis;
for (const f of ['constants.js', 'postaMemoria.js']) require(join(ROOT, 'src', 'shared', f));
globalThis.SN_I18N = { t: (k) => k };
globalThis.SN_ARCHIVED_TABS = { list: async () => [] };
globalThis.SN_HISTORY = { list: async () => [] };
globalThis.SN_AI_CACHE = { esporta: async () => ({}) };
const { esportaInUnFile } = require(join(ROOT, 'src', 'main', 'services', 'esportazione.js'));
const { readExportZip } = require(join(ROOT, 'src', 'main', 'services', 'exportData.js'));

const VECCHIO = Buffer.from('il backup di ieri, che deve restare com\'era');

function cartellaConBackup(nome) {
  const dir = join(userData, nome);
  mkdirSync(dir, { recursive: true });
  destinazione = join(dir, 'backup.zip');
  writeFileSync(destinazione, VECCHIO);
  return dir;
}

test('l\'esportazione sostituisce il backup di prima con un archivio intero, senza lasciare altri file', async () => {
  const dir = cartellaConBackup('riuscita');
  const r = await esportaInUnFile({});
  assert.equal(r.ok, true);
  const zip = readFileSync(destinazione);
  assert.equal(r.bytes, zip.length);
  assert.equal(readExportZip(zip).data.filo_memory.PROFILO, 'Chi esporta');
  assert.deepEqual(readdirSync(dir), ['backup.zip']);
});

test('la memoria della posta entra nell\'archivio, senza gli avvisi e le proposte (#535)', async () => {
  cartellaConBackup('posta');
  const Posta = require(join(ROOT, 'src', 'main', 'services', 'postaArchivio.js'));
  await Posta.registra({
    id: `m:${'a'.repeat(32)}`, da: { indirizzo: 'marco@uni.it', nome: 'Marco' }, data: '2026-10-03T08:12:00.000Z', oggetto: 'Esame di fisica',
    riassunto: 'Marco dice quando è l\'esame.', fatti: [], letta: '2026-10-03T09:00:00.000Z', avviso: { cosa: 'x', stato: 'attesa' }, proposte: [{ id: 'p' }],
  });
  assert.equal((await esportaInUnFile({})).ok, true);
  const [voce, ...altre] = readExportZip(readFileSync(destinazione)).data[Posta.CHIAVE_BACKUP];
  assert.equal(altre.length, 0);
  assert.equal(voce.riassunto, 'Marco dice quando è l\'esame.');
  assert.deepEqual([voce.avviso, voce.proposte], [undefined, undefined]);
});

test('un disco che si riempie a metà archivio lascia il backup di prima intatto e nessun archivio troncato', async () => {
  const dir = cartellaConBackup('disco-pieno');
  // Ogni strada di scrittura di un archivio (inizia con «PK») scrive metà e poi trova il disco pieno.
  const prova = await fsp.open(join(dir, 'sonda'), 'w');
  const FileHandle = Object.getPrototypeOf(prova);
  await prova.close();
  await fsp.rm(join(dir, 'sonda'));
  const pieno = () => Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
  const eArchivio = (d) => Buffer.isBuffer(d) && d.length > 4 && d.subarray(0, 2).toString() === 'PK';
  const scriviFile = fsp.writeFile;
  const scriviHandle = FileHandle.writeFile;
  fsp.writeFile = async function (dove, dati, ...resto) {
    if (!eArchivio(dati)) return scriviFile.call(this, dove, dati, ...resto);
    await scriviFile.call(this, dove, dati.subarray(0, dati.length >> 1));
    throw pieno();
  };
  FileHandle.writeFile = async function (dati, ...resto) {
    if (dati?.[Symbol.asyncIterator]) {
      const pezzi = [];
      for await (const p of dati) pezzi.push(p);
      dati = Buffer.concat(pezzi);
    }
    if (!eArchivio(dati)) return scriviHandle.call(this, dati, ...resto);
    interrotte += 1;
    await this.write(dati.subarray(0, dati.length >> 1));
    throw pieno();
  };
  let interrotte = 0;
  try {
    await assert.rejects(esportaInUnFile({}), /ENOSPC/);
    assert.equal(interrotte, 1, 'la prova non ha interrotto la scrittura dell\'archivio');
  } finally {
    fsp.writeFile = scriviFile;
    FileHandle.writeFile = scriviHandle;
  }
  assert.deepEqual(readFileSync(destinazione), VECCHIO, 'il backup di prima è stato sovrascritto da un archivio a metà');
  assert.deepEqual(readdirSync(dir), ['backup.zip']);
});
