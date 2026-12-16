// #1509: un avviso di Filo che non riguarda la pagina davanti va nella barra della finestra, mai nel documento di un
// sito, che lo leggerebbe. Alle pagine va solo quello che riguarda la pagina (il tetto delle automatiche, spingiAllaScheda).
// Il giro con la finestra: tests/avvisi-di-filo-nella-barra.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const radice = fileURLToPath(new URL('../../', import.meta.url));

function sorgenti(dir) {
  const out = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...sorgenti(p));
    else if (n.endsWith('.js')) out.push(p);
  }
  return out;
}

test('nel main nessun avviso SHOW_TOAST parte verso tutte le schede', () => {
  const trovati = [];
  for (const f of sorgenti(join(radice, 'src/main'))) {
    const testo = readFileSync(f, 'utf8');
    for (const m of testo.matchAll(/broadcastToTabs\(([^;]{0,300})/g)) {
      if (/SHOW_TOAST/.test(m[1])) trovati.push(relative(radice, f));
    }
    // Chi passa una spinta a una coda o al limite della settimana non la manda a tutte le schede.
    if (/(?:manda|mandaAvviso):\s*\(m\)\s*=>\s*broadcastToTabs/.test(testo)) trovati.push(relative(radice, f));
  }
  assert.deepEqual(trovati, []);
  const eff = readFileSync(join(radice, 'src/main/services/impostazioniEffettive.js'), 'utf8');
  assert.match(eff, /manda: \(m\) => avvisoDiFilo\(m, \{ soloDavanti: true \}\)/);
  const wallet = readFileSync(join(radice, 'src/main/services/handlers/wallet.js'), 'utf8');
  assert.match(wallet, /mandaAvviso: \(m\) => avvisoDiFilo\(m\)/);
});

// Una finestra finta di Filo: registra gli shell:toast che riceve.
function finestra(nome, ricevuti, stato) {
  return {
    nome, _filoTabs: {}, isDestroyed: () => false, isFocused: () => stato.davanti === nome,
    webContents: { isDestroyed: () => false, isLoading: () => false, send: (canale, dati) => ricevuti.push({ nome, canale, dati }) },
  };
}

function conElectron(finestre, fn) {
  const chiave = require.resolve('electron');
  const prima = require.cache[chiave];
  require.cache[chiave] = { id: chiave, filename: chiave, loaded: true, exports: {
    BrowserWindow: { getAllWindows: () => finestre },
  } };
  const percorso = require.resolve('../../src/main/services/avvisoFinestra.js');
  delete require.cache[percorso];
  try { return fn(require(percorso)); } finally {
    if (prima) require.cache[chiave] = prima; else delete require.cache[chiave];
  }
}

test('avvisoDiFilo: alla finestra davanti, coi tasti di rimedio e Segnala; nessuna davanti: tutte, o nessuna per la coda', () => {
  require('../../src/shared/chatErrors.js');
  const ricevuti = [];
  const stato = { davanti: 'b' };
  const a = finestra('a', ricevuti, stato);
  const b = finestra('b', ricevuti, stato);
  conElectron([a, b], ({ avvisoDiFilo }) => {
    assert.equal(avvisoDiFilo({ text: 'Crediti finiti', duration: 8000, rimedio: { keyRefused: true }, segnala: 'testo pronto' }), true);
  });
  assert.equal(ricevuti.length, 1);
  assert.equal(ricevuti[0].nome, 'b');
  assert.equal(ricevuti[0].canale, 'shell:toast');
  assert.equal(ricevuti[0].dati.text, 'Crediti finiti');
  const azioni = ricevuti[0].dati.opts.actions;
  assert.equal(azioni[0].apriFilo, globalThis.SN_CHAT_ERRORS.rimedioPagina({ keyRefused: true }).url);
  assert.equal(azioni[1].segnala, 'testo pronto');
  assert.ok(ricevuti[0].dati.opts.durationSec >= 15, 'con un tasto resta il tempo di sceglierlo');

  ricevuti.length = 0;
  stato.davanti = null;
  conElectron([a, b], ({ avvisoDiFilo }) => {
    assert.equal(avvisoDiFilo({ text: 'Il modello scelto non c’è più' }), true);
    assert.deepEqual(ricevuti.map((r) => r.nome), ['a', 'b'], 'nessuna davanti: tutte');
    ricevuti.length = 0;
    assert.equal(avvisoDiFilo({ text: 'Fuori politica' }, { soloDavanti: true }), false);
    assert.equal(ricevuti.length, 0, 'la coda aspetta il ritorno su Filo');
    assert.equal(avvisoDiFilo({ text: '   ' }), false);
  });
});
