// #3493 — il file dell'utente com'era prima che Filo lo scrivesse si ritrova sempre, coi suoi byte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { writeFileSync, readFileSync, statSync, utimesSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const dati = cartellaTemporanea('filo-originali-');
require('node:module')._load = ((vero) => function carica(nome, ...resto) {
  return nome === 'electron' ? { app: { getPath: () => dati } } : vero.call(this, nome, ...resto);
})(require('node:module')._load);
const O = require('../../src/main/services/originaliFile.js');

const nuovo = (testo) => { const p = join(mkdtempSync(join(tmpdir(), 'filo-file-')), 'config.php'); writeFileSync(p, testo); return p; };
async function scrivi(p, testo, opz) { const r = await O.primaDiScrivere(p, Buffer.from(testo), opz); writeFileSync(p, testo); return r; }
const MIN = 60000;

test('l\'originale resta quello di prima di Filo, e le versioni di mezzo si ritrovano', async () => {
  const p = nuovo('com\'era\r\n');
  const t0 = Date.now();
  assert.equal((await O.leggi(p)).originale, null, 'aprire un file non copia niente');
  await scrivi(p, 'uno', { adesso: t0 });
  await scrivi(p, 'due', { adesso: t0 + 2000 });
  await scrivi(p, 'tre', { adesso: t0 + 30 * MIN });
  const r = await O.leggi(p);
  assert.equal(r.originale.buffer.toString(), 'com\'era\r\n');
  assert.equal(r.versioni.length, 1, 'una versione per seduta, non una per battuta');
  assert.equal((await O.versione(p, r.versioni[0].id)).toString(), 'due');
  assert.equal(await O.versione(p, '../originale'), null);
  await O.dimentica(p);
  assert.equal((await O.leggi(p)).originale, null);
  assert.equal(readFileSync(p, 'utf8'), 'tre', 'dimenticare non tocca il file');
});

test('se il file è cambiato fuori, la scrittura tiene anche quella versione e lo dice', async () => {
  const p = nuovo('letto');
  const noto = statSync(p).mtimeMs;
  writeFileSync(p, 'cambiato da un altro programma');
  utimesSync(p, new Date(), new Date(noto + 5000));
  const { fuori } = await scrivi(p, 'mio', { mtimeNoto: noto });
  assert.equal((await O.versione(p, fuori)).toString(), 'cambiato da un altro programma');
});

test('in incognito sul disco non resta niente, e chiusa la finestra nemmeno in memoria', async () => {
  const p = nuovo('segreto');
  const prima = existsSync(join(dati, 'originali-file')) ? readdirSync(join(dati, 'originali-file')).length : 0;
  await scrivi(p, 'nuovo', { incognito: true });
  assert.equal((await O.leggi(p, { incognito: true })).originale.buffer.toString(), 'segreto');
  assert.equal((await O.leggi(p)).originale, null);
  assert.equal(readdirSync(join(dati, 'originali-file')).length, prima);
  O.dimenticaIncognito();
  assert.equal((await O.leggi(p, { incognito: true })).originale, null);
});

test('una copia che non riesce ferma la scrittura', async () => {
  const p = nuovo('caro');
  writeFileSync(join(dati, 'originali-file', O.chiaveDi(p)), 'un file al posto della cartella');
  await assert.rejects(O.primaDiScrivere(p, Buffer.from('nuovo')));
  assert.equal(readFileSync(p, 'utf8'), 'caro');
});
