// #2378.4 — la bozza del sito arriva tardi accanto al testo di Filo, in un editor che tiene il testo per conto suo: Filo
// toglie il suo passando dall'editor, e dove l'editor non lo toglie non tocca la pagina. Quello che si vede è sempre
// quello che partirebbe.
import { test, expect } from './fixtures/electron.mjs';
import { finoA, ricarica, scrive, testo } from './helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });

// `prende`: come l'editor accetta una cancellazione. 'tasto' (Lexical, CKEditor, Draft, ProseMirror, Quill) il Backspace,
// col browser fermato; 'richiesta' (Slate) il beforeinput; 'niente' nessuno dei due. Nessuno guarda la pagina.
const pagina = (prende) => `<!doctype html><html><head><meta charset="utf-8"></head><body style="padding:24px"><h2>Il post del giorno sulle torte di mele</h2>
<div id="box" contenteditable="true" role="textbox" aria-label="Scrivi un commento" style="width:420px;min-height:60px;border:1px solid #999"></div>
<script>
  const box = document.getElementById('box'); window.modello = [''];
  function disegna() {
    box.replaceChildren(...modello.map((r) => { const p = document.createElement('p'); if (r) p.textContent = r; else p.append(document.createElement('br')); return p; }));
    if (document.activeElement === box) { getSelection().selectAllChildren(box); getSelection().collapseToEnd(); }
  }
  const riga = (n) => { for (let x = n; x && x !== box; x = x.parentNode) if (x.parentNode === box) return [...box.children].indexOf(x); return -1; };
  function togli() {
    const r = getSelection().rangeCount && getSelection().getRangeAt(0);
    if (!r || r.collapsed) { modello[modello.length - 1] = modello.at(-1).slice(0, -1); disegna(); return; }
    const a = Math.max(0, riga(r.startContainer)); let b = riga(r.endContainer); if (b < 0) b = modello.length - 1;
    modello.splice(a, b - a + 1, modello[a].slice(0, r.startContainer.nodeType === 3 ? r.startOffset : 0) + modello[b].slice(r.endContainer.nodeType === 3 ? r.endOffset : 0));
    disegna();
  }
  const scrivi = (t) => { modello[modello.length - 1] += t; disegna(); };
  box.addEventListener('keydown', (e) => { if (e.key === 'Backspace' && ${prende === 'tasto'}) { e.preventDefault(); togli(); } });
  box.addEventListener('beforeinput', (e) => {
    if (!e.inputType.startsWith('delete')) { e.preventDefault(); scrivi(e.data || ''); } else if (${prende === 'richiesta'}) { e.preventDefault(); togli(); }
  });
  box.addEventListener('paste', (e) => { e.preventDefault(); scrivi(e.clipboardData.getData('text/plain')); });
  disegna();
  const b = localStorage.getItem('bozza');
  if (b) setTimeout(() => { modello.push(b); disegna(); }, 6000);
</script></body></html>`;

const bozzaAccanto = async (prende, atteso, { app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina(prende));
  await scrive(page, app, 'testo di Filo');
  await page.evaluate(() => localStorage.setItem('bozza', 'bozza del sito'));
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 5500 }).toBe('testo di Filo');
  await finoA(page, 9000);
  expect({ visto: await testo(page), partirebbe: await page.evaluate(() => modello.join('\n').trim()) }).toEqual({ visto: atteso, partirebbe: atteso });
};
test('in un editor che cancella col tasto, accanto alla bozza del sito il testo di Filo se ne va anche da quello che partirebbe', async ({ app, openTab, testServer }) => {
  await bozzaAccanto('tasto', 'bozza del sito', { app, openTab, testServer });
});
test('in un editor che cancella a richiesta, accanto alla bozza del sito il testo di Filo se ne va anche da quello che partirebbe', async ({ app, openTab, testServer }) => {
  await bozzaAccanto('richiesta', 'bozza del sito', { app, openTab, testServer });
});
test('in un editor che non lascia cancellare, accanto alla bozza del sito la pagina non si tocca: si vede quello che partirebbe', async ({ app, openTab, testServer }) => {
  await bozzaAccanto('niente', 'testo di Filo\nbozza del sito', { app, openTab, testServer });
});
