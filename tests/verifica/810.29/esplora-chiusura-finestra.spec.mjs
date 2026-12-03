// Esplorazione del giro 2: chiudere la finestra (la crocetta) subito dopo l'ultimo tasto, poi riaprire Filo.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { _electron as electron } from '@playwright/test';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';
import { createServer } from 'node:http';
import { rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

for (const [come, password] of [['la crocetta della finestra', 'Xp4$tN83wQzk'], ['la scorciatoia di uscita', 'Hw2&rT95mYbc']]) {
  test(`chiusa con ${come} subito dopo l’ultimo tasto, la password resta dell’utente dopo il riavvio`, async () => {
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
      await page.locator('#n').pressSequentially(password);
      const uscita = app.process();
      const finita = new Promise((r) => uscita.once('exit', r));
      if (come.includes('crocetta')) await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) w.close(); });
      else await app.evaluate(({ app: a }) => { a.quit(); });
      await Promise.race([finita, new Promise((r) => setTimeout(r, 8000))]);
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
      }, { password });
      expect(letti).toContain('Kd8%vB31nXw');
      expect(letti).not.toContain(password);
    } finally {
      await chiudiApp(app);
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
      try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
    }
  });
}
