// #426 — «scaricami il file del mazzo»: l'agente della chat scarica un file su richiesta passando dal gestore degli
// scaricamenti (voce nell'elenco, cartella Download, domanda sui programmi). Un indirizzo che porta a una pagina web
// non diventa un file: niente sul disco, e il modello lo sa. L'agente è finto, il sito è un server locale.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const MAZZO = '1 Sol Ring\n1 Command Tower\n1 Arcane Signet\n';

async function sito() {
  const srv = createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (p === '/export/mazzo.csv') {
      res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="mazzo-20411668.csv"' });
      res.end(MAZZO);
    } else if (p === '/export/setup.exe') {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="setup.exe"' });
      res.end(Buffer.alloc(2048, 0x4d));
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><title>Mazzo</title><a href="/export/mazzo.csv">Esporta</a>');
    }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://sito-pubblico.test:${srv.address().port}`,
    chiudi: async () => { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); },
  };
}

const voci = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const cartella = (app) => app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
const consegnato = async (app) => (await app.evaluate(() => globalThis.__chatFinta_calls || [])).map((m) => JSON.stringify(m)).join('\n');

test('in chat «scaricami l\'esportazione del mazzo»: il file arriva nei Download, nell\'elenco e nella carta della home', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const s = await sito();
  const url = `${s.base}/export/mazzo.csv`;
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url }) }] },
      { text: 'Fatto, lo trovi nei Download.' },
    ]);
    const page = await home(app);
    const t0 = Date.now();
    await chiedi(page, `scaricami l'esportazione del mazzo, è qui: ${url}`);
    let rec = null;
    await expect.poll(async () => {
      rec = (await voci(shell)).find((v) => v.url === url) || null;
      return rec ? rec.state : null;
    }, { timeout: 20000 }).toBe('completed');
    console.log(`[misura] dalla richiesta al file scaricato: ${Date.now() - t0} ms`);
    const dir = await cartella(app);
    expect(readdirSync(dir)).toContain('mazzo-20411668.csv');
    expect(readFileSync(join(dir, 'mazzo-20411668.csv'), 'utf8')).toBe(MAZZO);
    // Nella home l'arrivo lo racconta la carta dello scaricamento, come per un clic sul link.
    await expect(page.locator('.dash-carta[data-tipo="download"]', { hasText: 'mazzo-20411668.csv' })).toBeVisible({ timeout: 15000 });
    // Riuscita, il turno prosegue (#1829): il modello sa che è partito e risponde, o scarica il file dopo.
    await expect(page.locator('.dash-bubble', { hasText: 'Fatto, lo trovi nei Download.' })).toBeVisible({ timeout: 15000 });
    expect(await consegnato(app)).toContain('Scaricamento partito');
    await page.screenshot({ path: join(SHOTS, 'scarica-chat-426.png') });
  } finally {
    await ripristina(app);
    await s.chiudi();
  }
});

test('in chat, un programma chiesto da scaricare passa dalla domanda: non arriva nei Download da solo', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const s = await sito();
  const url = `${s.base}/export/setup.exe`;
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url }) }] },
      { text: 'È un programma: rispondi alla domanda in alto.' },
    ]);
    const page = await home(app);
    await chiedi(page, `scaricami questo: ${url}`);
    await expect.poll(async () => ((await voci(shell)).find((v) => v.url === url) || {}).state || null, { timeout: 20000 }).toBe('pending');
    const domanda = shell.locator('#dl-panel .dl-row[data-chiede="1"]').filter({ has: shell.locator('.dl-row-ask-nome', { hasText: /^setup\.exe$/ }) });
    await expect(domanda).toBeVisible({ timeout: 10000 });
    const dir = await cartella(app);
    expect(existsSync(dir) ? readdirSync(dir) : []).not.toContain('setup.exe');
    await expect.poll(() => consegnato(app), { timeout: 10000 }).toContain('È un programma');
  } finally {
    await ripristina(app);
    await s.chiudi();
  }
});

test('in chat, l\'indirizzo di una pagina web non diventa un file: niente sul disco, e il modello sa che deve cercare il link', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const s = await sito();
  const url = `${s.base}/decks/20411668`;
  try {
    const dir = await cartella(app);
    const prima = existsSync(dir) ? readdirSync(dir) : [];
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url }) }] },
      { text: 'Quella è una pagina: cerco il link per esportarlo.' },
    ]);
    const page = await home(app);
    await chiedi(page, `scaricami il mazzo ${url}`);
    await expect.poll(() => consegnato(app), { timeout: 20000 }).toContain('porta a una pagina web');
    expect((await voci(shell)).find((v) => v.url === url)).toBeUndefined();
    expect(existsSync(dir) ? readdirSync(dir) : []).toEqual(prima);
  } finally {
    await ripristina(app);
    await s.chiudi();
  }
});
