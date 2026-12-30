// #1720: la scala unica di Ctrl+rotella (uno scatto = un passo dei tasti, a ogni livello), la pressione della rotella
// lasciata al sito che il main deve comunque contare, e la durata del riquadro di passaggio. Le strade vere le provano
// tests/zoom-gesti.spec.mjs. Regole: patterns/lo-zoom-lo-tiene-filo-non-la-pagina.md.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'zoomPagina.js'));
require(join(ROOT, 'src', 'shared', 'i18n.js'));
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'preferences.js'));
require(join(ROOT, 'src', 'shared', 'cambi.js'));
const Z = globalThis.SN_ZOOM;
const C = globalThis.SN_CONST;
const P = globalThis.SN_PREF;

test('uno scatto di rotella vale un passo dei tasti a qualunque livello, anche se i px CSS del delta cambiano', () => {
  let rotella = 0;
  let tasti = 0;
  for (let i = 0; i < 5; i++) {
    const f = Math.pow(Z.BASE, rotella);
    // Il delta in px CSS cresce quando la pagina rimpicciolisce: lo scatto (wheelDeltaY) no.
    rotella = Z.livelloDopoRotella(rotella, Z.scattoRotella({ deltaY: 100 / f, wheelDeltaY: -120 }, f));
    tasti = Z.risolvi(tasti, { verso: 'out' }).livello;
    assert.equal(Z.percentuale(rotella), Z.percentuale(tasti));
  }
  assert.equal(Z.percentuale(rotella), 63);
  assert.equal(Z.livelloDopoRotella(0, Z.scattoRotella({ deltaY: -100, wheelDeltaY: 120 }, 1)), Z.PASSO);
  // Due scatti arrivati insieme sono due passi.
  assert.equal(Z.livelloDopoRotella(0, Z.scattoRotella({ deltaY: -200, wheelDeltaY: 240 }, 1)), 2 * Z.PASSO);
});

test('il pizzico resta continuo e misurato sullo schermo, non sui px CSS', () => {
  const a = Z.scattoRotella({ deltaY: 10, wheelDeltaY: 0 }, 1);
  const b = Z.scattoRotella({ deltaY: 20, wheelDeltaY: 0 }, 0.5);
  assert.equal(a, 10);
  assert.equal(b, 10);
  assert.ok(Math.abs(Z.livelloDopoRotella(0, a) + Z.PASSO / 10) < 1e-9);
  assert.equal(Z.livelloDopoRotella(Z.MAX_LIVELLO, -1000), Z.MAX_LIVELLO);
  assert.equal(Z.scattoRotella({}, 1), 0);
});

test('la pressione lasciata a un link resta una pressione della rotella, e nient\'altro passa', () => {
  assert.deepEqual(Z.gestoValido({ tipo: 'medio', lascia: true }), { tipo: 'medio', lascia: true });
  assert.deepEqual(Z.gestoValido({ tipo: 'medio', lascia: 'si' }), { tipo: 'medio' });
  assert.deepEqual(Z.gestoValido({ tipo: 'medio', x: 1 }), { tipo: 'medio' });
});

test('la durata del riquadro: 2 secondi di serie, dentro i limiti, e si cambia a parole', () => {
  assert.deepEqual(C.DEFAULT_SETTINGS.zoomPagina, { riquadroMs: 2000 });
  assert.equal(C.opzioniZoomPagina(undefined).riquadroMs, 2000);
  assert.equal(C.opzioniZoomPagina({ riquadroMs: 100 }).riquadroMs, 500);
  assert.equal(C.opzioniZoomPagina({ riquadroMs: '60000' }).riquadroMs, 10000);
  assert.equal(C.opzioniZoomPagina({ riquadroMs: 'boh' }).riquadroMs, 2000);
  assert.deepEqual(P.buildPreferencePartial('percentuale dello zoom', '4 secondi').partial, { zoomPagina: { riquadroMs: 4000 } });
  assert.deepEqual(P.buildPreferencePartial('riquadro_zoom', '1500 ms').partial, { zoomPagina: { riquadroMs: 1500 } });
  assert.match(P.buildPreferencePartial('riquadro_zoom', '20 secondi').rifiuto, /20\.000 ms.*500 a 10\.000/);
  assert.equal(globalThis.SN_CAMBI.fraseCambio({ chiave: 'zoomPagina.riquadroMs', prima: 2000, dopo: 4000 }),
    'tempo in vista della percentuale dello zoom: 2.000 ms → 4.000 ms');
});

// #1720.1: con la regola cambiata, campo, etichetta, aiuto per la chat e scheda appena aperta la seguono da soli.
test('limiti e durata di partenza del riquadro si leggono dalla regola, non si riscrivono', async () => {
  const vera = C.ZOOM_PAGINA_LIMITI;
  C.ZOOM_PAGINA_LIMITI = { riquadroMs: [300, 20000] };
  try {
    const s = P.setterDellaChiave('riquadro_zoom');
    assert.match(s.aiuto, /^millisecondi 300-20\.000 /);
    assert.deepEqual(P.buildPreferencePartial('riquadro_zoom', '15 secondi').partial, { zoomPagina: { riquadroMs: 15000 } });
  } finally {
    C.ZOOM_PAGINA_LIMITI = vera;
  }
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(join(ROOT, 'src', 'pages', 'preferences', 'preferences.html'), 'utf8');
  assert.doesNotMatch(html.match(/<input[^>]*id="zoomRiquadroDurata"[^>]*>/)[0], /\b(min|max)=/, 'i limiti li mette la pagina dalla regola');
  assert.doesNotMatch(html.match(/<label for="zoomRiquadroDurata"[^>]*>([^<]*)/)[1], /\d/, 'l\'etichetta senza numeri scritti a mano');
  const js = await readFile(join(ROOT, 'src', 'pages', 'preferences', 'preferences-bordi.js'), 'utf8');
  assert.match(js, /SN_CONST\.ZOOM_PAGINA_LIMITI\.riquadroMs/);
  const preload = await readFile(join(ROOT, 'src', 'preload', 'wheel-zoom.js'), 'utf8');
  assert.doesNotMatch(preload, /durataPassaggio\s*=\s*\d/, 'la scheda appena aperta parte dal predefinito della regola');
  assert.match(preload, /SN_CONST\.opzioniZoomPagina\(\)\.riquadroMs/);
});
