// Barra delle schede, barra laterale e avvisi in un processo solo; i siti no; caduto quello, la barra torna da sola.
import { createServer } from 'node:http';
import { test, expect } from './fixtures/electron.mjs';

const processi = (app) => app.evaluate(({ webContents }) => webContents.getAllWebContents().filter((w) => !w.isDestroyed()).map((w) => ({ url: w.getURL(), pid: w.getOSProcessId() })));
const pidDi = (l, inizio) => l.filter((x) => x.url.startsWith(inizio)).map((x) => x.pid);

test('le tre parti della barra dividono un processo, due pagine dello stesso sito no', async ({ app, openTab }) => {
  const s = createServer((_q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>pagina</title><p>testo'); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${s.address().port}`;
  try {
    // Gli avvisi nascono al primo avviso: chi c'è già divide il processo.
    await expect.poll(async () => pidDi(await processi(app), 'filo://shell/barra.html').length, { timeout: 30_000 }).toBe(1);
    const barra = pidDi(await processi(app), 'filo://shell/');
    expect(new Set(barra).size).toBe(1);
    await openTab(`${base}/a`);
    await openTab(`${base}/b`);
    const siti = pidDi(await processi(app), base);
    expect(siti).toHaveLength(2);
    expect(new Set([...siti, barra[0]]).size).toBe(3);
  } finally { s.close(); }
});

test('se quel processo cade, la barra torna con le sue schede', async ({ app, shell }) => {
  await expect(shell.locator('.tab[data-id]')).toHaveCount(1);
  const [pid] = pidDi(await processi(app), 'filo://shell/shell.html');
  await app.evaluate((_e, p) => { process.kill(p, 'SIGKILL'); }, pid);
  // Prima che cambi processo non le si chiede niente: una pagina caduta non risponde mai.
  await expect.poll(async () => { const [n] = pidDi(await processi(app), 'filo://shell/shell.html'); return n > 0 && n !== pid; }, { timeout: 20_000 }).toBe(true);
  await expect.poll(() => app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    return w.webContents.isLoading() ? null : w.webContents.executeJavaScript('document.querySelectorAll(".tab[data-id]").length');
  }), { timeout: 20_000 }).toBe(1);
  await expect.poll(async () => pidDi(await processi(app), 'filo://shell/barra.html').length, { timeout: 20_000 }).toBe(1);
});
