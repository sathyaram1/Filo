// Esplorazione: gli editor veri dei siti (Quill, Lexical, ProseMirror, Draft.js, Slate) col testo dei campi.
import { readFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';

const BUNDLE = readFileSync(process.env.EDITORI_JS, 'utf8');

function quanti(app) {
  return app.evaluate(async () => {
    const rq = process.mainModule.require;
    const T = rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js'));
    return (await T.stato()).campi;
  });
}

const pagina = (src, tipo, extra = '') => `<!doctype html><html><head><title>Chat</title></head><body style="margin:0;padding:24px;font-family:sans-serif">
<div id="ed" style="width:420px;min-height:60px;border:1px solid #999"></div><p id="ricevuto"></p>${extra}
<script src="${src}"></script><script>monta(${JSON.stringify(tipo)}, document.getElementById('ed'));</script></body></html>`;

const ED = '#ed [contenteditable="true"], #ed[contenteditable="true"]';
const testoDi = (page) => page.locator(ED).first().evaluate((el) => el.innerText.replace(/\n+/g, '\n').trim());
const modello = (page) => page.evaluate(() => String(window.__modello).replace(/\n+/g, '\n'));

async function ricarica(page) {
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
}

test.describe.configure({ mode: 'parallel' });

test('debug', async ({ openTab, testServer }) => {
  const src = testServer.asset(BUNDLE, 'text/javascript');
  const url = testServer.html(pagina(src, 'quill'));
  const page = await openTab(url);
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => errs.push(m.type() + ' ' + m.text()));
  await page.reload();
  await page.waitForTimeout(2000);
  console.log('DEBUG', JSON.stringify(errs), await page.evaluate(() => [typeof window.monta, document.getElementById('ed').outerHTML.slice(0, 300)]));
});

for (const tipo of ['quill', 'lexical', 'lexical-rich', 'prosemirror', 'draft', 'slate']) {
  test(`${tipo}: torna dopo la ricarica e il sito lo riceve`, async ({ app, openTab, testServer }, info) => {
    const src = testServer.asset(BUNDLE, 'text/javascript');
    const page = await testServer.openReady(openTab, pagina(src, tipo));
    await page.locator(ED).first().click();
    await page.keyboard.type('Ciao Marta, il pacco');
    await page.keyboard.press('Enter');
    await page.keyboard.type('seconda riga');
    await expect.poll(() => modello(page)).toBe('Ciao Marta, il pacco\nseconda riga');
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    await ricarica(page);
    const t0 = Date.now();
    await expect.poll(() => modello(page), { timeout: 10000 }).toBe('Ciao Marta, il pacco\nseconda riga');
    info.annotations.push({ type: 'attesa', description: `${Date.now() - t0} ms` });
    await page.waitForTimeout(2500);
    expect(await modello(page)).toBe('Ciao Marta, il pacco\nseconda riga');
    expect(await testoDi(page)).toBe('Ciao Marta, il pacco\nseconda riga');
    // L'utente aggiunge una parola in fondo: il sito la riceve dopo il testo rimesso.
    await page.locator(ED).first().click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' ok');
    await expect.poll(() => modello(page)).toBe('Ciao Marta, il pacco\nseconda riga ok');
  });

  test(`${tipo}: testo lungo con faccine e HTML torna intero`, async ({ app, openTab, testServer }) => {
    const src = testServer.asset(BUNDLE, 'text/javascript');
    const page = await testServer.openReady(openTab, pagina(src, tipo));
    const lungo = 'Ciao 😀 <b>no</b> & "virgolette" '.repeat(120).trim();
    await page.locator(ED).first().click();
    await page.keyboard.insertText(lungo);
    await page.keyboard.press('Enter');
    await page.keyboard.type('fine 👍');
    const atteso = `${lungo}\nfine 👍`;
    await expect.poll(() => modello(page)).toBe(atteso);
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    await ricarica(page);
    await expect.poll(() => modello(page), { timeout: 10000 }).toBe(atteso);
    await page.waitForTimeout(1500);
    expect(await modello(page)).toBe(atteso);
  });

  test(`${tipo}: la bozza del sito che arriva dopo toglie quella di Filo`, async ({ app, openTab, testServer }) => {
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
    expect(await testoDi(page)).toBe('bozza del sito');
  });

  test(`${tipo}: inviato dal pulsante, il testo lascia il disco`, async ({ app, openTab, testServer }) => {
    const src = testServer.asset(BUNDLE, 'text/javascript');
    const extra = `<button id="invia" onclick="window.svuota()">Invia</button>`;
    const page = await testServer.openReady(openTab, pagina(src, tipo, extra));
    await page.locator(ED).first().click();
    await page.keyboard.type('messaggio da mandare');
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    await ricarica(page);
    await expect.poll(() => modello(page), { timeout: 10000 }).toBe('messaggio da mandare');
    await page.waitForTimeout(500);
    await page.locator('#invia').click();
    await expect.poll(() => modello(page)).toBe('');
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(0);
    await ricarica(page);
    await page.waitForTimeout(4000);
    expect(await modello(page)).toBe('');
  });
}
