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

test('schermi e finestre tornati vuoti si richiedono, come per Filo che guarda (#778.4)', async () => {
  let vuoteSchermo = 2;
  const chiamate = [];
  const dc = {
    getSources: async (o) => {
      chiamate.push(o.types.join('+'));
      if (o.types[0] === 'screen') return vuoteSchermo-- > 0 ? [] : [{ id: 'screen:1:0', name: 'x' }];
      return [];
    },
  };
  const { schermi, finestre } = await F.elenca({ capturer: dc });
  assert.deepEqual(schermi.map((s) => s.nome), ['Schermo intero']);
  assert.deepEqual(finestre, []);
  assert.equal(chiamate.filter((c) => c === 'screen').length, 1 + F.RIPROVE);
  assert.equal(chiamate.filter((c) => c === 'window').length, 1 + F.RIPROVE);
  assert.ok(chiamate.every((c) => !c.includes('+')), 'mai insieme');
  // Il sistema della segnalazione: la prima richiesta delle finestre a vuoto, la seconda con le finestre.
  let finestreChieste = 0;
  const unaSuDue = {
    getSources: async (o) => {
      if (o.types[0] === 'screen') return [{ id: 'screen:1:0', name: 'x' }];
      finestreChieste += 1;
      return finestreChieste === 1 ? [] : [{ id: 'window:10:0', name: 'Errore - Programma di prova' }, { id: 'window:12:0', name: 'Filo' }];
    },
  };
  const ritrovate = await F.elenca({ capturer: unaSuDue, proprie: new Set(['window:12:0']) });
  assert.deepEqual(ritrovate.finestre.map((f) => f.nome), ['Errore - Programma di prova']);
  assert.equal(finestreChieste, 2, 'trovate, non si chiede più');
  // Un sistema che non risponde lascia l'elenco vuoto, senza errori.
  const rotto = await F.elenca({ capturer: { getSources: async () => { throw new Error('x'); } } });
  assert.deepEqual([rotto.schermi, rotto.finestre], [[], []]);
});

test('perTipo: una richiesta per tipo, riprova le risposte vuote con la pausa e tiene solo il suo tipo', async () => {
  const viste = [];
  let n = 0;
  const prendi = async (tipi) => { viste.push(tipi); n += 1; return n < 3 ? [{ id: 'window:1:0' }] : [{ id: 'screen:1:0' }, { id: 'window:2:0' }]; };
  const t0 = Date.now();
  const l = await F.perTipo('screen', prendi);
  assert.deepEqual(l.map((f) => f.id), ['screen:1:0']);
  assert.deepEqual(viste, [['screen'], ['screen'], ['screen']]);
  assert.ok(Date.now() - t0 >= 2 * F.PAUSA - 20);
  assert.deepEqual(await F.perTipo('window', async () => [], { volte: 1 }), []);
});

test('Filo che guarda lo schermo chiede schermi e finestre con le stesse regole: nessuno le riscrive da sé', () => {
  const dir = new URL('../../src/main/', import.meta.url);
  const schermo = readFileSync(new URL('services/schermo.js', dir), 'utf8');
  assert.match(schermo, /Fonti\.perTipo\(/);
  assert.match(schermo, /Fonti\.dalSelettore\(/);
  assert.doesNotMatch(schermo, /setTimeout\(ok, PAUSA|RIPROVE_FONTI|function sessioneWayland/);
  // Schermi e finestre in una richiesta sola: solo il selettore di Wayland, qui.
  for (const f of ['services/schermo.js', 'registrazione.js', 'services/permessiPagine.js']) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    assert.doesNotMatch(src, /\[\s*'(screen|window)'\s*,\s*'(screen|window)'\s*\]/, `${f} chiede schermi e finestre insieme`);
  }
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
