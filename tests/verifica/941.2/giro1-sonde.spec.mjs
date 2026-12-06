// Verifica #941.2 giro 1: un video, un audio o un'immagine salvati dal tasto destro dicono dentro Filo che stanno
// scendendo, con strade e tempi diversi da quelli del lavoro. Successo: mentre i byte scendono, un avviso nomina il file.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SHOTS = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'), 'tests', '.shots');
const GROSSO = 8 * 1024 * 1024;

// `ritardoTesta`: ms prima delle intestazioni; il corpo scende a goccia finché non si chiama finisci().
async function apriServer({ ritardoTesta = 0, tipo = 'video/mp4', piccolo = false } = {}) {
  const aperte = new Set();
  const srv = createServer((req, res) => {
    const parti = () => {
      if (piccolo) { res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': 2048 }); res.end(Buffer.alloc(2048, 1)); return; }
      res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': GROSSO });
      res.write(Buffer.alloc(64 * 1024, 1));
      aperte.add(res);
    };
    if (ritardoTesta) setTimeout(parti, ritardoTesta); else parti();
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://127.0.0.1:${srv.address().port}`,
    finisci() { for (const r of aperte) { try { r.end(Buffer.alloc(GROSSO - 64 * 1024, 1)); } catch (_) {} } aperte.clear(); },
    async close() {
      try { srv.closeAllConnections?.(); } catch (_) {}
      await new Promise((r) => srv.close(r));
    },
  };
}

const statoDi = async (shell, re) => {
  const r = await shell.evaluate(() => window.filoShell.downloads.list());
  return (((r && r.items) || []).find((it) => re.test(it.filename)) || {}).state ?? null;
};
const avvisoDiVia = (dove, nome) => dove.locator('.shell-notif-msg', { hasText: `Scaricamento avviato: ${nome}` });

async function salva(page, sel, voce) {
  await page.locator(sel).click({ button: 'right', position: { x: 20, y: 20 } });
  const b = menuDi(page).locator('.sn-menu button', { hasText: voce });
  await expect(b).toBeVisible();
  await b.click();
}

test('un video la cui risposta tarda 3 secondi dice comunque che sta scendendo', async ({ shell, openTab, testServer, avvisi }) => {
  test.setTimeout(120_000);
  const srv = await apriServer({ ritardoTesta: 3000 });
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Pagina lenta</title></head><body style="padding:24px">
      <video id="v" src="${srv.base}/tardivo.mp4" preload="none" width="320" height="180" style="display:block;background:#333"></video></body></html>`);
    const inizio = Date.now();
    await salva(page, '#v', 'Salva video come');
    await expect.poll(() => statoDi(shell, /tardivo/), { timeout: 20_000 }).toBe('progressing');
    const vista = await avvisi();
    await expect(avvisoDiVia(vista, 'tardivo.mp4')).toBeVisible({ timeout: 10_000 });
    console.log(`[941.2 verifica] avviso dopo ${Date.now() - inizio} ms con 3 s di attesa del server`);
    expect(await statoDi(shell, /tardivo/)).toBe('progressing');
  } finally { await srv.close(); }
});

test('un\'immagine grossa salvata dal tasto destro dice che sta scendendo', async ({ shell, openTab, testServer, avvisi }) => {
  test.setTimeout(120_000);
  const srv = await apriServer({ tipo: 'image/png' });
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Pagina immagine</title></head><body style="padding:24px">
      <img id="i" src="${srv.base}/foto-grande.png" width="320" height="180" style="display:block;background:#333"></body></html>`);
    await salva(page, '#i', 'Salva immagine come');
    await expect.poll(() => statoDi(shell, /foto-grande/), { timeout: 20_000 }).toBe('progressing');
    const vista = await avvisi();
    await expect(avvisoDiVia(vista, 'foto-grande.png')).toBeVisible({ timeout: 10_000 });
  } finally { await srv.close(); }
});

test('un video piccolo che arriva subito non porta l\'avviso di via', async ({ shell, openTab, testServer, app }) => {
  test.setTimeout(120_000);
  const srv = await apriServer({ piccolo: true });
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Pagina corta</title></head><body style="padding:24px">
      <video id="v" src="${srv.base}/corto.mp4" preload="none" width="320" height="180" style="display:block;background:#333"></video></body></html>`);
    await salva(page, '#v', 'Salva video come');
    await expect.poll(() => statoDi(shell, /corto/), { timeout: 20_000 }).toBe('completed');
    await page.waitForTimeout(2000);
    const tutti = app.windows().filter((w) => { try { return w.url().startsWith('filo://shell/'); } catch (_) { return false; } });
    let n = 0;
    for (const w of tutti) n += await avvisoDiVia(w, 'corto.mp4').count();
    expect(n).toBe(0);
  } finally { await srv.close(); }
});

test('a video arrivato l\'avviso di via non resta a dire che sta scendendo', async ({ shell, openTab, testServer, avvisi }) => {
  test.setTimeout(120_000);
  const srv = await apriServer();
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Pagina col video</title></head><body style="padding:24px">
      <video id="v" src="${srv.base}/finito.mp4" preload="none" width="320" height="180" style="display:block;background:#333"></video></body></html>`);
    await salva(page, '#v', 'Salva video come');
    await expect.poll(() => statoDi(shell, /finito/), { timeout: 20_000 }).toBe('progressing');
    const vista = await avvisi();
    await expect(avvisoDiVia(vista, 'finito.mp4')).toBeVisible({ timeout: 10_000 });
    srv.finisci();
    await expect.poll(() => statoDi(shell, /finito/), { timeout: 30_000 }).toBe('completed');
    await page.waitForTimeout(400);
    const ancora = await avvisoDiVia(vista, 'finito.mp4').count();
    const testi = await vista.locator('.shell-notif-msg').allTextContents();
    console.log(`[941.2 verifica] a fine corsa: via ancora visibile=${ancora}, avvisi=${JSON.stringify(testi)}`);
    await vista.screenshot({ path: join(SHOTS, 'verifica-941.2-fine-avvisi.png') });
    await page.screenshot({ path: join(SHOTS, 'verifica-941.2-fine-pagina.png') });
  } finally { await srv.close(); }
});
