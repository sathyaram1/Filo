// Giro 4 di #3783: il sì resta buono se cambia solo la parte variabile dell'indirizzo; aprire una sezione e altri gesti di
// sola vista non chiedono; il perché di un clic fermato dice per intero cosa c'è adesso.
import { test, expect } from '../../fixtures/electron.mjs';
import http from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, clickConfirm, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

const esegui = (app, a, ctx = {}) => app.evaluate((_e, [x, c]) => globalThis.SN_EXECUTE_FILO_ACTION(x, c), [a, ctx]);
const INNOCUE = ['Anteprima', 'Più informazioni', 'Maggiori informazioni', 'Informazioni sul venditore', 'Menu principale', 'Apri ricerca',
  'Chiudi ricerca', 'Chiudi carrello', 'Diapositiva successiva', 'Ultima pagina', 'Avvia video', 'Salta al contenuto', 'Tema scuro', 'Cambia lingua',
  'English', 'Specifiche'];

async function sito(app, corpo) {
  const ricevuti = [];
  const server = http.createServer((req, res) => {
    let c = '';
    req.on('data', (d) => { c += d; });
    req.on('end', () => {
      if (req.method === 'POST') ricevuti.push(c);
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(`<!doctype html><meta charset="utf-8"><title>Sito</title><h1>Sito di prova</h1>${corpo}
<script>for (const b of document.querySelectorAll('button')) b.addEventListener('click', () => fetch('/p', { method: 'POST', body: b.textContent }));</script>`);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/pagina`;
  await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: false }); }, url);
  await expect.poll(async () => (await esegui(app, { type: 'ELEMENTI_PAGINA', url })).output?.testo || '', { timeout: 15_000 }).toContain('Sito di prova');
  const js = (x) => app.evaluate(({ BrowserWindow }, [u, c]) => BrowserWindow.getAllWindows().flatMap((w) => w._filoTabs?.tabs || [])
    .find((t) => t.view.webContents.getURL().startsWith(u)).view.webContents.executeJavaScript(c), [url, x]);
  return { url, ricevuti, js, chiudi: () => server.close() };
}

test('r1 il sì vale ancora se la pagina cambia solo la parte variabile dell\'indirizzo', async ({ app }) => {
  await home(app);
  const s = await sito(app, '<button>Zustimmen</button>');
  try {
    const azione = { type: 'CLICCA', url: s.url, elemento: 1 };
    expect((await esegui(app, azione)).needsConfirm).toBeTruthy();
    await s.js('history.replaceState(0, "", "?vista=2")');
    const r = await esegui(app, azione, { confirmed: true });
    expect(r.executed, JSON.stringify(r.output)).toBe(true);
    await expect.poll(() => s.ricevuti).toEqual(['Zustimmen']);
  } finally { s.chiudi(); }
});

test('r2 aprire una sezione con «Attiva/disattiva …» non chiede niente', async ({ app }) => {
  await home(app);
  const s = await sito(app, '<button aria-expanded="false">Attiva/disattiva la sottosezione Storia</button>');
  try {
    const r = await esegui(app, { type: 'CLICCA', url: s.url, elemento: 1 });
    expect(r.executed, r.describe).toBe(true);
  } finally { s.chiudi(); }
});

test('r3 le scritte che cambiano solo la vista non chiedono', async ({ app }) => {
  test.setTimeout(90_000);
  await home(app);
  const s = await sito(app, INNOCUE.map((t) => `<button>${t}</button>`).join(''));
  try {
    const chiedono = [];
    for (let i = 0; i < INNOCUE.length; i++) if (!(await esegui(app, { type: 'CLICCA', url: s.url, elemento: i + 1 })).executed) chiedono.push(INNOCUE[i]);
    expect(chiedono).toEqual([]);
  } finally { s.chiudi(); }
});

test('r4 il tasto di un clic fermato dice per intero cosa c\'è adesso', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  const s = await sito(app, '<button>Zustimmen und weiter</button>');
  const az = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
  try {
    await modelloFinto(app, [{ toolCalls: [az('g', 'ELEMENTI_PAGINA', { url: s.url })] }, { toolCalls: [az('c', 'CLICCA', { url: s.url, elemento: 1 })] }, { text: 'Ecco.' }]);
    await chiedi(page, 'vai avanti');
    const b = page.locator('.dash-bubble-filo .dash-action-btn-primary').last();
    await expect(b).toBeVisible({ timeout: 20_000 });
    await s.js('document.querySelector("button").textContent = "Compra ora"');
    await b.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    const fermo = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Non cliccato' });
    await expect(fermo).toBeVisible({ timeout: 10_000 });
    await expect(fermo).toContainText('Compra ora');
    expect(s.ricevuti).toEqual([]);
  } finally { await ripristina(app); s.chiudi(); }
});
