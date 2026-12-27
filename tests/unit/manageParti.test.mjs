// Le parti di Gestione uscite da manage.js (#634, #998): automazioni, fasi, fusioni, livelli, modelli e statistiche.
// Tre rotture silenziose possibili, come per la home (dashboardParti.test.mjs): un file che la pagina non carica, o
// carica dopo chi lo usa; un modulo che tocca il DOM mentre si carica; una parte che nessuno inizializza.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'pages', 'manage');
const leggi = (f) => readFileSync(join(DIR, f), 'utf8');

// file → [globale, file che lo inizializza]
const PARTI = {
  'manageAutomazioni.js': ['SN_MANAGE_AUTOMAZIONI', 'manage.js'],
  'manageFasi.js': ['SN_MANAGE_FASI', 'manage.js'],
  'manageFusioni.js': ['SN_MANAGE_FUSIONI', 'manage.js'],
  'manageLivelli.js': ['SN_MANAGE_LIVELLI', 'manage.js'],
  'manageModelli.js': ['SN_MANAGE_MODELLI', 'manage.js'],
  'manageModelliSpesa.js': ['SN_MANAGE_MODELLI_SPESA', 'manageModelli.js'],
  'manageRighe.js': ['SN_MANAGE_RIGHE', 'manage.js'],
  'manageStatistiche.js': ['SN_MANAGE_STATISTICHE', 'manage.js'],
  'manageStatisticheDisegni.js': ['SN_MANAGE_STATISTICHE_DISEGNI', 'manageStatistiche.js'],
};

test('ogni parte è fra gli <script> di Gestione, prima di chi la inizializza', () => {
  const html = leggi('manage.html');
  for (const [f, [, chi]] of Object.entries(PARTI)) {
    const at = html.indexOf(`src="${f}"`);
    assert.ok(at > 0, `${f} non è fra gli <script> di manage.html: il suo globale non esiste e Gestione muore all'avvio`);
    assert.ok(at < html.indexOf(`src="${chi}"`), `${f} è caricato dopo ${chi}, che lo inizializza mentre si carica`);
  }
});

test('una parte si carica senza toccare il DOM e registra solo il suo oggetto con init', () => {
  for (const [f, [globale]] of Object.entries(PARTI)) {
    // Né document né getElementById: se il modulo tocca il DOM mentre si carica, qui esplode.
    const sandbox = {};
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    assert.doesNotThrow(() => vm.runInContext(leggi(f), sandbox, { filename: f }),
      `${f} non si carica senza DOM: al caricamento registra e basta, il DOM lo tocca dentro init()`);
    const nuovi = Object.keys(sandbox).filter((k) => k !== 'window');
    assert.deepEqual(nuovi, [globale], `${f} deve registrare solo ${globale}`);
    assert.equal(typeof sandbox[globale].init, 'function', `${globale} non espone init(pagina)`);
  }
});

test('ogni parte viene inizializzata da chi la carica', () => {
  for (const [f, [globale, chi]] of Object.entries(PARTI)) {
    const n = leggi(chi).split(`window.${globale}.init(`).length - 1;
    assert.equal(n, 1, `${chi} deve chiamare ${globale}.init una volta (trovate ${n}): ${f} senza init non fa niente`);
  }
});
