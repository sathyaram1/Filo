// Esplorazione: editor veri (Quill, Lexical, ProseMirror, Draft.js, Slate). Si cancella prima della consegna.
import { readFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { quanti, ricarica } from './aiuti.mjs';

const BUNDLE = readFileSync(process.env.EDITORI_JS, 'utf8');

const pagina = (src, tipo, extra = '', ombra = false) => `<!doctype html><html><head><title>Chat</title></head><body style="margin:0;padding:24px;font-family:sans-serif">
<div id="ed" style="width:420px;min-height:60px;border:1px solid #999"></div>${extra}
<script src="${src}"></script><script>
const casa = document.getElementById('ed');
let dove = casa;
if (${ombra}) { const r = casa.attachShadow({ mode: 'open' }); dove = document.createElement('div'); r.appendChild(dove); }
monta(${JSON.stringify(tipo)}, dove);</script></body></html>`;

const ED = '#ed [contenteditable="true"], #ed[contenteditable="true"]';
const modello = (page) => page.evaluate(() => String(window.__modello).replace(/\n+/g, '\n'));

test.describe.configure({ mode: 'parallel' });

for (const tipo of ['quill', 'lexical', 'lexical-rich', 'prosemirror', 'draft', 'slate']) {
  test(`${tipo}: diecimila caratteri a pezzi, l'utente continua`, async ({ app, openTab, testServer }) => {
    const src = testServer.asset(BUNDLE, 'text/javascript');
    const page = await testServer.openReady(openTab, pagina(src, tipo));
    await page.locator(ED).first().click();
    const lungo = 'Ciao 😀 <b>no</b> & "virgolette" '.repeat(100).trim();
    for (let i = 0; i < 3; i++) {
      await page.keyboard.insertText(lungo);
      await page.keyboard.press('Enter');
    }
    await page.keyboard.type('ultima riga');
    const atteso = `${lungo}\n${lungo}\n${lungo}\nultima riga`;
    await expect.poll(() => modello(page)).toBe(atteso);
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    await ricarica(page);
    await expect.poll(() => modello(page), { timeout: 10000 }).toBe(atteso);
    await page.waitForTimeout(2500);
    expect(await modello(page)).toBe(atteso);
    await page.locator(ED).first().click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' ok');
    await expect.poll(() => modello(page)).toBe(`${atteso} ok`);
  });

  test(`${tipo}: bozza tardi toglie quella di Filo`, async ({ app, openTab, testServer }) => {
    const src = testServer.asset(BUNDLE, 'text/javascript');
    const extra = `<script>window.addEventListener('load', () => { const b = localStorage.getItem('bozza'); if (b) setTimeout(() => window.bozza(b), 5000); });</script>`;
    const page = await testServer.openReady(openTab, pagina(src, tipo, extra));
    await page.locator(ED).first().click();
    await page.keyboard.type('testo di Filo');
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    await page.evaluate(() => localStorage.setItem('bozza', 'bozza del sito'));
    await ricarica(page);
    await expect.poll(() => modello(page), { timeout: 4800 }).toBe('testo di Filo');
    await expect.poll(() => modello(page), { timeout: 8000 }).toBe('bozza del sito');
    await page.waitForTimeout(2000);
    expect(await modello(page)).toBe('bozza del sito');
  });

  test(`${tipo}: solo incollato, torna`, async ({ app, openTab, testServer }) => {
    const src = testServer.asset(BUNDLE, 'text/javascript');
    const page = await testServer.openReady(openTab, pagina(src, tipo));
    await app.evaluate(({ clipboard }) => clipboard.writeText('un paragrafo incollato da un altro documento'));
    await page.locator(ED).first().click();
    await page.keyboard.press('Control+v');
    await expect.poll(() => modello(page)).toBe('un paragrafo incollato da un altro documento');
    await expect.poll(() => quanti(app), { timeout: 6000 }).toBe(1);
  });

  test(`${tipo}: in un riquadro incorporato, senza cliccarci`, async ({ app, openTab, testServer }) => {
    const src = testServer.asset(BUNDLE, 'text/javascript');
    const dentro = testServer.html(pagina(src, tipo)).replace('127.0.0.1', 'localhost');
    const page = await testServer.openReady(openTab, `<!doctype html><body><p>Articolo</p><iframe id="f" src="${dentro}" style="width:600px;height:200px"></iframe></body>`);
    const f = page.frameLocator('#f');
    await f.locator(ED).first().click();
    await page.keyboard.type('commento nel riquadro');
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    await ricarica(page);
    const m = () => f.locator('body').evaluate(() => String(window.__modello).replace(/\n+/g, '\n'));
    await expect.poll(m, { timeout: 10000 }).toBe('commento nel riquadro');
    await page.waitForTimeout(1500);
    expect(await m()).toBe('commento nel riquadro');
  });

  test(`${tipo}: dentro un componente (ombra), torna`, async ({ app, openTab, testServer }) => {
    test.skip(tipo === 'draft' || tipo === 'slate' || tipo === 'quill');
    const src = testServer.asset(BUNDLE, 'text/javascript');
    const page = await testServer.openReady(openTab, pagina(src, tipo, '', true));
    await page.locator(ED).first().click();
    await page.keyboard.type('risposta nel componente');
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    await ricarica(page);
    await expect.poll(() => modello(page), { timeout: 10000 }).toBe('risposta nel componente');
    await page.waitForTimeout(2500);
    expect(await modello(page)).toBe('risposta nel componente');
  });
}
