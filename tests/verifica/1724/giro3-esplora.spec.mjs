// Verifica #1724 giro 3: esplorazione degli editor ricchi (doppio annulla, Maiusc+Invio, editor che rifiuta o ritarda
// la scrittura, correzione dell'Aiuto nel campo, a capo senza tasto).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDelMenu } from '../../helpers/menuContestuale.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const EDITORI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'editori');
const pagina = (nome, avvio) => `<!doctype html><meta charset="utf-8">
<body style="padding:20px;font:22px sans-serif" lang="it"><div style="width:700px"><div id="m"></div></div>
<script>${fs.readFileSync(path.join(EDITORI, `${nome}.js`), 'utf8')}</script><script>${avvio}(document.getElementById('m'));</script></body>`;

async function apri(app, openTab, testServer, html) {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: false, automatica: true },
    });
  });
  const page = await testServer.openReady(openTab, html, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  return page;
}

const FRASE = 'Ciao marco come va, non so perchè ';
const sp = (t) => String(t).replace(/ /g, ' ');
const righe = (t) => sp(t).replace(/\n+/g, '\n');

const CASI = [
  { nome: 'Slate', file: 'slate', avvio: 'avviaSL', campo: '#m [contenteditable="true"]', modello: () => window.slText() },
  { nome: 'Draft.js', file: 'draft', avvio: 'avviaDR', campo: '#m [contenteditable="true"]', modello: () => window.drText() },
  { nome: 'CKEditor 5', file: 'ckeditor', avvio: 'avviaCK', campo: '.ck-editor__editable', modello: () => window.ckText() },
  { nome: 'Quill', file: 'quill', avvio: 'avviaQL', campo: '#m .ql-editor', modello: () => window.qlText() },
  { nome: 'Lexical', file: 'lexical', avvio: 'avviaLX', campo: '#m [contenteditable="true"]', modello: () => window.lxText() },
];

for (const c of CASI) {
  test(`${c.nome}: il secondo annulla toglie solo quello scritto dopo, non rimette la correzione respinta`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const modello = async () => sp(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await batti(page, FRASE);
    await expect.poll(modello).toContain('perché ');
    await page.keyboard.press('Control+z');
    await expect.poll(modello).toContain('perchè ');
    await page.keyboard.type('ok');
    await expect.poll(modello).toContain('perchè ok');
    await page.keyboard.press('Control+z');
    await expect.poll(modello).not.toContain('ok');
    await page.waitForTimeout(800);
    expect(await modello()).toContain('perchè');
  });

  test(`${c.nome}: Maiusc+Invio chiude l'ultima parola della riga`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const modello = async () => righe(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await batti(page, 'Non so perchè');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('ok');
    await expect.poll(modello).toBe('Non so perché\nok');
  });

  test(`${c.nome}: la correzione dell'Aiuto nel campo dice di averla scritta, e la scrive`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const modello = async () => sp(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await page.keyboard.type('Oggi mondo bello');
    await expect.poll(modello).toBe('Oggi mondo bello');
    const r = await nelMondoDelMenu(app, page, `(() => {
      const el = document.querySelector(${JSON.stringify(c.campo)});
      return JSON.stringify(globalThis.SN_SPELLCHECK.sostituisciNelCampo(el, 'mondo', 'gente', 5));
    })()`);
    await expect.poll(modello).toBe('Oggi gente bello');
    expect(JSON.parse(r).fermo, `risposta: ${r}`).toBeFalsy();
  });
}

// Un editor che tiene il suo modello e rifiuta ogni scrittura che non arriva da un tasto, come un editor che ridisegna
// il testo dal modello a ogni `input`.
const RIFIUTA = `<!doctype html><meta charset="utf-8"><body style="padding:20px;font:22px sans-serif" lang="it">
<div id="ce" contenteditable="true" style="width:700px;min-height:120px;border:1px solid #999"></div><script>
const el = document.getElementById('ce'); let modello = ''; let tasto = 0;
el.addEventListener('keydown', () => { tasto = performance.now(); }, true);
el.addEventListener('beforeinput', (e) => { if (!e.isTrusted) e.preventDefault(); });
el.addEventListener('input', () => {
  if (performance.now() - tasto < 40) { modello = el.innerText; return; }
  el.textContent = modello;
  const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
});
window.ceText = () => el.innerText;
</script></body>`;

test('un editor che rifiuta la scrittura: niente correzione, niente lampo', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, RIFIUTA);
  await page.locator('#ce').click();
  await batti(page, FRASE, { delay: 60 });
  await page.waitForTimeout(1500);
  expect(sp(await page.evaluate(() => window.ceText()))).toBe(FRASE.replace(/ $/, ' ').trimEnd() + ' ');
  expect(await segniDi(page, '.sn-spell-lampo').count()).toBe(0);
});

// Un editor che applica la scrittura solo un attimo dopo, ridisegnando dal suo modello.
const RITARDA = `<!doctype html><meta charset="utf-8"><body style="padding:20px;font:22px sans-serif" lang="it">
<div id="ce" contenteditable="true" style="width:700px;min-height:120px;border:1px solid #999"></div><script>
const el = document.getElementById('ce');
el.addEventListener('beforeinput', (e) => {
  if (e.inputType !== 'insertText' && e.inputType !== 'insertReplacementText') return;
  e.preventDefault();
  const s = getSelection(); const r = s.getRangeAt(0);
  const testo = el.textContent; const dove = (n, o) => { const x = document.createRange(); x.selectNodeContents(el); x.setEnd(n, o); return x.toString().length; };
  let a, b;
  const tr = e.getTargetRanges && e.getTargetRanges()[0];
  if (tr) { a = dove(tr.startContainer, tr.startOffset); b = dove(tr.endContainer, tr.endOffset); }
  else { a = dove(r.startContainer, r.startOffset); b = dove(r.endContainer, r.endOffset); }
  const dato = e.data != null ? e.data : (e.dataTransfer && e.dataTransfer.getData('text/plain')) || '';
  setTimeout(() => {
    el.textContent = testo.slice(0, a) + dato + testo.slice(b);
    const n = el.firstChild; const q = document.createRange(); q.setStart(n, a + dato.length); q.collapse(true);
    s.removeAllRanges(); s.addRange(q);
    el.dispatchEvent(new InputEvent('input', { inputType: e.inputType, data: dato, bubbles: true }));
  }, 120);
});
window.ceText = () => el.textContent;
</script></body>`;

test('un editor che scrive un attimo dopo: la correzione dell\'Aiuto non dice che il campo è fermo', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, RITARDA);
  await page.locator('#ce').click();
  await page.keyboard.type('Oggi mondo bello', { delay: 200 });
  await expect.poll(() => page.evaluate(() => window.ceText())).toBe('Oggi mondo bello');
  const r = await nelMondoDelMenu(app, page, `(() => {
    const el = document.getElementById('ce');
    return JSON.stringify(globalThis.SN_SPELLCHECK.sostituisciNelCampo(el, 'mondo', 'gente', 5));
  })()`);
  await expect.poll(() => page.evaluate(() => window.ceText())).toBe('Oggi gente bello');
  expect(JSON.parse(r).fermo, `risposta: ${r}`).toBeFalsy();
});

// Un a capo che arriva senza tasto (dettatura, tastiera che compone): chiude la parola come Invio.
test('a capo senza tasto nel campo modificabile chiude la parola', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, '<!doctype html><meta charset="utf-8"><body style="padding:20px;font:22px sans-serif" lang="it"><div id="ce" contenteditable="true" style="width:700px;min-height:120px;border:1px solid #999"></div></body>');
  await page.locator('#ce').click();
  await batti(page, 'Ho visto marco.');
  await page.keyboard.insertText('\n');
  await page.keyboard.type('ok');
  await expect.poll(async () => righe(await page.evaluate(() => document.getElementById('ce').innerText)).trim()).toBe('Ho visto Marco.\nok');
});
