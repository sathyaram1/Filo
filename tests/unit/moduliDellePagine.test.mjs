// Una pagina di Filo non ha `require`: un modulo condiviso che si completa con un altro file lì resta monco se la pagina
// non lo carica, e il guasto si vede solo al primo uso (#3420: la rilettura dell'Editor dopo un rifiuto del modello).
// Qui i moduli condivisi di ogni pagina si caricano davvero, nel suo ordine, com'è lì e con `require`, e si confrontano.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
import { ENTRATA, sorgenteDeiMessaggi } from '../helpers/sorgenteMessaggi.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = join(ROOT, 'src');

const compilati = new Map();
// messages.js arriva alla pagina con le sue parti davanti: le mette il protocollo (messaggiParti.test.mjs).
const comeArriva = (file) => (file === join(ROOT, ENTRATA) ? sorgenteDeiMessaggi() : readFileSync(file, 'utf8'));
function compilato(file) {
  if (!compilati.has(file)) compilati.set(file, new vm.Script(comeArriva(file), { filename: file }));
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
  for (const n of ['MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'CSSStyleSheet', 'CustomEvent', 'Event', 'HTMLElement', 'Element', 'Node']) g[n] = cosaQualunque();
  g.window = g; g.self = g;
  return vm.createContext(g);
}

// I nomi che ogni modulo espone dopo aver caricato quei file, e i file che non si sono caricati.
function caricati(file, { conRequire }) {
  const g = mondo();
  const presi = new Set();
  const rotti = [];
  const carica = (f) => {
    if (presi.has(f)) return;
    presi.add(f);
    if (conRequire) g.require = (id) => { carica(join(dirname(f), id.endsWith('.js') ? id : `${id}.js`)); return {}; };
    compilato(f).runInContext(g);
  };
  for (const f of file) {
    try { carica(f); } catch (e) { rotti.push(`${relative(SRC, f)} non si carica: ${e.message}`); }
  }
  const moduli = new Map(Object.keys(g).filter((n) => n.startsWith('SN_') && g[n] && typeof g[n] === 'object')
    .map((n) => [n, Object.keys(g[n])]));
  return { moduli, rotti };
}

const pagine = readdirSync(SRC, { recursive: true }).map(String).filter((f) => f.endsWith('.html')).map((f) => join(SRC, f));

test('i moduli condivisi che una pagina carica hanno lì tutte le loro funzioni', () => {
  const monchi = [];
  let guardati = 0;
  for (const pagina of pagine) {
    const html = readFileSync(pagina, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const file = [...html.matchAll(/<script\b[^>]*\bsrc="filo:\/\/(?:src\/)?((?:shared|vendor)\/[^"]+\.js)"/g)].map((m) => join(SRC, m[1]));
    const nome = relative(ROOT, pagina);
    const qui = caricati(file, { conRequire: false });
    const interi = caricati(file, { conRequire: true });
    monchi.push(...qui.rotti.map((r) => `${nome}: ${r}`));
    for (const [modulo, nomi] of interi.moduli) {
      guardati++;
      const mancano = nomi.filter((k) => !(qui.moduli.get(modulo) || []).includes(k));
      if (!qui.moduli.has(modulo)) monchi.push(`${nome}: manca ${modulo}`);
      else if (mancano.length) monchi.push(`${nome}: a ${modulo} mancano ${mancano.slice(0, 5).join(', ')}`);
    }
  }
  assert.ok(guardati > 200, `moduli guardati: ${guardati}`);
  assert.deepEqual(monchi, [], 'carica nella pagina, prima del modulo, il file che lo completa');
});
