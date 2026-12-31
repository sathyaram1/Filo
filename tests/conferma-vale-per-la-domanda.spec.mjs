// #3783 — il sì vale per ciò che la domanda mostrava: un comando gira nella cartella del riquadro anche se intanto il
// terminale si è spostato, «annulla l'ultimo cambio» rimette quello nominato, un clic preme il pulsante della sua domanda.
// Se non si può più, la domanda si rifà.

import { test, expect } from './fixtures/electron.mjs';
import http from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, fillConfirmInput, scrollConfirmToEnd } from './helpers/confirm.mjs';
import { cartellaInCasa, togliCartella } from './helpers/percorsi.mjs';
import { join, basename } from 'node:path';
import { homedir } from 'node:os';
import { mkdirSync, existsSync, rmSync } from 'node:fs';

const manda = (page, messaggio) => page.evaluate((m) => chrome.runtime.sendMessage(m), messaggio);
const comando = (id, c) => ({ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: c }) });
const spostati = (page, dove) => manda(page, { type: 'filo_run_action', action: { type: 'ESEGUI_COMANDO', comando: `cd '${dove}'` } });
const testo = async (page) => (await confirmState(page))?.text || '';

async function apriLaDomanda(page, scritta) {
  const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: scritta }).last();
  await expect.poll(async () => (await page.locator(CONFIRM_HOST).count()) || (await bottone.count()), { timeout: 15_000 }).toBeGreaterThan(0);
  if (!(await page.locator(CONFIRM_HOST).count())) await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
}

test('un comando confermato gira nella cartella mostrata; se è sparita la domanda si rifà con quella di adesso', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  const base = cartellaInCasa('conferma-cartella-');
  const [A, B, C] = ['progetto-a', 'progetto-b', 'progetto-c'].map((n) => join(base, n));
  for (const d of [A, B, C]) mkdirSync(d, { recursive: true });
  try {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [{ text: 'Entro.', toolCalls: [comando('c1', `cd '${A}'`)] }, { text: 'Creo.', toolCalls: [comando('c2', 'mkdir nuova-3783')] }, { text: 'Fatto.' }]);
    await chiedi(page, 'crea la cartella nuova nel progetto a');
    await apriLaDomanda(page, 'mkdir nuova-3783');
    expect(await testo(page)).toContain('progetto-a');
    // Mentre la domanda aspetta il terminale della scheda si sposta.
    await spostati(page, B);
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect.poll(() => existsSync(join(A, 'nuova-3783')), { timeout: 15_000 }).toBe(true);
    expect(existsSync(join(B, 'nuova-3783'))).toBe(false);

    // La cartella mostrata sparisce prima del sì: niente parte, e la domanda nuova dice dove girerebbe adesso.
    await modelloFinto(app, [{ text: 'Entro.', toolCalls: [comando('d1', `cd '${C}'`)] }, { text: 'Creo.', toolCalls: [comando('d2', 'mkdir altra-3783')] }, { text: 'Fatto.' }]);
    await chiedi(page, 'crea la cartella altra nel progetto c');
    await apriLaDomanda(page, 'mkdir altra-3783');
    expect(await testo(page)).toContain('progetto-c');
    await spostati(page, B);
    rmSync(C, { recursive: true });
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect.poll(() => testo(page), { timeout: 10_000 }).toContain('la cartella di prima non c\'è più');
    expect(await testo(page)).toContain('progetto-b');
    await page.screenshot({ path: 'tests/.shots/3783-domanda-rifatta.png' });
    await clickConfirm(page, 'cancel');
    await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
    expect(existsSync(join(B, 'altra-3783'))).toBe(false);
    // Dopo un no il bottone resta, e chiede con la cartella di adesso.
    await apriLaDomanda(page, 'mkdir altra-3783');
    expect(await testo(page)).toContain('progetto-b');
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect.poll(() => existsSync(join(B, 'altra-3783')), { timeout: 15_000 }).toBe(true);

    // Una conversazione riaperta in una scheda nuova, che parte dalla cartella personale.
    const altra = await openTab('filo://newtab/');
    const vista = `~/${basename(base)}/progetto-a`;
    const riaperta = { type: 'ESEGUI_COMANDO', comando: 'mkdir terza-3783', _cwd: vista, _livelloChiesto: 2 };
    expect((await manda(altra, { type: 'filo_confirm_action', action: riaperta, parole: '' })).executed).toBe(true);
    expect(existsSync(join(A, 'terza-3783'))).toBe(true);
    // Se adesso serve la parola «conferma», il solo OK della domanda di prima non basta.
    const cancella = { type: 'ESEGUI_COMANDO', comando: 'rm -rf terza-3783', _cwd: vista, _livelloChiesto: 2 };
    const r = await manda(altra, { type: 'filo_confirm_action', action: cancella, parole: '' });
    expect([r.executed, r.needsConfirm], JSON.stringify(r)).toEqual([false, 3]);
    expect(existsSync(join(A, 'terza-3783'))).toBe(true);
  } finally {
    await ripristina(app);
    togliCartella(base);
    for (const n of ['nuova', 'altra', 'terza']) rmSync(join(homedir(), `${n}-3783`), { recursive: true, force: true });
  }
});

test('«annulla l\'ultimo cambio» rimette quello che la domanda nominava, anche se intanto ne arriva un altro', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const S = () => app.evaluate(async () => { const s = await globalThis.SN_STORAGE.getSettings(); return { tema: s.theme, terminale: !!(s.terminal && s.terminal.enabled) }; });
  const cambia = (settings) => page.evaluate((s) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: s }), settings);
  try {
    await livelloAutonomia(app, 'conservativo');
    await cambia({ terminal: { enabled: true } });
    // Il modello finto scrive anche lui nelle impostazioni: il cambio da annullare viene dopo.
    await modelloFinto(app, [{ text: 'Te lo chiedo.', toolCalls: [{ id: 'a1', name: 'ANNULLA_CAMBIO', arguments: '{}' }] }, { text: 'Aspetto il tuo sì.' }]);
    await cambia({ terminal: { enabled: false } });
    await chiedi(page, 'annulla l\'ultimo cambio');
    await apriLaDomanda(page, 'Rimettere com\'era');
    expect((await testo(page)).toLowerCase()).toContain('terminale');
    await cambia({ theme: 'dark' });
    const stato = await confirmState(page);
    if (stato.hasInput) await fillConfirmInput(page, 'conferma');
    await scrollConfirmToEnd(page);
    await clickConfirm(page, stato.hasInput ? 'danger' : 'ok');
    await expect.poll(async () => (await S()).terminale, { timeout: 10_000 }).toBe(true);
    expect((await S()).tema, 'il cambio arrivato dopo resta').toBe('dark');
  } finally {
    await ripristina(app);
  }
});

test('il sì a «Invia» non compra se intanto Filo ha chiesto di premere «Compra ora», e la chat dice cosa è cambiato; il sì a una domanda vecchia vale ancora', async ({ app }) => {
  test.setTimeout(120_000);
  const ricevuti = [];
  const server = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (d) => { corpo += d; });
    req.on('end', () => {
      if (req.method === 'POST') ricevuti.push(corpo);
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(`<!doctype html><meta charset="utf-8"><title>Cuffie</title><h1>Cuffie Aurora</h1><p>Totale: 49,90 €</p><button id="b">Invia</button>
<script>document.getElementById('b').addEventListener('click', () => fetch('/premuto', { method: 'POST', body: document.getElementById('b').textContent }));</script>`);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/shop`;
  const azione = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
  const domanda = (fine) => modelloFinto(app, [{ toolCalls: [azione('g', 'ELEMENTI_PAGINA', { url })] }, { toolCalls: [azione('c', 'CLICCA', { url, elemento: 1 })] }, { text: fine }]);
  const bottone = (page, t) => page.locator('.dash-bubble-filo .dash-action-btn', { hasText: t });
  const diSi = async (page, t) => {
    await bottone(page, t).click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
    const stato = await confirmState(page);
    if (stato.hasInput) await fillConfirmInput(page, 'conferma');
    await scrollConfirmToEnd(page);
    await clickConfirm(page, stato.hasInput ? 'danger' : 'ok');
  };
  try {
    const page = await home(app);
    await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: false }); }, url);
    await expect.poll(() => app.evaluate(async (_e, u) => (await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'ELEMENTI_PAGINA', url: u }, {})).output?.testo || '', url), { timeout: 15_000 }).toContain('Invia');
    await domanda('Primo.');
    await chiedi(page, 'invia la richiesta');
    await expect(bottone(page, 'Inviare')).toBeVisible({ timeout: 20_000 });
    await app.evaluate(({ BrowserWindow }, u) => {
      const t = BrowserWindow.getAllWindows().flatMap((w) => w._filoTabs?.tabs || []).find((x) => x.view.webContents.getURL() === u);
      return t.view.webContents.executeJavaScript('document.getElementById("b").textContent = "Compra ora"');
    }, url);
    await domanda('Secondo.');
    await chiedi(page, 'e allora?');
    await expect(bottone(page, 'Comprare')).toBeVisible({ timeout: 20_000 });
    await diSi(page, 'Inviare');
    const fermo = bottone(page, 'Non cliccato');
    await expect(fermo, 'il tasto dice cosa c\'era e cosa c\'è').toContainText(/pagina cambiata.*Invia.*Compra ora/, { timeout: 15_000 });
    await fermo.screenshot({ path: 'tests/.shots/3783-non-cliccato.png' });
    await page.screenshot({ path: 'tests/.shots/3783-non-cliccato-pagina.png' });
    expect(ricevuti, 'nessun acquisto parte da un sì a «Invia»').toEqual([]);

    await app.evaluate(() => { globalThis.__ora = Date.now; Date.now = () => globalThis.__ora.call(Date) + 40 * 60 * 1000; });
    await diSi(page, 'Comprare');
    await expect.poll(() => ricevuti, { timeout: 10_000 }).toEqual(['Compra ora']);
  } finally {
    await app.evaluate(() => { if (globalThis.__ora) Date.now = globalThis.__ora; });
    await ripristina(app);
    server.close();
  }
});
