// #4268 — i file della salute del computer su un disco vero: cosa si riconosce, l'ultimo controllo, la custodia.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import zlib from 'node:zlib';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/saluteComputer.js');
require('../../src/shared/nomiFile.js');
const File = require('../../src/main/services/salute/file.js');
const GIORNO = 24 * 60 * 60 * 1000;
const fra = (giorni) => Date.now() + giorni * GIORNO;
// Il disco da liberare è quello della home: dove /tmp è un disco a parte, qui la home ci sta dentro.
process.env.HOME = cartellaTemporanea('filo-salute-home-');
process.env.USERPROFILE = process.env.HOME;

// Un archivio senza compressione: `voci` è { nome: testo }.
export function zipDi(voci) {
  const locali = [];
  const indice = [];
  let da = 0;
  for (const [nome, testo] of Object.entries(voci)) {
    const n = Buffer.from(nome);
    const b = Buffer.from(testo);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(0x800, 6); l.writeUInt32LE(zlib.crc32(b), 14); l.writeUInt32LE(b.length, 18); l.writeUInt32LE(b.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(0x800, 8); c.writeUInt32LE(zlib.crc32(b), 16); c.writeUInt32LE(b.length, 20); c.writeUInt32LE(b.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(da, 42);
    locali.push(l, n, b); indice.push(c, n);
    da += 30 + n.length + b.length;
  }
  const i = Buffer.concat(indice);
  const f = Buffer.alloc(22);
  f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(indice.length / 2, 8); f.writeUInt16LE(indice.length / 2, 10); f.writeUInt32LE(i.length, 12); f.writeUInt32LE(da, 16);
  return Buffer.concat([...locali, i, f]);
}
function scaricati() {
  const dir = cartellaTemporanea('filo-salute-scaricati-');
  const custodia = cartellaTemporanea('filo-salute-custodia-');
  writeFileSync(join(dir, 'rilievo.zip'), zipDi({ 'pianta.dwg': 'linee', 'foto/casa.jpg': 'casa' }));
  mkdirSync(join(dir, 'rilievo', 'foto'), { recursive: true });
  writeFileSync(join(dir, 'rilievo', 'pianta.dwg'), 'linee');
  writeFileSync(join(dir, 'rilievo', 'foto', 'casa.jpg'), 'casa');
  return { dir, custodia };
}

test('uno zip si propone solo se l\'estratto c\'è tutto, va in custodia e torna com\'era, anche col nome occupato', async () => {
  const { dir, custodia } = scaricati();
  writeFileSync(join(dir, 'mai estratto.zip'), zipDi({ 'tesi.docx': 'parole' }));
  const trovati = await File.zip(dir);
  assert.deepEqual(trovati.map((v) => v.nome), ['rilievo.zip']);
  const prima = readFileSync(trovati[0].percorso);
  const r = await File.togli(trovati[0], { dir: custodia });
  assert.equal(r.ok, true);
  assert.equal(existsSync(join(dir, 'rilievo.zip')), false);
  assert.deepEqual((await File.custoditi(custodia)).map((c) => c.nome), ['rilievo.zip']);
  writeFileSync(join(dir, 'rilievo.zip'), 'un altro');
  const t = await File.rimetti(custodia, r.custodia);
  assert.equal(t.ok, true);
  assert.notEqual(t.nome, 'rilievo.zip');
  assert.deepEqual(readFileSync(join(dir, t.nome)), prima);
  assert.equal(readFileSync(join(dir, 'rilievo.zip'), 'utf8'), 'un altro');
  assert.deepEqual(await File.custoditi(custodia), []);
});

test('subito prima si riguarda: uno zip dall\'estratto cambiato, toccato, o dentro un progetto git resta dov\'è', async () => {
  for (const cambia of [
    (d) => writeFileSync(join(d, 'rilievo', 'pianta.dwg'), 'LINEE'), // stesso peso, altro contenuto
    (d) => utimesSync(join(d, 'rilievo.zip'), new Date(1e12), new Date(1e12)),
    (d) => mkdirSync(join(d, '.git')),
  ]) {
    const { dir, custodia } = scaricati();
    const [v] = await File.zip(dir);
    cambia(dir);
    assert.deepEqual(await File.togli(v, { dir: custodia }), { ok: false, causa: 'cambiato' });
    assert.equal(existsSync(v.percorso), true);
  }
});

test('a scadenza la custodia si libera, ma lo zip rimasto l\'unico originale torna al suo posto', async () => {
  const { dir, custodia } = scaricati();
  writeFileSync(join(dir, 'altro.zip'), zipDi({ 'a.txt': 'aaa' }));
  mkdirSync(join(dir, 'altro'));
  writeFileSync(join(dir, 'altro', 'a.txt'), 'aaa');
  for (const v of await File.zip(dir)) assert.equal((await File.togli(v, { dir: custodia })).ok, true);
  assert.deepEqual(await File.scaduti(custodia, fra(29)), []);
  assert.equal((await File.custoditi(custodia)).length, 2);
  writeFileSync(join(dir, 'rilievo', 'pianta.dwg'), 'nuove');
  assert.deepEqual(await File.scaduti(custodia, fra(31)), ['rilievo.zip']);
  assert.equal(existsSync(join(dir, 'rilievo.zip')), true);
  assert.equal(existsSync(join(dir, 'altro.zip')), false);
  assert.deepEqual(readdirSync(custodia), []);
});

test('un installatore entra solo se quel programma c\'è, in quella versione o più nuova', async () => {
  const { dir, custodia } = scaricati();
  const letti = [
    { file: 'GimpSetup.exe', prodotto: 'GIMP', versione: '2.10.34' },
    { file: 'nuovo-setup.exe', prodotto: 'Blender', versione: '4.2' },
    { file: 'JavaSetup.exe', prodotto: 'Java 8', versione: '8.0' },
    { file: 'portatile.exe', prodotto: 'GIMP', versione: '2.10.34' },
    { file: '../fuori-setup.exe', prodotto: 'GIMP', versione: '2.10.34' },
  ];
  for (const f of letti.slice(0, 4)) { writeFileSync(join(dir, f.file), 'exe'); utimesSync(join(dir, f.file), new Date(fra(-10)), new Date(fra(-10))); }
  const programmi = [{ nome: 'GIMP 2.10.36', versione: '2.10.36' }, { nome: 'Blender', versione: '4.1' }];
  const voci = await File.installatori(dir, letti, programmi);
  assert.deepEqual(voci.map((v) => [v.nome, v.dubbio || '']), [
    ['GimpSetup.exe', ''], ['nuovo-setup.exe', 'è di una versione diversa da quella installata'], ['JavaSetup.exe', 'non trovo il programma installato'],
  ]);
  assert.equal((await File.togli(voci[0], { dir: custodia, programmi: [] })).ok, false, 'disinstallato nel frattempo');
  assert.equal((await File.togli(voci[0], { dir: custodia, programmi })).ok, true);
});

test('l\'installatore di una versione superata si presenta col nome suo, non con quello della versione installata', async () => {
  const { dir } = scaricati();
  writeFileSync(join(dir, 'jre-8u202.exe'), 'exe');
  utimesSync(join(dir, 'jre-8u202.exe'), new Date(fra(-10)), new Date(fra(-10)));
  const programmi = [{ nome: 'Java 8 Update 391', versione: '8.0.3910' }];
  const [v] = await File.installatori(dir, [{ file: 'jre-8u202.exe', prodotto: 'Java 8 Update 202', versione: '8.0.2020', descrizione: 'Java Setup' }], programmi);
  assert.deepEqual([v.programma, v.installato, v.superata, v.dubbio], ['Java 8 Update 202', 'Java 8 Update 391', true, undefined]);
});

const ALTRO = '/dev/shm';
test('con Download su un altro disco niente si promette né si tocca: lo spazio che manca è su quello della home', { skip: !existsSync(ALTRO) || statSync(ALTRO).dev === statSync(process.env.HOME).dev }, async () => {
  const { dir } = scaricati();
  writeFileSync(join(dir, 'BlenderSetup.exe'), 'exe');
  utimesSync(join(dir, 'BlenderSetup.exe'), new Date(fra(-10)), new Date(fra(-10)));
  writeFileSync(join(dir, 'vecchio.tmp'), 'x');
  const casa = process.env.HOME;
  process.env.HOME = ALTRO;
  try {
    const programmi = [{ nome: 'Blender', versione: '4.1' }];
    const voci = [...await File.installatori(dir, [{ file: 'BlenderSetup.exe', prodotto: 'Blender', versione: '4.1' }], programmi), ...await File.zip(dir)];
    assert.deepEqual(voci.map((v) => [v.nome, v.dubbio, !!v.chiedibile]), [['BlenderSetup.exe', 'sta su un altro disco', false], ['rilievo.zip', 'sta su un altro disco', false]]);
    assert.deepEqual(await File.temporanei(dir, fra(8)), []);
  } finally { process.env.HOME = casa; }
});

test('dei temporanei solo gli avanzi vecchi, e delle cache solo quelle note di un programma chiuso', async () => {
  const tmp = cartellaTemporanea('filo-salute-tmp-');
  writeFileSync(join(tmp, 'vecchio.tmp'), 'x'.repeat(100));
  writeFileSync(join(tmp, 'disegno.dwg'), 'x');
  mkdirSync(join(tmp, 'misto'));
  writeFileSync(join(tmp, 'misto', 'a.log'), 'x');
  writeFileSync(join(tmp, 'misto', 'tesi.docx'), 'x');
  assert.deepEqual(await File.temporanei(tmp, Date.now()), [], 'appena scritti');
  const [v] = await File.temporanei(tmp, fra(8));
  assert.equal(v.peso, 100);
  assert.equal((await File.togli(v, { dir: tmp, adesso: fra(8) })).ok, true);
  assert.deepEqual(readdirSync(tmp).sort(), ['disegno.dwg', 'misto']);
  writeFileSync(join(tmp, 'dati.log'), 'vecchio');
  const [log] = await File.temporanei(tmp, fra(8));
  writeFileSync(join(tmp, 'dati.log.tmp'), 'di oggi');
  assert.equal((await File.togli(log, { dir: tmp, adesso: fra(8) })).ok, true);
  assert.equal(existsSync(join(tmp, 'dati.log')), false);
  assert.equal(readFileSync(join(tmp, 'dati.log.tmp'), 'utf8'), 'di oggi', 'il file accanto col nome simile non si sovrascrive');

  const casa = cartellaTemporanea('filo-salute-casa-');
  const R = File.radici({}, casa);
  const dir = join(casa, '.cache', 'google-chrome', 'Default', 'Cache');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'data'), Buffer.alloc(21 * 1024 * 1024));
  assert.deepEqual(await File.cache(['/opt/google/chrome/chrome'], { piattaforma: 'linux', R }), [], 'aperto');
  assert.deepEqual(await File.cache([], { piattaforma: 'linux', R }), [], 'non si sa cosa è aperto');
  const [c] = await File.cache(['bash'], { piattaforma: 'linux', R });
  assert.equal(c.nome, 'Chrome');
  assert.deepEqual(await File.togli(c, { dir: tmp, processi: ['chrome'], R }), { ok: false, causa: 'aperto' });
  if (process.platform !== 'linux') return;
  const altrove = join(casa, 'foto');
  mkdirSync(altrove);
  writeFileSync(join(altrove, 'nonna.jpg'), 'x');
  assert.equal((await File.togli({ ...c, parti: [altrove, ...c.parti] }, { dir: tmp, processi: ['bash'], R })).ok, true);
  assert.deepEqual([readdirSync(dir), readdirSync(altrove)], [[], ['nonna.jpg']], 'un piano salvato non porta altrove');
});
