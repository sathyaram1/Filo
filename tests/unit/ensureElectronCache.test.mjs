// Le sorgenti del binario di Electron in cloud (#2127, #3406): lo zip della cache dell'ambiente vale solo con la
// versione giusta nel nome e risparmia la rete; un mirror si usa solo se chiesto. Ogni zip passa dall'impronta (#3779).
// Lo script vero gira in una radice finta, con un curl finto che annota gli indirizzi chiesti.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { dirname, join, resolve, delimiter } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const VERSIONE = '1.2.3';
const ZIP = `electron-v${VERSIONE}-linux-x64.zip`;
const haZip = ['zip', 'unzip'].every((c) => spawnSync('sh', ['-c', `command -v ${c}`]).status === 0);
const salta = process.platform !== 'linux' || process.arch !== 'x64' || !haZip
  ? 'lo script agisce solo su Linux x64, e la prova vuole zip e unzip' : false;

const CURL_FINTO = `#!/bin/sh
url=""; out=""
while [ $# -gt 0 ]; do case "$1" in -o) out="$2"; shift 2;; *) url="$1"; shift;; esac; done
echo "$url" >> "$FINTO_CURL_LOG"
if [ -n "$FINTO_CURL_ZIP" ]; then cp "$FINTO_CURL_ZIP" "$out"; exit 0; fi
exit 22
`;

let base;
let zipBuono;
let zipAlterato;

/** Una radice col pacchetto electron senza binario, la cache dell'ambiente e un curl finto. */
function radice(nome, { cache = [], zipInCache = zipBuono } = {}) {
  const r = join(base, nome);
  mkdirSync(join(r, 'scripts', 'lib'), { recursive: true });
  copyFileSync(join(ROOT, 'scripts', 'ensure-electron.mjs'), join(r, 'scripts', 'ensure-electron.mjs'));
  copyFileSync(join(ROOT, 'scripts', 'lib', 'motore-electron.mjs'), join(r, 'scripts', 'lib', 'motore-electron.mjs'));
  mkdirSync(join(r, 'node_modules', 'electron'), { recursive: true });
  writeFileSync(join(r, 'node_modules', 'electron', 'package.json'), JSON.stringify({ name: 'electron', version: VERSIONE }));
  writeFileSync(join(r, 'node_modules', 'electron', 'checksums.json'),
    JSON.stringify({ [ZIP]: createHash('sha256').update(readFileSync(zipBuono)).digest('hex') }));
  writeFileSync(join(r, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/electron': { version: VERSIONE } } }));
  mkdirSync(join(r, 'cache'));
  for (const f of cache) copyFileSync(zipInCache, join(r, 'cache', f));
  mkdirSync(join(r, 'bin'));
  writeFileSync(join(r, 'bin', 'curl'), CURL_FINTO);
  chmodSync(join(r, 'bin', 'curl'), 0o755);
  mkdirSync(join(r, 'tmp'));
  return r;
}

function lancia(r, { scaricato = null, mirror = '' } = {}) {
  const env = { ...process.env, PATH: `${join(r, 'bin')}${delimiter}${process.env.PATH}`, FILO_CACHE_DIR: join(r, 'cache'),
    FINTO_CURL_LOG: join(r, 'curl.log'), TMPDIR: join(r, 'tmp') };
  for (const k of ['FILO_ELECTRON_ZIP', 'FILO_ELECTRON_URL', 'ELECTRON_MIRROR', 'FINTO_CURL_ZIP']) delete env[k];
  if (scaricato) env.FINTO_CURL_ZIP = scaricato;
  if (mirror) env.ELECTRON_MIRROR = mirror;
  const p = spawnSync(process.execPath, [join(r, 'scripts', 'ensure-electron.mjs')], { cwd: r, env, encoding: 'utf8' });
  const indirizzi = existsSync(join(r, 'curl.log')) ? readFileSync(join(r, 'curl.log'), 'utf8').split('\n').filter(Boolean) : [];
  const pronto = existsSync(join(r, 'node_modules', 'electron', 'dist', 'electron'))
    && readFileSync(join(r, 'node_modules', 'electron', 'path.txt'), 'utf8') === 'electron';
  return { codice: p.status, uscita: `${p.stdout}${p.stderr}`, indirizzi, pronto };
}

describe('ensure-electron: cache dell\'ambiente e ordine delle sorgenti', { skip: salta }, () => {
  before(() => {
    base = cartellaTemporanea('filo-ensure-electron-');
    const contenuto = join(base, 'contenuto');
    mkdirSync(contenuto);
    writeFileSync(join(contenuto, 'electron'), '#!/bin/sh\n');
    writeFileSync(join(contenuto, 'version'), VERSIONE);
    zipBuono = join(base, 'buono.zip');
    const z = spawnSync('zip', ['-q', zipBuono, 'electron', 'version'], { cwd: contenuto });
    assert.equal(z.status, 0, 'lo zip finto si costruisce');
    // Uno zip valido, con dentro un altro programma: solo l'impronta lo distingue.
    writeFileSync(join(contenuto, 'electron'), '#!/bin/sh\necho altro\n');
    zipAlterato = join(base, 'alterato.zip');
    assert.equal(spawnSync('zip', ['-q', zipAlterato, 'electron', 'version'], { cwd: contenuto }).status, 0);
  });
  after(() => togliCartella(base));

  test('lo zip della versione giusta nella cache si usa senza rete', () => {
    const r = radice('cache-giusta', { cache: [ZIP] });
    const e = lancia(r);
    assert.equal(e.codice, 0, e.uscita);
    assert.ok(e.pronto, 'il binario è estratto dove Electron lo cerca');
    assert.deepEqual(e.indirizzi, [], 'nessun download');
    assert.match(e.uscita, /cache dell'ambiente/);
  });

  test('uno zip di un\'altra versione nella cache si ignora: si scarica, prima da github.com', () => {
    const r = radice('cache-vecchia', { cache: ['electron-v9.9.9-linux-x64.zip'] });
    const e = lancia(r);
    assert.equal(e.codice, 1, 'senza rete e senza zip giusto non è pronto');
    assert.ok(!e.pronto);
    assert.equal(e.indirizzi.length, 1, 'nessuno ha chiesto un mirror: ' + e.indirizzi.join('\n'));
    assert.match(e.indirizzi[0], new RegExp(`^https://github\\.com/electron/electron/releases/download/v${VERSIONE}/${ZIP}$`));
  });

  test('il mirror di ELECTRON_MIRROR si prova solo dopo github.com', () => {
    const e = lancia(radice('mirror'), { mirror: 'https://mirror.example/electron' });
    assert.equal(e.indirizzi.length, 2, e.indirizzi.join('\n'));
    assert.equal(e.indirizzi[1], `https://mirror.example/electron/v${VERSIONE}/${ZIP}`);
  });

  test('uno zip alterato non si estrae, né dalla cache né dalla rete; con uno buono si prosegue', () => {
    const r = radice('alterato', { cache: [ZIP], zipInCache: zipAlterato });
    const e = lancia(r, { scaricato: zipAlterato });
    assert.equal(e.codice, 1, e.uscita);
    assert.ok(!existsSync(join(r, 'node_modules', 'electron', 'dist')), 'niente estratto');
    assert.equal(e.indirizzi.length, 1, 'scartata la cache si prova la rete');
    const poi = lancia(r, { scaricato: zipBuono });
    assert.equal(poi.codice, 0, poi.uscita);
    assert.ok(poi.pronto);
  });

  test('con github.com che risponde il mirror non si prova', () => {
    const r = radice('rete', { cache: [] });
    const e = lancia(r, { scaricato: zipBuono, mirror: 'https://mirror.example/electron' });
    assert.equal(e.codice, 0, e.uscita);
    assert.ok(e.pronto);
    assert.equal(e.indirizzi.length, 1, e.indirizzi.join('\n'));
    assert.match(e.indirizzi[0], /^https:\/\/github\.com\//);
  });
});
