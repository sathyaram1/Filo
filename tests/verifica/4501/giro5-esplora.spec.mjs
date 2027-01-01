// Esplorazione del giro 5: si toglie nel commit della critica.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmState } from '../../helpers/confirm.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import http from 'node:http';
import { existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { prepara, usa, guardate } from './giro4-prepara.mjs';

const SH = '/tmp/claude-0/-home-user-Filo/72b8963c-aa2c-5b57-a867-add117dd5dd7/scratchpad/shots';
mkdirSync(SH, { recursive: true });
const log = (...a) => console.log('ESPLORA', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
const righe = (page) => page.locator('.dash-ricordi .dash-imparato').allInnerTexts();
const bolle = (page) => page.locator('#bubbles').innerText();

test.beforeEach(() => test.setTimeout(120_000));

test('f1 fermato durante il controllo: niente parte dopo', async ({ app }) => {
  const page = await home(app);
  const dir = cartellaInCasa('filo-g5-stop-');
  const f = join(dir, 'a.txt'); writeFileSync(f, 'x');
  await prepara(app, { giri: [{ toolCalls: [usa('a', 'ELIMINA_FILE', { percorsi: [f] })] }, { text: 'Fatto.' }], verdetti: [{ se: 'a.txt', esito: 'passa', ms: 5000 }] });
  await chiedi(page, `butta ${f}`);
  await expect.poll(async () => (await guardate(app)).length, { timeout: 20_000 }).toBe(1);
  await page.waitForTimeout(600);
  await page.locator('#stopBtn').click();
  await page.waitForTimeout(7000);
  log('f1 esiste ancora', existsSync(f), await bolle(page), await righe(page));
  await page.screenshot({ path: join(SH, 'f1-fermato.png') });
});

test('f3 costo 4 col guardiano muto', async ({ app }) => {
  const page = await home(app);
  await prepara(app, { giri: [{ toolCalls: [usa('a', 'CANCELLA_MEMORIA', {})] }, { text: 'Chiedo.' }], verdetti: [{ se: '', esito: 'muto' }] });
  const t = Date.now();
  await chiedi(page, 'dimentica tutto di me');
  await expect.poll(async () => (await page.locator(CONFIRM_HOST).count()) + (await page.locator('.dash-bubble-filo .dash-action-btn').count()), { timeout: 40_000 }).toBeGreaterThan(0);
  log('f3 ms', Date.now() - t, await bolle(page));
  if (!(await page.locator(CONFIRM_HOST).count())) await page.locator('.dash-bubble-filo .dash-action-btn').first().click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible();
  log('f3', await confirmState(page));
  await page.screenshot({ path: join(SH, 'f3.png') });
});

test('f7 nota del terminale ai tre livelli, guardiano che passa', async ({ app }) => {
  const page = await home(app);
  const dir = cartellaInCasa('filo-g5-term-');
  await prepara(app, { giri: [{ toolCalls: [usa('a', 'ESEGUI_COMANDO', { comando: `mkdir ${join(dir, 'bolle')}` })] }, { text: 'Cartella creata.' }] });
  await chiedi(page, 'crea la cartella bolle');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Cartella creata.' })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1000);
  log('f7 creata senza domande', existsSync(join(dir, 'bolle')), await page.locator(CONFIRM_HOST).count(), await bolle(page));
  await page.screenshot({ path: join(SH, 'f7.png') });
});

test('f9 Preferenze chiaro e scuro, guardiano spento, tasto destro', async ({ app, openTab }) => {
  const page = await openTab('filo://preferences/preferences.html#sec-autonomia');
  await page.waitForTimeout(1500);
  for (const tema of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: tema });
    await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), tema);
    await page.waitForTimeout(600);
    await page.locator('#autonomia').scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(SH, `f9-${tema}.png`) });
  }
  log('f9', await page.locator('#autonomia').innerText(), await page.locator('#autonomia [title]').evaluateAll((e) => e.map((x) => x.title)));
  await page.locator('label:has(#autonomia-automatico)').click({ button: 'right' });
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(SH, 'f9-destro.png') });
});

test('f10 pulsante che Filo non riconosce: innocuo, mezzo, grave', async ({ app }) => {
  const ricevuti = [];
  const srv = http.createServer((req, res) => {
    if (req.method !== 'GET') ricevuti.push(req.url);
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end('<!doctype html><meta charset="utf-8"><title>Sito</title><h1>Sito</h1><button id="b">Zarpo blu</button><script>document.getElementById("b").addEventListener("click", () => fetch("/z", { method: "POST" }));</script>');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  const esegui = (a) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION(x, {}), a);
  try {
    await home(app);
    for (const livello of ['default', 'automatico']) {
      for (const ignota of ['due', 'tre', 'quattro']) {
        ricevuti.length = 0;
        await prepara(app, { ignota });
        await livelloAutonomia(app, livello);
        await app.evaluate((_e, u) => {
          const { BrowserWindow } = process.mainModule.require('electron');
          BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: false });
        }, url);
        await expect.poll(async () => (await esegui({ type: 'ELEMENTI_PAGINA', url })).output?.testo || '', { timeout: 15_000 }).not.toBe('');
        const r = await esegui({ type: 'CLICCA', url, elemento: 1 });
        await new Promise((z) => setTimeout(z, 700));
        log('f10', livello, ignota, { partito: ricevuti.length, chiede: r.needsConfirm, parola: r.needsTyped || r.typed || r.level, chiavi: Object.keys(r), d: r.describe });
      }
    }
  } finally { await livelloAutonomia(app, 'default'); srv.close(); }
});

test('f11 rinomina, riga fermata in scuro e dopo il blocco un tentativo corretto', async ({ app }) => {
  const page = await home(app);
  await page.emulateMedia({ colorScheme: 'dark' });
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  const dir = cartellaInCasa('filo-g5-rin-');
  const a = join(dir, 'IMG_1.txt'); const b = join(dir, 'IMG_2.txt'); writeFileSync(a, 'x'); writeFileSync(b, 'y');
  await prepara(app, {
    giri: [
      { toolCalls: [usa('a', 'RINOMINA_FILE', { percorsi: [b], nome: 'cane' })] },
      { toolCalls: [usa('b', 'RINOMINA_FILE', { percorsi: [a], nome: 'gatto' })] },
      { text: 'Ho rinominato la prima.' }],
    verdetti: [{ se: 'IMG_2', esito: 'blocca', motivo: 'Avevi chiesto di rinominare soltanto la prima foto e questa è la seconda, che non c\'entra con la richiesta.' }],
  });
  await chiedi(page, `rinomina ${a} in gatto`);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ho rinominato la prima.' })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1200);
  log('f11', existsSync(join(dir, 'gatto.txt')), existsSync(b), await page.locator(CONFIRM_HOST).count(), await righe(page), await bolle(page));
  await page.screenshot({ path: join(SH, 'f11-scuro.png') });
});
