// #1427 — la fiducia in un sito che ospita le pagine di chiunque non copre il programma che sta sotto la pagina di un
// utente: chiedono il download da un collegamento, «Salva immagine come» e «Apri file» (anche dopo un riavvio, quando la
// voce ricorda solo l'ultimo indirizzo). Il resto del sito resta fidato, ed è la prova che la fiducia c'è.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { existsSync, readdirSync } from 'node:fs';
import { menuDi } from './helpers/menuContestuale.mjs';

test.use({ hostInPiu: ['www.canva.com'] });

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
// Il progetto di un estraneo e la pagina di download di Canva stessa, sullo stesso host.
const ALTRUI = '/design/DAF123/view';
const SUO = '/download/windows';

async function apriCanva() {
  const srv = createServer((req, res) => {
    const p = String(req.url || '').split('?')[0];
    const foto = /^(.*)\/foto-(.+\.exe)$/.exec(p);
    if (foto) {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': PNG.length, 'Content-Disposition': `inline; filename="${foto[2]}"` });
      res.end(PNG);
      return;
    }
    const exe = /\/([^/]+\.exe)$/.exec(p);
    if (exe) {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': 4, 'Content-Disposition': `attachment; filename="${exe[1]}"` });
      res.end('MZ00');
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://www.canva.com:${srv.address().port}`,
    async close() {
      try { srv.closeAllConnections?.(); } catch (_) {}
      await new Promise((r) => srv.close(r));
    },
  };
}

// canva.com fra i fidati come lo scrive l'utente, nella pagina Sicurezza.
async function fidatiCanva(openTab) {
  const sec = await openTab('filo://security/');
  await sec.locator('#sec-dl-trusted').fill('canva.com');
  await sec.locator('#sec-dl-trusted').press('Tab');
  await expect.poll(() => sec.evaluate(() => window.SN_STORAGE.getSettings().then((x) => x.security.downloads.trustedSites)),
    { timeout: 10000 }).toEqual(['canva.com']);
}

const voce = async (shell, nome) => {
  const r = await shell.evaluate(() => window.filoShell.downloads.list());
  return ((r && r.items) || []).find((it) => it.filename === nome) || null;
};
const statoDi = async (shell, nome) => (await voce(shell, nome))?.state ?? null;
const domanda = (shell, nome) => shell.locator('#dl-panel .dl-row[data-chiede="1"]', { hasText: nome });
const contenuto = (dir) => (existsSync(dir) ? readdirSync(dir) : []);
const cartella = (app) => app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);

test('con canva.com fra i fidati, il collegamento al programma sotto il progetto di un estraneo chiede prima di scendere (#1818.1)', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const srv = await apriCanva();
  try {
    await fidatiCanva(openTab);
    const dl = await cartella(app);
    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px">
      <a id="altrui" href="${srv.base}${ALTRUI}/altrui-setup.exe">Programma del progetto</a>
      <a id="suo" href="${srv.base}${SUO}/canva-setup.exe">Canva per Windows</a></body></html>`);

    const t0 = Date.now();
    await page.locator('#altrui').click();
    await expect(domanda(shell, 'altrui-setup.exe')).toBeVisible({ timeout: 20000 });
    const msDomanda = Date.now() - t0;
    await expect(domanda(shell, 'altrui-setup.exe')).toContainText('programma');
    expect(await statoDi(shell, 'altrui-setup.exe')).toBe('pending');
    expect(contenuto(dl)).not.toContain('altrui-setup.exe');

    // Il programma di Canva stesso scende senza domanda: la fiducia in canva.com è accesa davvero.
    await page.locator('#suo').click();
    await expect.poll(() => statoDi(shell, 'canva-setup.exe'), { timeout: 20000 }).toBe('completed');
    expect(contenuto(dl)).toContain('canva-setup.exe');
    await expect(domanda(shell, 'canva-setup.exe')).toHaveCount(0);
    expect(contenuto(dl)).not.toContain('altrui-setup.exe');
    expect(msDomanda).toBeLessThan(10000);
  } finally {
    await srv.close();
  }
});

test('con canva.com fra i fidati, «Salva immagine come» sul programma sotto il progetto di un estraneo chiede prima di scendere (#1818.1)', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const srv = await apriCanva();
  try {
    await fidatiCanva(openTab);
    const dl = await cartella(app);
    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px">
      <img id="altrui" src="${srv.base}${ALTRUI}/foto-altrui-setup.exe" width="64" height="64">
      <img id="suo" src="${srv.base}${SUO}/foto-canva-setup.exe" width="64" height="64"></body></html>`);
    await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
    const salva = async (sel) => {
      await page.locator(sel).click({ button: 'right' });
      const v = menuDi(page).locator('.sn-menu button', { hasText: 'Salva immagine come' });
      await expect(v).toBeVisible();
      await v.click();
    };

    const t0 = Date.now();
    await salva('#altrui');
    await expect(domanda(shell, 'altrui-setup.exe')).toBeVisible({ timeout: 20000 });
    const msDomanda = Date.now() - t0;
    await expect(domanda(shell, 'altrui-setup.exe')).toContainText('programma');
    expect(await statoDi(shell, 'altrui-setup.exe')).toBe('pending');
    expect(contenuto(dl)).not.toContain('altrui-setup.exe');

    await salva('#suo');
    await expect.poll(() => statoDi(shell, 'canva-setup.exe'), { timeout: 20000 }).toBe('completed');
    expect(contenuto(dl)).toContain('canva-setup.exe');
    await expect(domanda(shell, 'canva-setup.exe')).toHaveCount(0);
    expect(contenuto(dl)).not.toContain('altrui-setup.exe');
    expect(msDomanda).toBeLessThan(10000);
  } finally {
    await srv.close();
  }
});

test('fidarsi di canva.com non apre senza domanda il programma sotto il progetto di un utente (#1427)', async ({ app }) => {
  const esito = await app.evaluate(async () => {
    const rq = process.mainModule.require;
    const path = rq('node:path');
    const fs = rq('node:fs');
    const DL = rq(path.join(process.cwd(), 'src/main/services/downloads.js'));
    const { shell } = rq('electron');
    const aperti = [];
    shell.openPath = (p) => { aperti.push(p); return Promise.resolve(''); };
    DL.configureFromSettings({ security: { downloads: { confirmExecutables: true, trustedSites: ['canva.com'] } } });
    const voce = (id, url) => {
      fs.mkdirSync(DL.downloadsDir(), { recursive: true });
      const file = path.join(DL.downloadsDir(), `${id}.exe`);
      fs.writeFileSync(file, 'MZ');
      DL._records.set(id, {
        id, filename: `${id}.exe`, url, exe: true, state: 'completed', savePath: file, site: 'canva.com',
        siteUncertain: false, servedBy: '', startedAt: new Date().toISOString(), endedAt: new Date().toISOString(),
      });
    };
    voce('altrui', 'https://www.canva.com/design/DAF123/altrui.exe');
    voce('suo', 'https://www.canva.com/download/windows/suo.exe');
    const t0 = Date.now();
    const altrui = await DL.openFile('altrui');
    const suo = await DL.openFile('suo');
    return { altrui, suo, aperti: aperti.map((p) => path.basename(p)), ms: Date.now() - t0 };
  });
  expect(esito.altrui.needsConfirm).toBe(true);
  expect(esito.altrui.text).toContain('altrui.exe');
  expect(esito.suo.ok).toBe(true);
  expect(esito.aperti).toEqual(['suo.exe']);
  expect(esito.ms).toBeLessThan(2000);
});
