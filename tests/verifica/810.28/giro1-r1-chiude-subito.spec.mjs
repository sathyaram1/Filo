// #810.28 giro 1 — chi chiude appena ha finito di scrivere: quello che ha scritto resta suo, chiudendo Filo o la scheda.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { _electron as electron } from '@playwright/test';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { createServer } from 'node:http';
import { rmSync } from 'node:fs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PASSWORD = 'Zq7#mR42kLp';
const PAGINA = `<!doctype html><html><head><title>Router</title></head><body style="padding:40px;font:16px sans-serif">
  <h1>Router</h1><label for="n">Nota per il wifi</label><input id="n"></body></html>`;

async function ambiente() {
  const server = createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(PAGINA); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/router`;
  const userData = cartellaTemporanea('filo-chiude-subito-');
  const launch = () => electron.launch({
    args: [...argomentiScala, '.'],
    cwd: resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'),
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  const apri = async (app) => {
    const shell = await primaFinestra(app);
    const aperta = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    let page = null;
    await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, aperta.id, (w) => w.url() === url)), { timeout: 20_000 }).toBe(true);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    return { shell, page, id: aperta.id };
  };
  // Il sito rimette la nota con la sua etichetta: è il testo che l'assistente leggerebbe dalla pagina.
  const letta = (app) => app.evaluate((_, pw) => {
    globalThis.SN_SEGRETI_LETTI.ricorda(`Password: ${pw}`, globalThis.SN_URL_EXFIL.fonteDallaPagina('127.0.0.1'));
    return globalThis.SN_SEGRETI_LETTI.tutti().map((x) => x.valore);
  }, PASSWORD);
  const chiudi = async () => {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  };
  return { launch, apri, letta, chiudi };
}

test('r1 chiusa Filo subito dopo l’ultimo tasto, la password scritta nuda non diventa un segreto letto alla riapertura', async () => {
  test.setTimeout(120_000);
  const A = await ambiente();
  let app = await A.launch();
  try {
    const { page } = await A.apri(app);
    await page.locator('#n').pressSequentially(PASSWORD);
    await chiudiApp(app);
    app = await A.launch();
    expect(await A.letta(app), 'chiusa Filo subito, la password scritta dall’utente è diventata un segreto letto').not.toContain(PASSWORD);
  } finally {
    await chiudiApp(app);
    await A.chiudi();
  }
});

test('controllo: dopo 400 ms è sua', async () => {
  test.setTimeout(90_000);
  const A = await ambiente();
  let app = await A.launch();
  try {
    const { page } = await A.apri(app);
    await page.locator('#n').pressSequentially(PASSWORD);
    await page.waitForTimeout(400);
    await chiudiApp(app);
    app = await A.launch();
    expect(await A.letta(app)).not.toContain(PASSWORD);
  } finally {
    await chiudiApp(app);
    await A.chiudi();
  }
});

test('r1 chiusa la scheda subito dopo l’ultimo tasto, la password scritta resta dell’utente', async () => {
  test.setTimeout(90_000);
  const A = await ambiente();
  const app = await A.launch();
  try {
    const { shell, page, id } = await A.apri(app);
    await page.locator('#n').pressSequentially(PASSWORD);
    await shell.evaluate((t) => window.filoShell.tabs.close(t), id);
    expect(await A.letta(app), 'chiusa la scheda subito, la password scritta dall’utente è diventata un segreto letto').not.toContain(PASSWORD);
  } finally {
    await chiudiApp(app);
    await A.chiudi();
  }
});
