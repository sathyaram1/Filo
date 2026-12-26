// #3423.1 giro 3 — esplorazione: quanto dura un solo sguardo, e in quale chiamata.
import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync } from 'node:fs';

const leggi = (p) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');
const CODICE = `(() => {
  const m1 = { exports: {} }; ((module, exports, require) => { ${leggi('src/main/services/visibilePagina.js')} })(m1, m1.exports, () => ({}));
  const m2 = { exports: {} }; ((module, exports, require) => { ${leggi('src/preload/qualcosaInVista.js')} })(m2, m2.exports, () => m1.exports);
  const conta = {};
  const orig = { efp: Document.prototype.elementsFromPoint, gcs: window.getComputedStyle, qs: Element.prototype.querySelector, cv: Element.prototype.checkVisibility, gbr: Element.prototype.getBoundingClientRect, gcr: Range.prototype.getClientRects };
  const avvolgi = (o, k, nome) => { const f = o[k]; o[k] = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { const c = conta[nome] ||= [0, 0]; c[0]++; c[1] += performance.now() - t; } }; };
  const nudo = []; for (let i = 0; i < 3; i++) { const t = performance.now(); const v = m2.exports.qualcosaInVista(window); nudo.push([v, Math.round(performance.now() - t)]); }
  avvolgi(Document.prototype, 'elementsFromPoint', 'efp'); avvolgi(window, 'getComputedStyle', 'gcs'); avvolgi(Element.prototype, 'querySelector', 'qs');
  avvolgi(Element.prototype, 'checkVisibility', 'cv'); avvolgi(Element.prototype, 'getBoundingClientRect', 'gbr'); avvolgi(Range.prototype, 'getClientRects', 'gcr');
  const t = performance.now(); m2.exports.qualcosaInVista(window); const tot = Math.round(performance.now() - t);
  Document.prototype.elementsFromPoint = orig.efp; window.getComputedStyle = orig.gcs; Element.prototype.querySelector = orig.qs; Element.prototype.checkVisibility = orig.cv; Element.prototype.getBoundingClientRect = orig.gbr; Range.prototype.getClientRects = orig.gcr;
  return JSON.stringify({ elementi: document.querySelectorAll('*').length, nudo, tot, conta: Object.fromEntries(Object.entries(conta).map(([k, [n, ms]]) => [k, n + ' x, ' + Math.round(ms) + ' ms'])) });
})()`;
const TELO = '<div style="position:fixed;inset:0;background:#fff;z-index:9"></div>';
const RUOTA = '<style>.l{position:fixed;inset:0;background:#fff;z-index:9}.l::after{content:"";position:absolute;left:50%;top:50%;width:40px;height:40px;border:4px solid #333;border-radius:50%}</style><div class="l"></div>';
const righe = (n) => Array.from({ length: n }, (_, i) => `<div class="r"><b>${i}</b> <span>testo della riga</span></div>`).join('');
const schede = (n) => `<main>${Array.from({ length: n }, (_, i) => `<article style="display:inline-block;width:280px;margin:8px;border:1px solid #ddd"><h3>Titolo ${i}</h3><p>Un testo di qualche riga <a href="#">con un collegamento</a> e altro.</p><ul><li>uno</li><li>due</li></ul><button>Compra</button></article>`).join('')}</main>`;
test('un solo sguardo', async ({ openTab, testServer }) => {
  test.setTimeout(400000);
  for (const [nome, html] of [['telo 1000', TELO + righe(1000)], ['telo 5000', TELO + righe(5000)], ['telo 20000', TELO + righe(20000)],
    ['vetrina 200 schede, rotella ::after', RUOTA + schede(200)], ['vetrina 500 schede, rotella ::after', RUOTA + schede(500)]]) {
    const page = await testServer.openReady(openTab, html);
    await page.waitForTimeout(6500);
    console.log('PROFILO', nome, await page.evaluate(CODICE));
  }
  expect(1).toBe(1);
});
