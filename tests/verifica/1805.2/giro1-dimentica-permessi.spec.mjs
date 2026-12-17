// Verifica #1805.2 giro 1: in incognito con Privacy massima «Dimentica questo sito adesso» fa dimenticare anche il
// microfono dato al sito, come nella finestra normale: la pagina che riparte lo chiede di nuovo.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { tastoDestro, aspettaMenu, scegli } from '../../helpers/menuLinguetta.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

async function apriSito() {
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const head = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' };
    if (u.searchParams.has('set')) head['Set-Cookie'] = 'sess=abc; Max-Age=86400; Path=/';
    res.writeHead(200, head);
    res.end(`<!doctype html><meta charset="utf-8"><title>C=${(req.headers.cookie || '-').replace(/[<&]/g, '')}</title>
<p id="ok">pagina</p><script>
  window.__esiti = [];
  navigator.mediaDevices.getUserMedia({ audio: true }).then(
    (s) => { window.__esiti.push('concesso'); s.getTracks().forEach((t) => t.stop()); },
    (e) => window.__esiti.push('negato:' + e.name));
</script>`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  return { url: (p) => `http://127.0.0.1:${port}${p}`, async close() { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); } };
}

const esitiDi = (app, id) => app.evaluate(async ({ BrowserWindow }, i) => {
  for (const w of BrowserWindow.getAllWindows()) {
    const t = w._filoTabs && w._filoTabs.tabs.find((x) => x.id === i);
    const wc = t && t.view && t.view.webContents;
    if (wc && !wc.isDestroyed() && !wc.isLoading()) {
      // La vista rifatta dalla dimenticanza può non rispondere più: senza tetto la lettura resta appesa.
      try { return { t: wc.getTitle(), e: await Promise.race([wc.executeJavaScript('window.__esiti || null'), new Promise((r) => setTimeout(() => r('appesa'), 1500))]) }; } catch (_) { return null; }
    }
  }
  return null;
}, id);

async function provaIn(app, shellDi, incognito, s) {
  const winId = await app.evaluate(({ BrowserWindow }, inc) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !!w._filoIncognito === inc).id, incognito);
  const id = await app.evaluate(({ BrowserWindow }, a) => BrowserWindow.fromId(a.id)._filoTabs.openTab(a.u), { id: winId, u: s.url('/p?set') });
  const barra = shellDi.locator('#permesso-bar');
  await expect(barra).toBeVisible({ timeout: 10_000 });
  const consenti = barra.getByRole('button', { name: 'Consenti', exact: true });
  await expect(consenti).toBeEnabled({ timeout: 5000 });
  await consenti.click();
  await expect.poll(async () => (await esitiDi(app, id))?.e, { timeout: 10_000 }).toEqual(['concesso']);
  // Ricaricata, la pagina ha ancora il microfono e il cookie: la scelta vale per la sessione.
  await app.evaluate(({ BrowserWindow }, i) => { for (const w of BrowserWindow.getAllWindows()) { const t = w._filoTabs && w._filoTabs.tabs.find((x) => x.id === i); if (t) t.view.webContents.reload(); } }, id);
  await expect.poll(async () => JSON.stringify(await esitiDi(app, id)), { timeout: 10_000 }).toBe(JSON.stringify({ t: 'C=sess=abc', e: ['concesso'] }));

  await tastoDestro(shellDi, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Dimentica questo sito adesso'));
  await scegli(app, 'Dimentica questo sito adesso');
  // La pagina riparte senza cookie e chiede di nuovo il microfono: la striscia torna e la pagina aspetta.
  await expect.poll(async () => JSON.stringify(await esitiDi(app, id)), { timeout: 15_000 }).toMatch(/"t":"C=-"/);
  await expect(barra).toBeVisible({ timeout: 10_000 });
  expect((await esitiDi(app, id))?.e).toEqual([]);
  await barra.getByRole('button', { name: 'Non consentire', exact: true }).click();
}

test('Privacy massima in incognito: dopo «Dimentica questo sito adesso» il sito deve richiedere il microfono', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const s = await apriSito();
  try {
    await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { cookies: { mode: 'privacy', trustedSites: [] } } } }));
    await shell.evaluate(() => window.filoShell.openIncognito());
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs)), { timeout: 15000 }).toBe(true);
    let shellInc = null;
    await expect.poll(() => { shellInc = app.windows().find((w) => { try { return w.url().includes('shell.html?incognito=1'); } catch (_) { return false; } }); return !!shellInc; }, { timeout: 10_000 }).toBe(true);
    await provaIn(app, shellInc, true, s);
  } finally { await s.close(); }
});

test('Privacy massima, finestra normale: dopo «Dimentica questo sito adesso» il sito deve richiedere il microfono', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const s = await apriSito();
  try {
    await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { cookies: { mode: 'privacy', trustedSites: [] } } } }));
    await provaIn(app, shell, false, s);
  } finally { await s.close(); }
});
