// Diagnosi temporanea #1724: si toglie prima della consegna.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from './fixtures/electron.mjs';
import { batti } from './helpers/tastiera.mjs';

const EDITORI = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'editori');
const pagina = (nome, avvio) => `<!doctype html><meta charset="utf-8">
<body style="padding:20px;font:22px sans-serif" lang="it"><div style="width:700px"><div id="m"></div></div>
<script>${fs.readFileSync(path.join(EDITORI, `${nome}.js`), 'utf8')}</script><script>${avvio}(document.getElementById('m'));
window.__log = [];
for (const t of ['keydown', 'beforeinput', 'textInput', 'input']) document.addEventListener(t, (e) => {
  const r = { t, it: e.inputType, d: e.data ?? e.key, tr: e.isTrusted };
  window.__log.push(r);
  setTimeout(() => { r.prev = e.defaultPrevented; }, 0);
}, true);
</script></body>`;

const CASI = [
  { nome: 'Slate', file: 'slate', avvio: 'avviaSL', campo: '#m [contenteditable="true"]', modello: 'slText' },
  { nome: 'Draft', file: 'draft', avvio: 'avviaDR', campo: '#m [contenteditable="true"]', modello: 'drText' },
  { nome: 'CK', file: 'ckeditor', avvio: 'avviaCK', campo: '.ck-editor__editable', modello: 'ckText' },
];

for (const c of CASI) {
  test(`diagnosi ${c.nome}`, async ({ app, openTab, testServer }) => {
    await app.evaluate(async () => {
      await globalThis.SN_STORAGE.updateSettings({ featureFlags: { spellcheck: false } });
    });
    const page = await testServer.openReady(openTab, pagina(c.file, c.avvio), { pubblico: true });
    await page.locator(c.campo).click();
    await batti(page, 'ab perchè ');
    await page.waitForTimeout(200);
    const log1 = await page.evaluate(() => JSON.stringify(window.__log.filter((r) => r.t !== 'keydown' || 1)));
    console.log(c.nome, 'BATTUTA', log1);
    // execCommand su una selezione: arriva al modello?
    const esito = await page.evaluate(async ({ campo, modello }) => {
      window.__log = [];
      const el = document.querySelector(campo);
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let n; let t = null;
      while ((n = w.nextNode())) if (n.nodeValue.includes('ab')) { t = n; break; }
      const r = document.createRange();
      r.setStart(t, t.nodeValue.indexOf('ab')); r.setEnd(t, t.nodeValue.indexOf('ab') + 2);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      const ok = document.execCommand('insertText', false, 'XY');
      const subito = { dom: el.textContent, mod: window[modello]() };
      await new Promise((res) => setTimeout(res, 50));
      return { ok, subito, dopo: { dom: el.textContent, mod: window[modello]() }, log: window.__log };
    }, c);
    console.log(c.nome, 'EXEC', JSON.stringify(esito));
    // beforeinput sintetico con il range
    const esito2 = await page.evaluate(async ({ campo, modello }) => {
      window.__log = [];
      const el = document.querySelector(campo);
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let n; let t = null;
      while ((n = w.nextNode())) if (n.nodeValue.includes('perch')) { t = n; break; }
      const i = t.nodeValue.indexOf('perch');
      const r = document.createRange();
      r.setStart(t, i); r.setEnd(t, i + 6);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      const sr = new StaticRange({ startContainer: t, startOffset: i, endContainer: t, endOffset: i + 6 });
      const ev = new InputEvent('beforeinput', { inputType: 'insertReplacementText', data: 'perché', bubbles: true, cancelable: true, composed: true, targetRanges: [sr] });
      const nonPrev = el.dispatchEvent(ev);
      const subito = { dom: el.textContent, mod: window[modello]() };
      await new Promise((res) => setTimeout(res, 50));
      return { prevented: !nonPrev, subito, dopo: { dom: el.textContent, mod: window[modello]() }, sel: getSelection().toString(), log: window.__log };
    }, c);
    console.log(c.nome, 'BEFOREINPUT', JSON.stringify(esito2));
  });
}
