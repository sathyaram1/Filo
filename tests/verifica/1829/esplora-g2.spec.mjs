// Esplorazione della verifica #1829 giro 2: nome automatico di scansioni di serie e video scaricati; pulsante che è un link.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { readdirSync } from 'node:fs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { pdf } from '../../helpers/documentiFinti.mjs';

const MAZZO = '1 Sol Ring\n1 Command Tower\n';

async function modelloDeiNomi(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILE_NAME]: 'gemma', [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__nomiVisti = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const u = messages.find((m) => m.role === 'user');
      const img = Array.isArray(u.content) && u.content.some((p) => p.type === 'image_url');
      const testo = typeof u.content === 'string' ? u.content : u.content.map((p) => p.text || '').join('\n');
      globalThis.__nomiVisti.push({ img, testo: testo.slice(0, 300) });
      return { text: img ? 'Gatto sul divano' : 'Ricevuta farmacia marzo', model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
}

async function videoDiProva(app) {
  return app.evaluate(async () => {
    const { BrowserWindow } = process.mainModule.require('electron');
    const w = new BrowserWindow({ show: false, width: 64, height: 64, webPreferences: { sandbox: true, partition: 'prova-video-g2', backgroundThrottling: false } });
    try {
      await w.loadURL('data:text/html;charset=utf-8,<body></body>');
      return await w.webContents.executeJavaScript(`(async () => {
        const c = document.createElement('canvas'); c.width = 96; c.height = 64;
        const x = c.getContext('2d');
        const tipo = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
        const r = new MediaRecorder(c.captureStream(10), { mimeType: tipo });
        const pezzi = [];
        r.ondataavailable = (e) => pezzi.push(e.data);
        r.start();
        for (let i = 0; i < 15; i++) { x.fillStyle = 'hsl(' + (i * 20) + ',80%,50%)'; x.fillRect(0, 0, 96, 64); await new Promise((o) => setTimeout(o, 80)); }
        r.stop();
        await new Promise((o) => { r.onstop = o; });
        const b = new Uint8Array(await new Blob(pezzi).arrayBuffer());
        let s = ''; for (const v of b) s += String.fromCharCode(v);
        return { ext: tipo.startsWith('video/mp4') ? '.mp4' : '.webm', b64: btoa(s) };
      })()`);
    } finally { await new Promise((ok) => { w.once('closed', ok); w.close(); }); }
  });
}

async function server(file) {
  const srv = createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname.slice(1));
    if (file[p]) {
      const f = file[p];
      res.writeHead(200, { 'Content-Type': f.tipo, 'Content-Length': f.corpo.length, ...(f.allegato ? { 'Content-Disposition': `attachment; filename="${p}"` } : {}) });
      res.end(f.corpo);
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><title>Pagina</title><body style="padding:40px">${Object.keys(file).map((n, i) => `<a id="l${i}" href="/${encodeURIComponent(n)}"${file[n].nuova ? ' target="_blank"' : ''}>${file[n].scritta || 'Scarica'}</a>`).join(' ')}</body>`);
    }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { base: `http://sito-pubblico.test:${srv.address().port}`, chiudi: async () => { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); } };
}

const voci = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];

async function accendiNomeAutomatico(openTab, app) {
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.locator('#nomiSensatiScaricamenti').check();
  await expect.poll(() => app.evaluate(async () => !!(await globalThis.SN_STORAGE.getSettings()).nomiSensati?.scaricamenti)).toBe(true);
}

test('A col nome automatico acceso, uno scaricamento «CamScanner ….pdf» prende un nome', async ({ app, shell, openTab, avvisi }) => {
  test.setTimeout(90_000);
  await modelloDeiNomi(app);
  await accendiNomeAutomatico(openTab, app);
  const nome = 'CamScanner 03-01-2026 10.12.pdf';
  const s = await server({ [nome]: { tipo: 'application/pdf', corpo: pdf([['Ricevuta farmacia', 'Marzo 2026']]), allegato: true } });
  try {
    const pagina = await openTab(`${s.base}/`);
    await pagina.locator('#l0').click();
    await expect.poll(async () => ((await voci(shell)).find((v) => v.url.endsWith('.pdf')) || {}).state || null, { timeout: 20000 }).toBe('completed');
    const vista = await avvisi();
    await expect(vista.locator('.shell-notif', { hasText: 'Nome dato' })).toBeVisible({ timeout: 30000 });
    console.log('dir', readdirSync(await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR)));
  } finally { await s.chiudi(); }
});

test('B col nome automatico acceso, uno scaricamento «VID_….mp4» prende un nome dal fotogramma', async ({ app, shell, openTab, avvisi }) => {
  test.setTimeout(90_000);
  await modelloDeiNomi(app);
  await accendiNomeAutomatico(openTab, app);
  const v = await videoDiProva(app);
  const nome = `VID_20260301_101233${v.ext}`;
  const s = await server({ [nome]: { tipo: v.ext === '.mp4' ? 'video/mp4' : 'video/webm', corpo: Buffer.from(v.b64, 'base64'), allegato: true } });
  try {
    const pagina = await openTab(`${s.base}/`);
    await pagina.locator('#l0').click();
    await expect.poll(async () => ((await voci(shell)).find((x) => x.url.includes('VID_')) || {}).state || null, { timeout: 20000 }).toBe('completed');
    const vista = await avvisi();
    await expect(vista.locator('.shell-notif', { hasText: /Nome dato|Nessun nome/ })).toBeVisible({ timeout: 30000 });
    console.log('avviso', await vista.locator('.shell-notif').allInnerTexts());
    console.log('visti', JSON.stringify(await app.evaluate(() => globalThis.__nomiVisti)));
  } finally { await s.chiudi(); }
});

test('C in chat, il pulsante «Export» è un link a un .txt mostrato dal browser: il file arriva nei Download', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const s = await server({ 'deck.txt': { tipo: 'text/plain; charset=utf-8', corpo: Buffer.from(MAZZO), scritta: 'Export' } });
  const url = `${s.base}/decks/1`;
  try {
    const scheda = await openTab(url);
    await expect(scheda.locator('#l0')).toBeVisible({ timeout: 15000 });
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url, pulsante: 'Export' }) }] },
      { text: 'Fatto.' },
    ]);
    const page = await home(app);
    await chiedi(page, 'scaricami l\'export txt del mazzo che ho aperto');
    await expect(page.locator('.dash-bubble', { hasText: 'Fatto.' })).toBeVisible({ timeout: 30000 });
    const detto = (await app.evaluate(() => globalThis.__chatFinta_calls || [])).map((m) => JSON.stringify(m)).join('\n');
    console.log('al modello:', detto.slice(-900));
    console.log('scheda ora su', scheda.url());
    expect((await voci(shell)).filter((v) => /deck/.test(v.filename) && v.state === 'completed').length).toBe(1);
  } finally { await ripristina(app); await s.chiudi(); }
});

test('E clic vero sul link in scheda nuova: il file arriva', async ({ shell, openTab }) => {
  test.setTimeout(60_000);
  const s = await server({ 'deck.csv': { tipo: 'text/csv', corpo: Buffer.from(MAZZO), allegato: true, nuova: true, scritta: 'Export CSV' } });
  try {
    const scheda = await openTab(`${s.base}/decks/1`);
    await scheda.locator('#l0').click();
    await expect.poll(async () => (await voci(shell)).filter((v) => v.filename === 'deck.csv' && v.state === 'completed').length, { timeout: 20000 }).toBe(1);
  } finally { await s.chiudi(); }
});

test('D in chat, il pulsante «Export CSV» è un link che si apre in una scheda nuova: Filo sa che il file è partito', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const s = await server({ 'deck.csv': { tipo: 'text/csv', corpo: Buffer.from(MAZZO), allegato: true, nuova: true, scritta: 'Export CSV' } });
  const url = `${s.base}/decks/1`;
  try {
    const scheda = await openTab(url);
    await expect(scheda.locator('#l0')).toBeVisible({ timeout: 15000 });
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url, pulsante: 'Export CSV' }) }] },
      { text: 'Fatto.' },
    ]);
    const page = await home(app);
    const t0 = Date.now();
    await chiedi(page, 'scaricami l\'export csv del mazzo che ho aperto');
    await expect(page.locator('.dash-bubble', { hasText: 'Fatto.' })).toBeVisible({ timeout: 30000 });
    console.log('tempo', Date.now() - t0);
    const detto = (await app.evaluate(() => globalThis.__chatFinta_calls || [])).map((m) => JSON.stringify(m)).join('\n');
    console.log('al modello D:', detto.slice(-500));
    console.log('voci D', JSON.stringify((await voci(shell)).map((v) => [v.filename, v.state])));
    expect(detto).toContain('Scaricamento partito');
  } finally { await ripristina(app); await s.chiudi(); }
});
