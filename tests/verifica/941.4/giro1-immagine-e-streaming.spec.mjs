// Verifica #941.4 giro 1: l'immagine grossa dal tasto destro (la terza voce della segnalazione, che le prove del ramo
// non toccano) e il video in streaming contati sugli avvisi a schermo: a fine corsa per quel file ne resta uno solo.

import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const base = cartellaTemporanea('filo-verifica-941-4-');
const caso = join(base, 'caso.json');
const registro = join(base, 'registro.jsonl');

test.use({
  envInPiu: {
    FILO_YTDLP_COMANDO: JSON.stringify([require('electron'), join(process.cwd(), 'tests', 'helpers', 'ytdlpFinto.mjs')]),
    FILO_YTDLP_FINTO_CASO: caso,
    FILO_YTDLP_FINTO_REGISTRO: registro,
  },
});
test.beforeAll(() => { mkdirSync(base, { recursive: true }); });
test.afterAll(() => { togliCartella(base); });

const GROSSO = 8 * 1024 * 1024;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

// La prima richiesta (quella della pagina) riceve un'immagine vera; le altre (quella del salvataggio) scendono piano.
async function apriServerImmagine() {
  const inCorso = [];
  let viste = 0;
  const srv = createServer((req, res) => {
    viste += 1;
    if (viste === 1) {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': PNG.length, 'Cache-Control': 'no-store' });
      res.end(PNG);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': GROSSO, 'Cache-Control': 'no-store' });
    res.write(PNG);
    inCorso.push(res);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://127.0.0.1:${srv.address().port}`,
    finisci() { for (const res of inCorso.splice(0)) if (!res.destroyed) res.end(Buffer.alloc(GROSSO - PNG.length, 1)); },
    async close() {
      try { srv.closeAllConnections?.(); } catch (_) {}
      await new Promise((r) => srv.close(r));
    },
  };
}

const statoDi = async (shell, nome) => {
  const r = await shell.evaluate(() => window.filoShell.downloads.list());
  return (((r && r.items) || []).find((it) => it.filename === nome) || {}).state ?? null;
};

test('un\'immagine grossa salvata dal tasto destro dice il via, e a fine corsa resta un avviso solo, «Scaricato»', async ({ shell, openTab, testServer, avvisi }) => {
  test.setTimeout(120_000);
  const srv = await apriServerImmagine();
  try {
    const nome = 'foto-grossa.png';
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Pagina con la foto</title></head><body style="padding:40px">
      <img id="m" src="${srv.base}/${nome}" width="200" height="150" style="display:block;background:#e07b39"></body></html>`);
    await page.locator('#m').click({ button: 'right', position: { x: 20, y: 20 } });
    await menuDi(page).locator('.sn-menu button', { hasText: 'Salva immagine come' }).click();
    const vista = await avvisi();
    const via = vista.locator('.shell-notif', { hasText: `Scaricamento avviato: ${nome}` });
    await expect(via).toBeVisible({ timeout: 20_000 });
    await expect(via.locator('.shell-notif-action', { hasText: 'Vedi nella home' })).toBeVisible();

    srv.finisci();
    await expect.poll(() => statoDi(shell, nome), { timeout: 30_000 }).toBe('completed');
    const finito = vista.locator('.shell-notif', { hasText: `Scaricato: ${nome}` });
    await expect(finito).toBeVisible({ timeout: 8000 });
    await expect(finito.locator('.shell-notif-action', { hasText: 'Apri file' })).toBeVisible();
    await expect(vista.locator('.shell-notif', { hasText: nome })).toHaveCount(1, { timeout: 1000 });
    await page.waitForTimeout(1500);
    await expect(page.locator('.sn-toast', { hasText: /Immagine salvata|non sono riuscito/i })).toHaveCount(0);
  } finally {
    await srv.close();
  }
});

const PAGINA = `<!doctype html><html><head><title>(2) Video contato - YouTube</title></head>
  <body style="margin:0;padding:24px;font:16px sans-serif">
  <video id="v" width="480" height="270" style="background:#222"></video>
  <script>const ms = new MediaSource(); document.getElementById('v').src = URL.createObjectURL(ms);</script>
  </body></html>`;

test('un video in streaming arrivato dopo il via lascia a schermo un avviso solo per quel file', async ({ shell, openTab, testServer, avvisi }) => {
  test.setTimeout(60_000);
  const titolo = 'Video contato';
  const lascia = join(base, 'lascia-contato');
  rmSync(lascia, { force: true });
  writeFileSync(caso, JSON.stringify({ titolo, pausaMs: 40, aspetta: lascia }));
  writeFileSync(registro, '');
  const page = await testServer.openReady(openTab, PAGINA);
  await expect.poll(() => page.evaluate(() => document.getElementById('v').src.startsWith('blob:'))).toBe(true);
  await page.locator('#v').click({ button: 'right', position: { x: 40, y: 40 } });
  await menuDi(page).locator('.sn-menu button', { hasText: 'Salva video come' }).click();

  const vista = await avvisi();
  const via = vista.locator('.shell-notif', { hasText: `Scaricamento avviato: ${titolo}.mp4` });
  await expect(via).toBeVisible({ timeout: 15_000 });
  await expect(via.locator('.shell-notif-action', { hasText: 'Vedi nella home' })).toBeVisible();

  writeFileSync(lascia, '');
  await expect.poll(() => statoDi(shell, `${titolo}.mp4`), { timeout: 30_000 }).toBe('completed');
  await expect(vista.locator('.shell-notif', { hasText: `Scaricato: ${titolo}.mp4` })).toBeVisible({ timeout: 8000 });
  await expect(vista.locator('.shell-notif', { hasText: titolo })).toHaveCount(1, { timeout: 1000 });
  await page.waitForTimeout(1500);
  await expect(page.locator('.sn-toast', { hasText: /Video salvato|Non sono riuscito/ })).toHaveCount(0);
});
