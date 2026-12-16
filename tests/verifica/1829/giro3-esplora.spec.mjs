// Verifica #1829 giro 3: esplorazione (si cancella).
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { writeFileSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const pagina = (nome, pulsanti) => `<!doctype html><title>Mazzo ${nome}</title><h1>Mazzo ${nome}</h1>
  ${pulsanti.map(([scritta, file]) => `<button data-f="${file}">${scritta}</button>`).join('')}
  <script>document.querySelectorAll('button').forEach((b) => b.onclick = () => { const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['1 Sol Ring ' + b.dataset.f + '\\n'], { type: 'text/plain' })); a.download = b.dataset.f;
    document.body.appendChild(a); a.click(); a.remove(); });</script>`;

async function sito() {
  const srv = createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (p === '/decks/A') res.end(pagina('A', [['Esporta CSV', 'A.csv']]));
    else if (p === '/decks/B') res.end(pagina('B', [['Esporta CSV', 'B.csv']]));
    else res.end(pagina('Due', [['Esporta CSV', 'due.csv'], ['Esporta TXT', 'due.txt']]));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { base: `http://sito-pubblico.test:${srv.address().port}`, chiudi: async () => { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); } };
}
const voci = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const consegnato = async (app) => (await app.evaluate(() => globalThis.__chatFinta_calls || [])).map((m) => JSON.stringify(m)).join('\n');

test('P5 indirizzo che risponde 404 / 403', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const srv = createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (p.includes('404')) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
    res.writeHead(403, { 'Content-Type': 'application/xml' }); res.end('<Error><Code>AccessDenied</Code></Error>');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://sito-pubblico.test:${srv.address().port}`;
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${base}/export/404/mazzo.csv` }) }] },
      { toolCalls: [{ id: 'd2', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${base}/export/scaduto/mazzo.csv?X-Amz-Expires=1` }) }] },
      { text: 'Fatto.' },
    ]);
    const page = await home(app);
    await chiedi(page, `scaricami ${base}/export/404/mazzo.csv`);
    await expect(page.locator('.dash-bubble', { hasText: 'Fatto.' })).toBeVisible({ timeout: 60000 });
    await page.waitForTimeout(2000);
    console.log('[P5] voci:', (await voci(shell)).map((v) => `${v.filename}:${v.state}:${v.error || ''}`).join(', '));
    const calls = await app.evaluate(() => globalThis.__chatFinta_calls || []);
    const last = calls[calls.length - 1] || [];
    console.log('[P5] tool:', JSON.stringify(last.filter((m) => m.role === 'tool')).slice(0, 2000));
  } finally { await ripristina(app); try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); }
});

test('P4 chat: cartella di sole HEIC e video rovinati', async ({ app }) => {
  test.setTimeout(120_000);
  await livelloAutonomia(app, 'conservativo');
  const dir = cartellaInCasa('filo-1829-g3b-');
  writeFileSync(join(dir, 'IMG_0001.HEIC'), Buffer.alloc(4000, 7));
  writeFileSync(join(dir, 'VID_20260301_101233.mp4'), Buffer.alloc(4000, 9));
  writeFileSync(join(dir, 'IMG_0002.tif'), Buffer.from('II*\u0000garbage garbage'));
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ cartella: dir }) }] },
      { text: 'Ecco.' },
    ]);
    await app.evaluate(async () => {
      const C = globalThis.SN_CONST;
      await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
        models: { [C.ACTIONS.FILE_NAME]: 'gemma', [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry });
      globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
        globalThis.__visti = (globalThis.__visti || []).concat([JSON.stringify(messages).slice(0, 400)]);
        return { text: 'NESSUN NOME', model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      };
    });
    const page = await home(app);
    await chiedi(page, 'rinomina i file in quella cartella');
    await expect(page.locator('.dash-bubble', { hasText: 'Ecco.' })).toBeVisible({ timeout: 60000 });
    console.log('[P4] conferma:', await confirmText(page).catch(() => '-'));
    console.log('[P4] bolle:', (await page.locator('.dash-bubble').allInnerTexts()).join(' | ').slice(0, 1500));
    const c = await consegnato(app);
    const i = c.lastIndexOf('"role":"tool"');
    console.log('[P4] al modello:', c.slice(i, i + 1800));
    console.log('[P4] visti dal modello dei nomi:', JSON.stringify(await app.evaluate(() => globalThis.__visti || [])).slice(0, 1500));
  } finally { await ripristina(app); rmSync(dir, { recursive: true, force: true }); }
});

test('P1 mazzo A aperto, chiesto l\'export del mazzo B', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const s = await sito();
  try {
    const a = await openTab(`${s.base}/decks/A`);
    await expect(a.locator('button')).toBeVisible({ timeout: 15000 });
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${s.base}/decks/B`, pulsante: 'Esporta CSV' }) }] },
      { text: 'Fatto.' },
    ]);
    const page = await home(app);
    await chiedi(page, `scaricami l'export csv del mazzo ${s.base}/decks/B`);
    await expect(page.locator('.dash-bubble', { hasText: 'Fatto.' })).toBeVisible({ timeout: 30000 });
    await new Promise((r) => setTimeout(r, 2000));
    console.log('[P1] voci:', (await voci(shell)).map((v) => `${v.filename}:${v.state}`).join(', '));
    const c = await consegnato(app);
    console.log('[P1] al modello:', c.slice(c.indexOf('SCARICA_FILE'), c.indexOf('SCARICA_FILE') + 1500).slice(-1200));
    console.log('[P1] scheda A ora:', a.url());
  } finally { await ripristina(app); await s.chiudi(); }
});

test('P2 due pulsanti nello stesso passo', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const s = await sito();
  const url = `${s.base}/decks/due`;
  try {
    const t = await openTab(url);
    await expect(t.locator('button').first()).toBeVisible({ timeout: 15000 });
    await modelloFinto(app, [
      { toolCalls: [
        { id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url, pulsante: 'Esporta CSV' }) },
        { id: 'd2', name: 'SCARICA_FILE', arguments: JSON.stringify({ url, pulsante: 'Esporta TXT' }) },
      ] },
      { text: 'Fatto.' },
    ]);
    const page = await home(app);
    await chiedi(page, 'scaricami csv e txt del mazzo aperto');
    await expect(page.locator('.dash-bubble', { hasText: 'Fatto.' })).toBeVisible({ timeout: 40000 });
    await new Promise((r) => setTimeout(r, 2000));
    console.log('[P2] voci:', (await voci(shell)).map((v) => `${v.filename}:${v.state}`).join(', '));
    const calls = await app.evaluate(() => globalThis.__chatFinta_calls || []);
    const last = calls[calls.length - 1] || [];
    console.log('[P2] ultimi messaggi tool:', JSON.stringify(last.filter((m) => m.role === 'tool')).slice(0, 2000));
  } finally { await ripristina(app); await s.chiudi(); }
});

test('P3 chat: rinomina di una cartella con un file che il disco rifiuta', async ({ app }) => {
  test.setTimeout(120_000);
  await livelloAutonomia(app, 'conservativo');
  const dir = cartellaInCasa('filo-1829-g3-');
  writeFileSync(join(dir, 'scan_00231.txt'), 'Bolletta luce Enel\nMarzo 2026\n');
  writeFileSync(join(dir, 'scan_00232.txt'), 'Contratto affitto\nVia Roma 12\n');
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ cartella: dir }) }] },
      { text: 'Ecco.' },
    ]);
    await app.evaluate(async () => {
      const C = globalThis.SN_CONST;
      await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
        models: { [C.ACTIONS.FILE_NAME]: 'gemma', [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry });
      let k = 0;
      globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => { k += 1; return { text: `«Documento letto ${k}.txt»`, model: attempts[0].model, provider: attempts[0].provider, usage: {} }; };
      const fsp = process.mainModule.require('node:fs/promises');
      const o = { link: fsp.link, rename: fsp.rename };
      globalThis.__ripristinaFs = () => { fsp.link = o.link; fsp.rename = o.rename; };
      const rifiuta = () => { const e = new Error('EBUSY: resource busy or locked'); e.code = 'EBUSY'; throw e; };
      fsp.link = async (a, b) => (String(a).includes('scan_00231') ? rifiuta() : o.link(a, b));
      fsp.rename = async (a, b) => (String(a).includes('scan_00231') ? rifiuta() : o.rename(a, b));
    });
    const page = await home(app);
    await chiedi(page, 'rinomina i file in quella cartella');
    await expect.poll(() => confirmText(page), { timeout: 30000 }).toContain('Rinominare');
    console.log('[P3] conferma:', await confirmText(page));
    await clickConfirm(page, 'ok');
    await new Promise((r) => setTimeout(r, 4000));
    console.log('[P3] disco:', readdirSync(dir).join(', '));
    console.log('[P3] bottoni:', (await page.locator('.dash-action-btn').allInnerTexts()).join(' | '));
    console.log('[P3] bolle:', (await page.locator('.dash-bubble').allInnerTexts()).join(' | ').slice(0, 1500));
    const c = await consegnato(app);
    const i = c.lastIndexOf('RINOMINA_FILE');
    console.log('[P3] al modello:', c.slice(i, i + 1500));
  } finally { await app.evaluate(() => globalThis.__ripristinaFs?.()); await ripristina(app); rmSync(dir, { recursive: true, force: true }); }
});
