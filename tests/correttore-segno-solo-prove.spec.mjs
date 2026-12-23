// #1509 — La parola sbagliata del tasto destro non resta scritta sull'html del sito: il segno che gli spec aspettano
// (data-filo-native-word) c'è solo quando il main lo chiede per le prove, e mai da un riquadro di Filo.

import { test, expect } from './fixtures/electron.mjs';
import { nelMondoDiFilo, statoDi, scrivi, paginaDelloStrato } from './helpers/riquadri.mjs';

const SITO = '<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:40px">'
  + '<textarea id="campo" spellcheck="true" style="width:400px;height:80px">ciiao</textarea></body></html>';

const spingi = (app, url, extra) => app.evaluate(({ webContents }, { u, extra: x }) => {
  for (const wc of webContents.getAllWebContents()) {
    try { if (wc.getURL() === u) wc.send('filo:broadcast', { type: '_spell:native', word: 'ciiao', suggestions: ['ciao'], ...x }); } catch (_) {}
  }
}, { u: url, extra });
const segno = (p) => p.evaluate(() => document.documentElement.getAttribute('data-filo-native-word'));

test('i suggerimenti nativi senza il segnale delle prove non lasciano la parola sull’html del sito', async ({ app, openTab, testServer }) => {
  const p = await testServer.openReady(openTab, SITO);
  await spingi(app, p.url(), {});
  await p.waitForTimeout(400);
  expect(await segno(p)).toBeNull();
  // Col segnale (come lo manda il main durante le prove) il segno c'è: la stessa strada, accesa solo lì.
  await spingi(app, p.url(), { segnoPerLeProve: true });
  await expect.poll(() => segno(p)).toBe('ciiao');
});

test('il tasto destro su una parola sbagliata nel campo del feedback: l’html del sito resta senza la parola', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const p = await testServer.openReady(openTab, SITO);
  await nelMondoDiFilo(app, p, () => globalThis.SN_FEEDBACK_UI.open());
  await expect.poll(() => statoDi(app, p, '.sn-fb-text')).not.toBeNull();
  await scrivi(app, p, '.sn-fb-text', 'zibaldonee sbagliatissimo');
  const campo = await statoDi(app, p, '.sn-fb-text');
  const strato = await paginaDelloStrato(app, p);
  await strato.mouse.click(campo.x + 20, campo.y + 12, { button: 'right' });
  await p.waitForTimeout(800);
  expect(await segno(p)).toBeNull();
  expect(await p.evaluate(() => document.documentElement.outerHTML)).not.toContain('zibaldonee');
});
