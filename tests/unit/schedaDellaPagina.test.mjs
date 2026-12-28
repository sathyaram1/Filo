// #3254 — la scheda di una pagina si trova anche mentre è in giudizio, da un punto solo: chi unisce a mano i due elenchi
// lascia indietro il prossimo, e in incognito una scheda non trovata legge e scrive i dati della navigazione normale.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { schede, schedaIn, trova } = require('../../src/main/schedaDellaPagina.js');
const MAIN = fileURLToPath(new URL('../../src/main/', import.meta.url));

const scheda = (id) => ({ id, view: { webContents: { id } } });

test('trova la scheda in vista e quella nascosta, nella finestra che la tiene', () => {
  const vista = scheda(1); const nascosta = scheda(2);
  const chiusa = { id: 3, get view() { throw new Error('distrutta'); } };
  const tm = { tabs: [chiusa, vista], inGiudizio: [nascosta] };
  const finestre = [{}, { _filoTabs: { tabs: [scheda(9)] } }, { _filoTabs: tm }];
  assert.deepEqual(schede(tm), [chiusa, vista, nascosta]);
  assert.equal(schedaIn(tm, nascosta.view.webContents), nascosta);
  assert.deepEqual(trova(nascosta.view.webContents, finestre), { win: finestre[2], tm, tab: nascosta });
  assert.equal(trova(vista.view.webContents, finestre).tab, vista);
  assert.equal(trova({ id: 2 }, finestre), null, 'conta la pagina, non il suo numero');
  assert.equal(trova(null, finestre), null);
});

test('i due elenchi li unisce solo schedaDellaPagina.js', () => {
  const fuori = [];
  for (const f of readdirSync(MAIN, { recursive: true }).map(String)) {
    if (!f.endsWith('.js') || path.basename(f) === 'schedaDellaPagina.js') continue;
    readFileSync(path.join(MAIN, f), 'utf8').split('\n').forEach((riga, i) => {
      if (/\binGiudizio\b[^;]*\.\.\.[^;]*\btabs\b|\.\.\.[^;]*\btabs\b[^;]*\binGiudizio\b|\btabs\.concat\([^;]*inGiudizio/.test(riga)) fuori.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(fuori, []);
});

// Chi deve riconoscere anche una scheda che nessuno vede ancora: senza, la confonderebbe con una pagina di nessuno.
const DA_LI = ['mittente.js', 'ipc.js', 'tabs.js', 'tabs/cornice.js', 'tabs/tabRestaConnesso.js', 'tabs/finestreDellaPagina.js',
  'services/handlers/contatori.js', 'services/downloads.js'];

test('messaggi, cookie, «Resta connesso», chiusura e scaricamenti riconoscono anche la scheda nascosta', () => {
  for (const f of DA_LI) assert.match(readFileSync(path.join(MAIN, f), 'utf8'), /require\('[./]*schedaDellaPagina'\)/, f);
});
