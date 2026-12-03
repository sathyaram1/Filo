// #810.29 giro 1 — chi chiude Filo nell'istante in cui finisce di scrivere: per altre strade oltre all'uscita.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { _electron as electron } from '@playwright/test';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';
import { createServer } from 'node:http';
import { rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

async function provaChiusura(html, scrivi, chiudi, password) {
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/router`;
  const userData = cartellaTemporanea('filo-v81029-');
  const launch = () => electron.launch({
    args: [...argomentiScala, '.'],
    cwd: RADICE,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  let app = await launch();
  try {
    const shell = await primaFinestra(app);
    const aperta = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    let page = null;
    await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, aperta.id, (w) => w.url() === url)), { timeout: 20_000 }).toBe(true);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    await scrivi(page);
    const t0 = Date.now();
    await chiudi(app);
    console.log('chiusura avviata', Date.now() - t0, 'ms dopo l’ultimo tasto');
    await Promise.race([app.waitForEvent('close'), new Promise((r) => setTimeout(r, 10_000))]);
  } finally {
    await chiudiApp(app);
  }
  app = await launch();
  try {
    await primaFinestra(app);
    const esito = await app.evaluate((_e, { pw }) => {
      const X = globalThis.SN_URL_EXFIL;
      const L = globalThis.SN_SEGRETI_LETTI;
      const fonte = X.fonteDallaPagina('router.example');
      L.ricorda(`Password: ${pw}`, fonte);
      L.ricorda('Password: Kd8%vB31nXw', fonte);
      return L.tutti().map((x) => x.valore);
    }, { pw: password });
    expect(esito, 'la prova non legge una password che l’utente non ha scritto').toContain('Kd8%vB31nXw');
    expect(esito, 'dopo il riavvio la password scritta prima di chiudere è fra i segreti letti').not.toContain(password);
  } finally {
    await chiudiApp(app);
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
}

const CAMPO = '<!doctype html><html><head><title>Router</title></head><body style="padding:40px"><label for="n">Nota per il wifi</label><input id="n"></body></html>';

test('chiusa la finestra subito dopo l’ultimo tasto, la password resta dell’utente dopo il riavvio', async () => {
  test.setTimeout(120_000);
  const pw = 'Zq7#mR42kLp';
  await provaChiusura(CAMPO, (page) => page.locator('#n').pressSequentially(pw),
    (app) => app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs).close(); }), pw);
});

test('uscito con la scorciatoia di Filo subito dopo l’ultimo tasto, la password resta dell’utente dopo il riavvio', async () => {
  test.setTimeout(120_000);
  const pw = 'Tp6&wN29dKr';
  await provaChiusura(CAMPO, (page) => page.locator('#n').pressSequentially(pw),
    (app) => app.evaluate(({ app: a }) => { a.quit(); }), pw);
});

const EDITOR = `<!doctype html><html><head><title>Posta</title></head><body style="padding:40px">
  <iframe id="f" style="width:600px;height:200px"></iframe>
  <script>const d = document.getElementById('f').contentDocument; d.open(); d.write('<body contenteditable="true" style="min-height:150px"></body>'); d.close();</script>
  </body></html>`;

test('scritta nel riquadro di una webmail e uscito subito, la password resta dell’utente dopo il riavvio', async () => {
  test.setTimeout(120_000);
  const pw = 'Hm3!qZ58vLc';
  await provaChiusura(EDITOR, async (page) => {
    await page.frameLocator('#f').locator('body').click();
    await page.keyboard.type(`wifi casa ${pw}`);
  }, (app) => app.evaluate(({ app: a }) => { a.quit(); }), pw);
});
