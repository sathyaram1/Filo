// La cache del codice compilato delle pagine interne (#3183): si riusa, si butta quando il sorgente cambia, e un pacco
// rotto o un modulo che lancia non cambiano niente per la pagina. Ogni caso gira in un processo suo, col Node di Electron.

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import fs from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const MODULO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'preload', 'codice-compilato.js');
const require = createRequire(import.meta.url);

function motore() {
  try {
    const bin = require('electron');
    if (typeof bin === 'string' && fs.existsSync(bin)) return { bin, env: { ELECTRON_RUN_AS_NODE: '1' } };
  } catch (_) {}
  return typeof require('node:zlib').crc32 === 'function' ? { bin: process.execPath, env: {} } : null;
}
const MOTORE = motore();
const OPZ = { skip: !MOTORE && 'manca Electron, e questo Node non ha crc32' };
const cartelle = [];
afterEach(() => { while (cartelle.length) togliCartella(cartelle.pop()); });

// Un src finto col modulo vero dentro: la cache vale solo per i file accanto a lei.
function albero() {
  const base = cartellaTemporanea('filo-codice-pagine-');
  cartelle.push(base);
  for (const d of ['src/preload', 'src/content', 'cache']) fs.mkdirSync(join(base, d), { recursive: true });
  fs.copyFileSync(MODULO, join(base, 'src/preload/codice-compilato.js'));
  const scrivi = (nome, testo) => fs.writeFileSync(join(base, 'src/content', nome), testo);
  scrivi('uno.js', "globalThis.UNO = [typeof require('./due.js'), module.id === __filename, __dirname.endsWith('content'), this === exports];");
  scrivi('due.js', 'module.exports = () => 1;');
  scrivi('rotto.js', "\n\nthrow new Error('apposta');");
  scrivi('storto.js', 'const = 1;');
  return { base, scrivi, pacco: join(base, 'cache', 'pagine.bin') };
}

function pagina({ base }, { cartella = join(base, 'cache'), file = ['uno.js', 'rotto.js', 'storto.js', 'due.js'] } = {}) {
  const codice = `
    const vm = require('node:vm');
    const Vero = vm.Script;
    const esito = { presi: 0, rifiutati: 0, errori: {} };
    vm.Script = class extends Vero {
      constructor(t, o) { super(t, o); if (o.cachedData) this.cachedDataRejected ? esito.rifiutati++ : esito.presi++; }
    };
    const C = require(${JSON.stringify(join(base, 'src/preload/codice-compilato.js'))});
    const Module = require('node:module');
    const diNode = Module.prototype._compile;
    const cache = C.aggancia(C.cartellaDa(['x', C.ARGOMENTO + ${JSON.stringify(cartella)}]));
    esito.agganciata = !!cache;
    for (const f of ${JSON.stringify(file)}) {
      try { require(${JSON.stringify(join(base, 'src/content'))} + '/' + f); } catch (e) { esito.errori[f] = e.stack; }
    }
    esito.nuovi = cache?.finiti() ?? 0;
    esito.ripristinata = Module.prototype._compile === diNode;
    esito.scritti = cache?.salva() ?? 0;
    esito.uno = globalThis.UNO;
    esito.due = globalThis.DUE;
    process.stdout.write(JSON.stringify(esito));`;
  const r = spawnSync(MOTORE.bin, ['-e', codice], { env: { ...process.env, ...MOTORE.env }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test('la seconda pagina prende il codice già compilato, e i moduli girano come con Node', OPZ, () => {
  const a = albero();
  const prima = pagina(a);
  assert.deepEqual([prima.presi, prima.scritti], [0, 3]);
  const dopo = pagina(a);
  assert.deepEqual([dopo.presi, dopo.nuovi, dopo.scritti], [3, 0, 0]);
  for (const p of [prima, dopo]) {
    assert.deepEqual(p.uno, ['function', true, true, true]);
    assert.equal(p.ripristinata, true, 'finiti i content script la strada di Node torna com\'era');
  }
});

test('un modulo che lancia non ferma i successivi, e l\'errore porta il suo file e la sua riga', OPZ, () => {
  const a = albero();
  pagina(a);
  const p = pagina(a);
  assert.match(p.errori['rotto.js'], /apposta[\s\S]*content[\\/]rotto\.js:3/);
  assert.match(p.errori['storto.js'], /content[\\/]storto\.js/);
  assert.deepEqual(Object.keys(p.errori), ['rotto.js', 'storto.js']);
});

test('un sorgente cambiato a parità di lunghezza si ricompila', OPZ, () => {
  const a = albero();
  a.scrivi('due.js', "globalThis.DUE = 'vecchio';");
  assert.equal(pagina(a).due, 'vecchio');
  a.scrivi('due.js', "globalThis.DUE = 'recente';");
  const p = pagina(a);
  assert.equal(p.due, 'recente');
  assert.equal(p.scritti, 1);
  assert.equal(pagina(a).presi, 3);
});

test('un pacco rotto o con dati guasti non ferma niente e si riscrive', OPZ, () => {
  const a = albero();
  pagina(a);
  const buono = fs.readFileSync(a.pacco);
  const guasto = Buffer.from(buono);
  for (let i = guasto.length >> 1; i < (guasto.length >> 1) + 64; i++) guasto[i] ^= 0xff;
  for (const contenuto of [Buffer.from('non un pacco'), Buffer.alloc(0), buono.subarray(0, buono.length >> 1), guasto]) {
    fs.writeFileSync(a.pacco, contenuto);
    const p = pagina(a);
    assert.deepEqual(p.uno, ['function', true, true, true]);
    assert.ok(p.scritti > 0);
    assert.equal(pagina(a).presi, 3);
  }
});

test('senza cartella resta la strada di Node, e due pagine diverse riempiono lo stesso pacco', OPZ, () => {
  const a = albero();
  const p = pagina(a, { cartella: '' });
  assert.equal(p.agganciata, false);
  assert.deepEqual(p.uno, ['function', true, true, true]);
  assert.equal(fs.existsSync(a.pacco), false);
  pagina(a, { file: ['due.js'] });
  pagina(a, { file: ['rotto.js'] });
  assert.equal(pagina(a).presi, 2);
  assert.deepEqual(fs.readdirSync(join(a.base, 'cache')), ['pagine.bin']);
});
