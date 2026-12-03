// #810.29 giro 2, rilievo 1 — la password scritta in una nota resta dell'utente dopo un riavvio anche se dopo ha incollato
// in un'altra pagina un elenco di qualche migliaio di caratteri di dati: il ricordo di quello che ha scritto non si riempie.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { _electron as electron } from '@playwright/test';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';
import { createServer } from 'node:http';
import { rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PASSWORD = 'Zq7#mR42kLp';

function elenco(n) {
  let csv = '';
  for (let i = 0; csv.length < n; i++) csv += `${i},Rossi${i},${(i * 13.7).toFixed(2)},IT,2025-0${(i % 9) + 1}-1${i % 9}\n`;
  return csv.slice(0, n);
}

test('r1 la password scritta in una nota resta dell’utente dopo un riavvio anche dopo un elenco di dati incollato altrove', async () => {
  test.setTimeout(150_000);
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(req.url.startsWith('/nota')
      ? '<!doctype html><html><head><title>Nota</title></head><body><label for="n">Nota per il wifi</label><input id="n"></body></html>'
      : '<!doctype html><html><head><title>Foglio</title></head><body><textarea id="t" rows="20" cols="80"></textarea></body></html>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const userData = cartellaTemporanea('filo-verifica-81029-');
  const launch = () => electron.launch({
    args: [...argomentiScala, '.'],
    cwd: resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'),
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  const apri = async (app, qui) => {
    const shell = await primaFinestra(app);
    const aperta = await shell.evaluate((u) => window.filoShell.tabs.open(u), qui);
    let page = null;
    await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, aperta.id, (w) => w.url() === qui)), { timeout: 20_000 }).toBe(true);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    return page;
  };
  let app = await launch();
  try {
    const nota = await apri(app, `${base}/nota`);
    await nota.locator('#n').pressSequentially(PASSWORD);
    // Oltre i due secondi dopo cui Filo prende l'impronta di quello che l'utente ha scritto.
    await nota.waitForTimeout(3500);
    const foglio = await apri(app, `${base}/foglio`);
    await foglio.locator('#t').click();
    // Un centinaio di righe di un foglio di calcolo, cinquemila caratteri.
    await foglio.keyboard.insertText(elenco(5000));
    await foglio.waitForTimeout(5000);
  } finally {
    await chiudiApp(app);
  }
  app = await launch();
  try {
    await primaFinestra(app);
    const letti = await app.evaluate((_e, { password }) => {
      const fonte = globalThis.SN_URL_EXFIL.fonteDallaPagina('router.example');
      globalThis.SN_SEGRETI_LETTI.ricorda(`Password: ${password}`, fonte);
      globalThis.SN_SEGRETI_LETTI.ricorda('Password: Kd8%vB31nXw', fonte);
      return globalThis.SN_SEGRETI_LETTI.tutti().map((x) => x.valore);
    }, { password: PASSWORD });
    expect(letti, 'la prova non legge un valore che l’utente non ha scritto').toContain('Kd8%vB31nXw');
    expect(letti, 'dopo il riavvio la password scritta dall’utente è fra i segreti letti').not.toContain(PASSWORD);
  } finally {
    await chiudiApp(app);
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});

// Controllo: senza l'elenco la stessa password resta dell'utente, quindi è l'elenco a toglierla.
test('controllo: senza l’elenco di dati la password resta dell’utente dopo un riavvio', async () => {
  test.setTimeout(150_000);
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><title>Nota</title></head><body><label for="n">Nota per il wifi</label><input id="n"></body></html>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const qui = `http://127.0.0.1:${server.address().port}/nota`;
  const userData = cartellaTemporanea('filo-verifica-81029-');
  const launch = () => electron.launch({
    args: [...argomentiScala, '.'],
    cwd: resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'),
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  let app = await launch();
  try {
    const shell = await primaFinestra(app);
    const aperta = await shell.evaluate((u) => window.filoShell.tabs.open(u), qui);
    let page = null;
    await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, aperta.id, (w) => w.url() === qui)), { timeout: 20_000 }).toBe(true);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    await page.locator('#n').pressSequentially(PASSWORD);
    await page.waitForTimeout(3500);
  } finally {
    await chiudiApp(app);
  }
  app = await launch();
  try {
    await primaFinestra(app);
    const letti = await app.evaluate((_e, { password }) => {
      const fonte = globalThis.SN_URL_EXFIL.fonteDallaPagina('router.example');
      globalThis.SN_SEGRETI_LETTI.ricorda(`Password: ${password}`, fonte);
      return globalThis.SN_SEGRETI_LETTI.tutti().map((x) => x.valore);
    }, { password: PASSWORD });
    expect(letti).not.toContain(PASSWORD);
  } finally {
    await chiudiApp(app);
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});
