// Una pagina di Filo non ha `require`: un modulo condiviso che si completa con un altro file lì resta monco se la pagina
// non lo carica, e il guasto si vede solo al primo uso (#3420: la rilettura dell'Editor dopo un rifiuto del modello).
// Qui i moduli condivisi di ogni pagina si caricano davvero, nel suo ordine, com'è lì e con `require`, e si confrontano.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHARED = join(ROOT, 'src', 'shared');

const compilati = new Map();
function compilato(file) {
  if (!compilati.has(file)) compilati.set(file, new vm.Script(readFileSync(join(SHARED, file), 'utf8'), { filename: file }));
  return compilati.get(file);
}

// Un documento che accetta tutto: ai moduli serve solo per nascere, non per disegnare.
function cosaQualunque() {
  return new Proxy(function () {}, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? [][Symbol.iterator] : k === 'then' ? undefined : cosaQualunque()),
    set: () => true,
    apply: () => cosaQualunque(),
    construct: () => cosaQualunque(),
  });
}

function mondo() {
  const g = {
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} },
    URL, URLSearchParams, TextEncoder, TextDecoder, structuredClone, crypto: globalThis.crypto,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, queueMicrotask() {},
    requestAnimationFrame: () => 0, addEventListener() {}, removeEventListener() {},
    document: cosaQualunque(), navigator: { userAgent: '', platform: '', language: 'it' }, chrome: cosaQualunque(),
    location: { protocol: 'filo:', host: 'prova', hostname: 'prova', pathname: '/', search: '', hash: '', href: 'filo://prova/', origin: 'filo://prova' },
    matchMedia: () => cosaQualunque(), getComputedStyle: () => cosaQualunque(),
  };
  for (const n of ['MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'CSSStyleSheet', 'CustomEvent', 'Event', 'HTMLElement', 'Element', 'Node']) g[n] = class {};
  g.window = g; g.self = g;
  return vm.createContext(g);
}

// Il nome di ogni funzione o dato che ogni modulo espone, e i file che non si sono caricati.
function caricati(file, { conRequire }) {
  const g = mondo();
  const presi = new Set();
  const rotti = [];
  const carica = (f) => {
    if (presi.has(f)) return;
    presi.add(f);
    compilato(f).runInContext(g);
  };
  if (conRequire) {
    g.require = (id) => {
      const f = /^\.\/([\w-]+)(?:\.js)?$/.exec(id);
      if (!f) throw new Error(`fuori da src/shared: ${id}`);
      carica(`${f[1]}.js`);
      return {};
    };
  }
  for (const f of file) {
    try { carica(f); } catch (e) { rotti.push(`${f} non si carica: ${e.message}`); }
  }
  const moduli = new Map(Object.keys(g).filter((n) => n.startsWith('SN_') && g[n] && typeof g[n] === 'object')
    .map((n) => [n, Object.keys(g[n])]));
  return { moduli, rotti };
}

function pagine(dir = join(ROOT, 'src'), out = []) {
  for (const v of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, v.name);
    if (v.isDirectory()) pagine(p, out);
    else if (v.name.endsWith('.html')) out.push(p);
  }
  return out;
}

test('i moduli condivisi che una pagina carica hanno lì tutte le loro funzioni', () => {
  const monchi = [];
  let guardati = 0;
  for (const pagina of pagine()) {
    const html = readFileSync(pagina, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const file = [...html.matchAll(/<script\b[^>]*\bsrc="(?:filo:\/\/shared|(?:\.\.\/)+shared)\/([\w-]+\.js)"/g)].map((m) => m[1]);
    if (!file.length) continue;
    const nome = relative(ROOT, pagina).replaceAll('\\', '/');
    const qui = caricati(file, { conRequire: false });
    const interi = caricati(file, { conRequire: true });
    monchi.push(...qui.rotti.map((r) => `${nome}: ${r}`));
    for (const [modulo, nomi] of qui.moduli) {
      guardati++;
      const mancano = (interi.moduli.get(modulo) || []).filter((k) => !nomi.includes(k));
      if (mancano.length) monchi.push(`${nome}: a ${modulo} mancano ${mancano.slice(0, 5).join(', ')}`);
    }
  }
  assert.ok(guardati > 200, `moduli guardati: ${guardati}`);
  assert.deepEqual(monchi, [], 'carica nella pagina, prima del modulo, il file che lo completa');
});
