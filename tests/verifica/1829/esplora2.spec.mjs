// Esplorazione della verifica #1829 giro 1: si cancella prima della critica.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { confirmState, clickConfirm, confirmText } from '../../helpers/confirm.mjs';

function pdfConTesto(righe) {
  const corpo = righe.map((r, i) => `${i ? '0 -24 Td\n' : ''}(${r}) Tj`).join('\n');
  const stream = `BT\n/F1 14 Tf\n40 700 Td\n${corpo}\nET\n`;
  const oggetti = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`,
  ];
  let out = '%PDF-1.4\n';
  const pos = [];
  oggetti.forEach((o, i) => { pos.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${oggetti.length + 1}\n0000000000 65535 f \n` + pos.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')
    + `trailer\n<< /Size ${oggetti.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

async function server(rotte) {
  const srv = createServer((req, res) => {
    const r = rotte[req.url.split('?')[0]];
    if (!r) { res.writeHead(404, { 'Content-Type': 'text/html' }); res.end('<h1>no</h1>'); return; }
    res.writeHead(200, r.headers); res.end(r.body);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  return { porta: srv.address().port, chiudi: () => new Promise((ok) => { try { srv.closeAllConnections?.(); } catch (_) {} srv.close(ok); }) };
}

const lista = (shell) => shell.evaluate(() => window.filoShell.downloads.list()).then((r) => (r && r.items) || []);

async function modelloDeiNomi(app, { ritardoMs = 0 } = {}) {
  await app.evaluate(async (_e, ritardoMs) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILE_NAME]: 'gemma', [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => {
      if (ritardoMs) await new Promise((r) => setTimeout(r, ritardoMs));
      return { text: '«Bolletta luce Marzo»', model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  }, ritardoMs);
}

test('E2 nome automatico su CamScanner e E3 rinomina rifiutata', async ({ app, shell, openTab, testServer, avvisi }) => {
  test.setTimeout(150_000);
  await modelloDeiNomi(app, { ritardoMs: 1500 });
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.locator('#nomiSensatiScaricamenti').check();
  await expect.poll(() => app.evaluate(async () => !!(await globalThis.SN_STORAGE.getSettings()).nomiSensati?.scaricamenti)).toBe(true);
  const pdf = pdfConTesto(['Bolletta', 'Marzo']);
  const s = await server({
    '/a.pdf': { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="CamScanner 03-01-2026 10.12.pdf"' }, body: pdf },
    '/b.pdf': { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="scan_00777.pdf"' }, body: pdf },
  });
  try {
    const base = `http://sito-pubblico.test:${s.porta}`;
    const page = await testServer.openReady(openTab, `<a id="a" href="${base}/a.pdf">A</a> <a id="b" href="${base}/b.pdf">B</a>`, { pubblico: true });
    await page.locator('#a').click();
    await expect.poll(async () => (await lista(shell)).find((r) => r.url === `${base}/a.pdf`)?.filename, { timeout: 30000 }).toBe('Bolletta luce Marzo.pdf');
    console.log('E2 ok');
    // Rinomina rifiutata: il disco dice EBUSY finché il file è «aperto».
    await app.evaluate(() => {
      const fsp = process.mainModule.require('node:fs/promises');
      globalThis.__occupato = true;
      const link = fsp.link, rename = fsp.rename, unlink = fsp.unlink;
      const no = (p) => globalThis.__occupato && String(p).includes('scan_00777');
      const err = () => Object.assign(new Error('EBUSY'), { code: 'EBUSY' });
      fsp.link = async (a, b) => { if (no(a)) throw err(); return link(a, b); };
      fsp.rename = async (a, b) => { if (no(a)) throw err(); return rename(a, b); };
      fsp.unlink = async (a) => { if (no(a)) throw err(); return unlink(a); };
    });
    await page.locator('#b').click();
    const vista = await avvisi();
    const carta = vista.locator('.shell-notif', { hasText: 'scan_00777' }).filter({ hasText: 'Nessun nome' });
    await expect(carta).toBeVisible({ timeout: 30000 });
    console.log('E3 avviso:', await carta.innerText());
    await vista.screenshot({ path: join(process.cwd(), 'tests', '.shots', '1829-e3.png') });
    await app.evaluate(() => { globalThis.__occupato = false; });
    await carta.locator('.shell-notif-action', { hasText: 'Riprova' }).click();
    await expect.poll(async () => (await lista(shell)).find((r) => r.url === `${base}/b.pdf`)?.filename, { timeout: 20000 }).toMatch(/Bolletta luce Marzo/);
    console.log('E3 ok');
  } finally { await s.chiudi(); }
});

test('E5 e E6 scaricare dalla chat', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  const s = await server({
    '/mazzo.csv': { headers: { 'Content-Type': 'text/csv' }, body: 'qty,name\n1,Sol Ring\n' },
    '/mazzo.txt': { headers: { 'Content-Type': 'text/plain' }, body: '1 Sol Ring\n' },
    '/setup.exe': { headers: { 'Content-Type': 'application/octet-stream' }, body: 'MZ' },
  });
  try {
    const base = `http://sito-pubblico.test:${s.porta}`;
    await testServer.openReady(openTab, `<a href="${base}/mazzo.csv">CSV</a> <a href="${base}/mazzo.txt">TXT</a>`, { pubblico: true });
    // Il sito resta aperto in una scheda: la chat scarica i due file, uno dopo l'altro.
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${base}/mazzo.csv` }) }] },
      { toolCalls: [{ id: 'd2', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${base}/mazzo.txt` }) }] },
      { text: 'Scaricati.' },
    ]);
    const page = await home(app);
    const t0 = Date.now();
    await chiedi(page, `scaricami ${base}/mazzo.csv e ${base}/mazzo.txt`);
    for (let i = 0; i < 40; i++) {
      if (await confirmState(page).catch(() => null)) { console.log('E5 conferma:', await confirmText(page)); await clickConfirm(page, 'ok'); }
      const l = await lista(shell);
      const a = l.find((r) => r.url === `${base}/mazzo.csv`); const b = l.find((r) => r.url === `${base}/mazzo.txt`);
      if (a && b && a.state !== 'progressing' && b.state !== 'progressing') break;
      await page.waitForTimeout(500);
    }
    console.log('E5 tempo', Date.now() - t0);
    const l = await lista(shell);
    for (const r of l) console.log('E5/6', r.filename, r.state, r.chiede || '', r.savePath && existsSync(r.savePath));
    await page.waitForTimeout(3000);
    console.log('E5 bolle:', await page.locator('.dash-bubble').allInnerTexts());
    console.log('E5 al modello:', JSON.stringify((await chiamateAlModello(app)).map((m) => m.filter((x) => x.role === 'tool').map((x) => x.content))).slice(0, 1500));
    // Un programma, e una pagina al posto del file.
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd3', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${base}/setup.exe` }) }] },
      { toolCalls: [{ id: 'd4', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${base}/pagina` }) }] },
      { text: 'Ecco.' },
    ]);
    await chiedi(page, `scaricami ${base}/setup.exe e poi ${base}/pagina`);
    for (let i = 0; i < 40; i++) {
      if (await confirmState(page).catch(() => null)) { console.log('E5b conferma:', await confirmText(page)); await clickConfirm(page, 'ok'); }
      if ((await page.locator('.dash-bubble', { hasText: 'Ecco.' }).count())) break;
      await page.waitForTimeout(500);
    }
    for (const r of await lista(shell)) console.log('E5b', r.filename, r.state, r.chiede || '', r.exe, r.savePath && existsSync(r.savePath));
    console.log('E5b al modello:', JSON.stringify((await chiamateAlModello(app)).map((m) => m.filter((x) => x.role === 'tool').map((x) => x.content))).slice(0, 2500));
  } finally { await ripristina(app); await s.chiudi(); }
});
