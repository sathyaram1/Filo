// #2820.2 — un avviso nato da una scrittura normale o in incognito arriva alle sole pagine di Filo del suo lato, e la
// regola che sceglie le finestre del lato sta in un posto solo: l'elenco «Aperti per dopo» e i documenti dell'Editor
// la chiedono lì.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, sep } from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

let finestre = [];
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { BrowserWindow: { getAllWindows: () => finestre } };
  return origLoad.call(this, request, parent, isMain);
};
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'messages.js'));
const B = require(join(ROOT, 'src', 'main', 'services', 'broadcast.js'));
Module._load = origLoad;

function vista(url) {
  const ricevuti = [];
  return { ricevuti, getURL: () => url, isDestroyed: () => false, send: (canale, m) => ricevuti.push({ canale, m }) };
}
function finestra({ incognito = false, partition } = {}) {
  const home = vista('filo://home/home.html');
  const sito = vista('https://esempio.example/');
  const shell = vista('filo://shell/index.html');
  return {
    home, sito, shell,
    _filoIncognito: incognito,
    _filoTabs: { partition, activeId: 1, tabs: [{ id: 1, view: { webContents: home } }, { id: 2, view: { webContents: sito } }] },
    webContents: shell,
  };
}
const arrivati = (w) => [w.home, w.shell].map((v) => v.ricevuti.map((r) => r.m.type));

test('un avviso del lato normale va alle sole finestre normali, uno dell\'incognito a tutte quelle in incognito', () => {
  const normale = finestra();
  const altraNormale = finestra();
  const privata = finestra({ incognito: true, partition: 'incognito-1' });
  const altraPrivata = finestra({ incognito: true, partition: 'incognito-2' });
  finestre = [normale, privata, altraNormale, altraPrivata];

  B.annunciaAlLato(false, { type: 'NORMALE' });
  B.annunciaAlLato(true, { type: 'PRIVATO' });

  for (const w of [normale, altraNormale]) assert.deepEqual(arrivati(w), [['NORMALE'], ['NORMALE']]);
  for (const w of [privata, altraPrivata]) assert.deepEqual(arrivati(w), [['PRIVATO'], ['PRIVATO']]);
  for (const w of finestre) assert.deepEqual(w.sito.ricevuti, [], 'una pagina di un sito non riceve gli avvisi di Filo');
  assert.ok(normale.home.ricevuti.every((r) => r.canale === 'filo:broadcast'));
});

test('nessuna finestra del lato: l\'avviso non arriva a quelle dell\'altro', () => {
  const normale = finestra();
  finestre = [normale];
  B.annunciaAlLato(true, { type: 'PRIVATO' });
  assert.deepEqual(arrivati(normale), [[], []]);
});

test('la scelta delle finestre di un lato non si riscrive fuori dal punto comune', () => {
  const sorgenti = [];
  const giro = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) giro(p);
      else if (e.name.endsWith('.js')) sorgenti.push(p);
    }
  };
  giro(join(ROOT, 'src', 'main'));
  const copia = /broadcastToFiloPages\(\s*\(\s*(\w+)\s*\)\s*=>\s*\(?\s*!!\s*\1\s*===/;
  const fuori = sorgenti
    .filter((p) => !p.endsWith(`${sep}broadcast.js`) && copia.test(readFileSync(p, 'utf8')))
    .map((p) => relative(ROOT, p));
  assert.deepEqual(fuori, [], 'per un avviso diviso per lato si chiama annunciaAlLato di broadcast.js');
});
