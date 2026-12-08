// #2373.1 — gli schermi e le finestre da offrire (src/main/services/fontiSchermo.js): un elenco solo per la registrazione
// e per i siti che chiedono lo schermo, e la regola di quando sceglie il selettore del sistema. La strada vera:
// tests/registra-schermo.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const F = require('../../src/main/services/fontiSchermo.js');

const img = (vuota = false) => ({ isEmpty: () => vuota, toDataURL: () => 'data:image/png;base64,AA' });
function finto(fonti) {
  const chiamate = [];
  return {
    chiamate,
    getSources: async (o) => { chiamate.push(o.types); return fonti.filter((f) => o.types.some((t) => f.id.startsWith(`${t}:`))); },
  };
}

test('chi sceglie: macOS 15 il suo selettore, Linux su Wayland il selettore del sistema, il resto l\'elenco di Filo', () => {
  const wayland = { XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0' };
  assert.equal(F.selettore({ piattaforma: 'darwin', versione: '24.0.0', env: {} }), 'mac');
  assert.equal(F.selettore({ piattaforma: 'darwin', versione: '23.6.0', env: {} }), '');
  assert.equal(F.selettore({ piattaforma: 'linux', env: wayland }), 'wayland');
  assert.equal(F.selettore({ piattaforma: 'linux', env: { XDG_SESSION_TYPE: 'x11', DISPLAY: ':0' } }), '');
  assert.equal(F.selettore({ piattaforma: 'win32', env: wayland }), '');
});

test('l\'elenco: schermi chiesti a parte dalle finestre, coi nomi di Filo, senza le finestre da tenere fuori', async () => {
  const dc = finto([
    { id: 'screen:1:0', name: 'Entire screen', thumbnail: img() },
    { id: 'screen:2:0', name: 'Screen 2', thumbnail: img(true) },
    { id: 'window:10:0', name: 'Editor', thumbnail: img() },
    { id: 'window:11:0', name: '   ', thumbnail: img() },
    { id: 'window:12:0', name: 'Filo', thumbnail: img() },
  ]);
  const { schermi, finestre } = await F.elenca({ anteprima: { width: 10, height: 10 }, proprie: new Set(['window:12:0']), capturer: dc });
  assert.deepEqual(dc.chiamate.sort(), [['screen'], ['window']]);
  assert.deepEqual(schermi.map((s) => [s.nome, s.tipo, !!s.anteprima]), [['Schermo 1', 'schermo', true], ['Schermo 2', 'schermo', false]]);
  assert.deepEqual(finestre.map((f) => [f.id, f.nome, f.tipo]), [['window:10:0', 'Editor', 'finestra']]);
  const uno = await F.elenca({ capturer: finto([{ id: 'screen:1:0', name: 'x' }]) });
  assert.equal(uno.schermi[0].nome, 'Schermo intero');
});

test('su Wayland una richiesta sola apre il selettore e torna con la scelta; chiuso senza scegliere è null', async () => {
  const dc = finto([{ id: 'screen:7:0', name: 'Scelto' }]);
  const f = await F.dalSelettore({ capturer: dc });
  assert.equal(f.id, 'screen:7:0');
  assert.deepEqual(dc.chiamate, [['screen', 'window']]);
  assert.equal(await F.dalSelettore({ capturer: finto([]) }), null);
  assert.equal(await F.dalSelettore({ capturer: { getSources: async () => { throw new Error('x'); } } }), null);
});

test('la registrazione e i siti non costruiscono un elenco loro: lo chiedono qui', () => {
  for (const f of ['../../src/main/registrazione.js', '../../src/main/services/permessiPagine.js']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /startsWith\('(window|screen):'\)/, `${f} costruisce l'elenco da sé`);
    assert.doesNotMatch(src, /'Schermo intero'|Schermo \$\{/, `${f} dà i nomi da sé`);
    assert.match(src, /fontiSchermo/);
  }
  // Il selettore della registrazione e quello dei siti seguono la regola comune, Wayland compreso (#2968).
  for (const f of ['../../src/main/registrazione.js', '../../src/main/services/permessiPagine.js']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /os\.release\(|sessioneWayland/, `${f} decide da sé chi sceglie`);
    assert.match(src, /selettore(\(\))? === 'wayland'/, `${f} non guarda Wayland`);
  }
});
