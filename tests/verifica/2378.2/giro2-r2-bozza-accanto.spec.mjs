// #2378.2, giro 2, r2 — la bozza del sito arriva tardi accanto al testo di Filo: Filo lo toglie anche per il sito, che in
// un editor col suo modello non legge la pagina.
import { test, expect } from '../../fixtures/electron.mjs';
import { ricarica, scrive, testo } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });

// `ridisegna`: come Lexical, a ogni cambio della pagina che non viene dal modello rimette il suo; senza, come Slate, la
// pagina e il modello restano diversi. Tutti e due ascoltano il beforeinput.
const pagina = (ridisegna) => `<!doctype html><html><body style="padding:24px"><h2>Il post del giorno sulle torte di mele</h2>
<div id="box" contenteditable="true" role="textbox" aria-label="Scrivi un commento" style="width:420px;min-height:60px;border:1px solid #999"></div>
<script>
  const box = document.getElementById('box'); window.modello = [''];
  const guarda = new MutationObserver(() => { if (${ridisegna} && [...box.children].map((p) => p.textContent).join('|') !== modello.join('|')) disegna(); });
  function disegna() {
    guarda.disconnect();
    box.replaceChildren(...modello.map((r) => { const p = document.createElement('p'); if (r) p.textContent = r; else p.append(document.createElement('br')); return p; }));
    if (document.activeElement === box) getSelection().selectAllChildren(box), getSelection().collapseToEnd();
    guarda.observe(box, { childList: true, subtree: true, characterData: true });
  }
  const riga = (n) => { for (let x = n; x && x !== box; x = x.parentNode) if (x.parentNode === box) return [...box.children].indexOf(x); return -1; };
  function togli() {
    const r = getSelection().rangeCount && getSelection().getRangeAt(0);
    if (!r || r.collapsed) { modello[modello.length - 1] = modello.at(-1).slice(0, -1); return; }
    const a = Math.max(0, riga(r.startContainer)); let b = riga(r.endContainer); if (b < 0) b = modello.length - 1;
    const capo = modello[a].slice(0, r.startContainer.nodeType === 3 ? r.startOffset : 0);
    const coda = modello[b].slice(r.endContainer.nodeType === 3 ? r.endOffset : 0);
    modello.splice(a, b - a + 1, capo + coda);
  }
  box.addEventListener('beforeinput', (e) => { e.preventDefault(); if (e.inputType.startsWith('delete')) togli(); else modello[modello.length - 1] += e.data || ''; disegna(); });
  box.addEventListener('paste', (e) => { e.preventDefault(); modello[modello.length - 1] += e.clipboardData.getData('text/plain'); disegna(); });
  disegna();
  const b = localStorage.getItem('bozza');
  if (b) setTimeout(() => { modello.push(b); disegna(); }, 6000);
</script></body></html>`;

for (const [come, ridisegna] of [['ridisegna dal suo modello', true], ['tiene il modello e non guarda la pagina', false]]) {
  test(`r2 la bozza arrivata accanto resta sola, in un editor che ${come}`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, pagina(ridisegna));
    await scrive(page, app, 'testo di Filo');
    await page.evaluate(() => localStorage.setItem('bozza', 'bozza del sito'));
    await ricarica(page);
    await expect.poll(() => testo(page), { timeout: 5500 }).toBe('testo di Filo');
    await expect.poll(() => testo(page), { timeout: 5000 }).toContain('bozza del sito');
    await page.waitForTimeout(3000);
    const visto = await testo(page);
    const mandato = await page.evaluate(() => window.modello.join('\n').trim());
    expect({ visto, mandato }).toEqual({ visto: 'bozza del sito', mandato: 'bozza del sito' });
  });
}
