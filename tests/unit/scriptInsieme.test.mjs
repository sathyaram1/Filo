// Gli script di una pagina di Filo uniti in un file solo si comportano come i tag uno per uno.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const Insieme = require('../../src/main/scriptInsieme.js');
const Diretti = require('../../src/main/fileDiretti.js');

const scriptDi = (html) => [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);

function pronta(pagina, come) {
  const { url, file } = pagina;
  return Diretti.unisci(Diretti.incorpora(Diretti.riscrivi(readFileSync(file, 'utf8'), url), url).html, url, come);
}

test('ogni pagina di Filo chiede gli stessi file, nello stesso ordine, dentro i file uniti', () => {
  const dove = cartellaTemporanea('insieme-');
  let uniti = 0;
  try {
    for (const p of Diretti.pagine()) {
      const prima = scriptDi(Diretti.incorpora(Diretti.riscrivi(readFileSync(p.file, 'utf8'), p.url), p.url).html);
      const gruppi = new Map();
      const dopo = scriptDi(pronta(p, { trova: (f) => { const n = Insieme.componi(f, dove); gruppi.set(n, f); return n; } }));
      const sciolti = dopo.flatMap((s) => {
        const n = s.startsWith('filo-file://insieme/') && s.split('/').pop();
        if (!n) return [s];
        uniti += 1;
        assert.ok(existsSync(join(dove, n)));
        return gruppi.get(n);
      });
      assert.equal(sciolti.length, prima.length, p.url);
      sciolti.forEach((s, i) => assert.equal(s.split(/[\\/]/).pop(), prima[i].split('/').pop(), p.url));
    }
    assert.ok(uniti >= 8, `file uniti: ${uniti}`);
  } finally { togliCartella(dove); }
});

test('una pagina con una regola sua ammette solo i suoi file uniti', () => {
  const html = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; img-src data:" />\n<script src="shell.js"></script>\n<script src="vuoto.js"></script>';
  const url = 'filo://shell/finta.html';
  const con = Diretti.unisci(Diretti.riscrivi(html, url), url, { trova: () => 'abc.js', siUnisce: () => true });
  assert.match(con, /script-src 'self' filo-file:\/\/shell filo-file:\/\/insieme\/abc\.js; img-src data:/);
});

test('un file che dichiara nomi per quelli dopo resta un tag a sé', () => {
  const casella = require.resolve('../../src/pages/dashboard/dashboard.casella.js');
  assert.equal(Insieme.unibile(casella), false);
  assert.equal(Insieme.unibile(require.resolve('../../src/shared/tasti.js')), true);
});

test('un pezzo che si rompe non ferma gli altri, l\'errore si vede, e lo «strict» di uno non passa al vicino', () => {
  const visti = [];
  const mondo = vm.createContext({ visti, reportError: (e) => visti.push(e.message) });
  mondo.window = mondo;
  vm.runInContext([
    "'use strict';\nvisti.push(this === window, (function () { return this; })());",
    "throw new Error('rotto')",
    'visti.push((function () { return this; })() === window); // in fondo un commento',
  ].map((s, i) => Insieme.avvolto(`f${i}.js`, s)).join(''), mondo);
  assert.deepEqual(visti, [true, undefined, 'rotto', true]);
});

test('si uniscono solo le pagine misurate, e sono pagine vere', () => {
  const tutte = Diretti.pagine();
  for (const h of Diretti.IN_UN_FILE) assert.ok(tutte.some((p) => p.url === `filo://${h}/${h}.html`), `${h} non c'è più`);
  const html = '<script src="filo-file://shared/tasti.js"></script>\n<script src="filo-file://shared/messages.js"></script>';
  assert.equal(Diretti.unisci(html, 'filo://editor/editor.html?doc=1'), html);
});

test('nel pacchetto le file si trovano già pronte, e una che manca torna ai tag di sempre', () => {
  const dove = cartellaTemporanea('insieme-');
  try {
    const n = Diretti.perIlPacchetto(dove);
    const { file, soli } = JSON.parse(readFileSync(join(dove, Insieme.INDICE), 'utf8'));
    assert.equal(Object.keys(file).length, n);
    assert.ok(Object.values(file).every((f) => readdirSync(dove).includes(f)));
    assert.ok(Array.isArray(soli));
    // Il Mac universale lo prepara una volta per processore: le due copie devono coincidere, o non si fondono.
    const prima = readdirSync(dove).sort();
    Diretti.perIlPacchetto(dove);
    assert.deepEqual(readdirSync(dove).sort(), prima);
    const storia = Diretti.pagine().find((p) => p.url === 'filo://history/history.html');
    assert.ok(scriptDi(pronta(storia, { trova: () => null })).length > 5);
  } finally { togliCartella(dove); }
});
