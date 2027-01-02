// #892.3 — la casella «Invio testo al comando…» sotto un comando in corso porta il testo a quel comando: se lui non lo
// legge, quando finisce la shell non lo esegue, e sotto il comando si legge che è stato scartato.
// Su Windows le shell sono PowerShell e cmd, che lo scarto non lo fanno ancora: lì la prova non vale.

import { test, expect } from './fixtures/electron.mjs';
import { clickConfirm } from './helpers/confirm.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

test.skip(process.platform === 'win32', 'su Windows PowerShell e cmd non scartano ancora il testo non letto');

async function newtabPage(app) {
  let win = null;
  await expect.poll(() => {
    win = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null;
    return Boolean(win);
  }, { timeout: 10_000 }).toBe(true);
  await win.waitForLoadState('domcontentloaded');
  await expect(win.locator('#input')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => win.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  return win;
}

test('una cancellazione scritta nella casella sotto un comando che non la legge non parte quando il comando finisce', async ({ app }) => {
  const bersaglio = path.join(cartellaTemporanea('filo-892-3-'), 'da-non-cancellare');
  mkdirSync(bersaglio);
  const page = await newtabPage(app);
  const input = page.locator('#input');

  await input.fill('/sleep 3');
  await input.press('Enter');
  await clickConfirm(page, 'ok', { timeout: 10_000 });
  const stdin = page.locator('.dash-term-stdin').last();
  await expect(stdin).toBeVisible({ timeout: 10_000 });
  const inizio = Date.now();
  await stdin.fill(`rm -rf "${bersaglio}"`);
  await stdin.press('Enter');
  await stdin.fill(`rm -rf "${bersaglio}"`);
  await stdin.press('Enter');

  await expect(page.locator('.dash-term-controls'), 'il comando finisce').toHaveCount(0, { timeout: 12_000 });
  const esito = page.locator('.dash-term-exit').last();
  await expect(esito, 'sotto il comando si legge che il testo non letto è stato scartato')
    .toHaveText('(il comando non ha letto 2 righe che gli hai mandato: scartate)');
  await page.screenshot({ path: 'tests/.shots/892-3-scartate.png' }).catch(() => {});
  expect(Date.now() - inizio, 'lo scarto non allunga il comando').toBeLessThan(6_000);
  expect(existsSync(bersaglio), 'la riga mandata al comando non è diventata un comando della shell').toBe(true);

  // La sessione resta quella di prima e risponde al comando dopo.
  await input.fill('/pwd');
  await input.press('Enter');
  await expect(page.locator('.dash-term-controls')).toHaveCount(0, { timeout: 12_000 });
  await expect(page.locator('.dash-term-exit')).toHaveCount(1);
  expect(existsSync(bersaglio)).toBe(true);
});

// #892.6 — la casella di un comando in coda compare quando parte, e quello che ci si scrive va a lui, non a quello
// che gira prima: niente «non ha letto 1 riga» sotto il comando sbagliato.
test('la casella di un comando in coda compare quando parte, e il testo arriva a lui', async ({ app }) => {
  const page = await newtabPage(app);
  const input = page.locator('#input');
  const bolle = page.locator('.dash-term');
  const prima = await bolle.count();

  await input.fill('/sleep 3');
  await input.press('Enter');
  await clickConfirm(page, 'ok', { timeout: 10_000 });
  const primo = bolle.nth(prima);
  await expect(primo.locator('.dash-term-stdin')).toBeVisible({ timeout: 10_000 });

  await input.fill('/head -n 1');
  await input.press('Enter');
  const secondo = bolle.nth(prima + 1);
  await expect(secondo.locator('.dash-term-stop'), 'il secondo comando è in coda').toBeVisible({ timeout: 10_000 });
  await expect(secondo.locator('.dash-term-stdin'), 'in coda la sua casella non c\'è ancora').toBeHidden();
  await page.screenshot({ path: 'tests/.shots/892-6-in-coda.png' }).catch(() => {});

  await expect(primo.locator('.dash-term-controls'), 'il primo finisce').toHaveCount(0, { timeout: 12_000 });
  await expect(primo.locator('.dash-term-exit'), 'sotto il primo nessuna riga scartata').toHaveCount(0);
  const casella = secondo.locator('.dash-term-stdin');
  await expect(casella, 'partito il secondo, compare la sua casella').toBeVisible({ timeout: 10_000 });
  await casella.fill('ciao dal secondo');
  await casella.press('Enter');

  await expect(secondo.locator('.dash-term-controls'), 'head legge la riga e finisce').toHaveCount(0, { timeout: 10_000 });
  await expect(secondo.locator('.dash-term-out')).toHaveText('ciao dal secondo\nciao dal secondo\n');
  await expect(secondo.locator('.dash-term-exit'), 'la riga l\'ha letta lui: niente scartato').toHaveCount(0);
});

test('lo Stop sotto un comando in coda lo toglie dalla coda senza fermare quello che gira', async ({ app }) => {
  const page = await newtabPage(app);
  const input = page.locator('#input');
  const bolle = page.locator('.dash-term');
  const prima = await bolle.count();

  // Un comando entra fra i lavori in corso dopo tre secondi.
  await input.fill('/sleep 9; echo primo finito');
  await input.press('Enter');
  await clickConfirm(page, 'ok', { timeout: 10_000 });
  const primo = bolle.nth(prima);
  await expect(primo.locator('.dash-term-stdin')).toBeVisible({ timeout: 10_000 });

  await input.fill('/echo secondo partito');
  await input.press('Enter');
  const secondo = bolle.nth(prima + 1);
  // I lavori in corso della home: il comando tolto dalla coda non deve restarci «in corso» per sempre.
  const comandiInCorso = async () => {
    const r = await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.LAVORI_IN_CORSO }));
    return (r?.lavori || []).filter((l) => l.tipo === 'comando').map((l) => l.testo).sort();
  };
  await expect.poll(comandiInCorso, { timeout: 10_000 }).toEqual(['echo secondo partito', 'sleep 9; echo primo finito']);
  await secondo.locator('.dash-term-stop').click({ timeout: 10_000 });
  await expect(secondo.locator('.dash-term-exit')).toHaveText('(interrotto)');
  await expect.poll(comandiInCorso, { message: 'fra i lavori in corso resta solo quello che gira', timeout: 5_000 })
    .toEqual(['sleep 9; echo primo finito']);

  await expect(primo.locator('.dash-term-controls'), 'il primo finisce da sé').toHaveCount(0, { timeout: 12_000 });
  await expect(primo.locator('.dash-term-out'), 'il primo arriva in fondo').toHaveText('primo finito\n');
  await expect(primo.locator('.dash-term-exit')).toHaveCount(0);
  await expect(secondo.locator('.dash-term-out'), 'il secondo non è partito').toHaveText('');

  // La shell è la stessa e risponde al comando dopo.
  await input.fill('/echo dopo');
  await input.press('Enter');
  const terzo = bolle.nth(prima + 2);
  await expect(terzo.locator('.dash-term-out')).toHaveText('dopo\n', { timeout: 10_000 });
});
