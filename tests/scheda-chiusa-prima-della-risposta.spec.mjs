// #2934.1 giro 1 — una scheda chiusa prima che il sito risponda: in archivio, nella pila delle chiuse e nella barra
// porta il nome del sito, da ogni strada che apre un sito in una scheda nuova.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

async function sitoLento() {
  const appese = new Set();
  const server = createServer((req, res) => { appese.add(res); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return {
    url: (p) => `http://127.0.0.1:${port}/${p}`,
    host: `127.0.0.1:${port}`,
    chiudi: async () => { for (const r of appese) { try { r.destroy(); } catch (_) {} } server.closeAllConnections?.(); await new Promise((r) => server.close(r)); },
  };
}

const schede = (shell) => shell.evaluate(async () => {
  const s = await window.filoShell.tabs.snapshot();
  const l = Array.isArray(s) ? s : (s && s.tabs) || [];
  return l.map((t) => ({ id: t.id, url: t.url || '', title: t.title || '' }));
});

const archiviate = (app) => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).map((e) => ({ url: e.url, title: e.title })));

async function chiudiEControlla(app, shell, id, lento, percorso) {
  await shell.evaluate((x) => window.filoShell.tabs.close(x), id);
  await expect.poll(async () => (await archiviate(app)).filter((e) => e.url.includes(percorso)).map((e) => e.title),
    { timeout: 10000, message: 'la scheda chiusa deve stare fra le chiuse col nome del sito' }).toEqual([lento.host]);
  // Riaperta dalla pila (Ctrl+Shift+T), la scheda porta lo stesso nome finché il sito non risponde.
  await shell.evaluate(() => window.filoShell.tabs.riapriChiusa('test'));
  await expect.poll(async () => (await schede(shell)).filter((t) => t.url.includes(percorso)).map((t) => t.title),
    { timeout: 10000 }).toEqual([lento.host]);
}

test('aperta con un indirizzo in una scheda nuova e chiusa subito: si chiama col nome del sito', async ({ app, shell }) => {
  const lento = await sitoLento();
  try {
    const u = lento.url('diretta');
    const aperta = await shell.evaluate((x) => window.filoShell.tabs.open(x), u);
    expect(aperta && aperta.id).toBeTruthy();
    await expect.poll(async () => (await schede(shell)).find((t) => t.id === aperta.id)?.title, { timeout: 5000 }).toBe(lento.host);
    await chiudiEControlla(app, shell, aperta.id, lento, 'diretta');
  } finally { await lento.chiudi(); }
});

test('r1 scheda nuova, indirizzo scritto nella barra, chiusa prima della risposta: si chiama col nome del sito e torna sul sito', async ({ app, shell }) => {
  const lento = await sitoLento();
  try {
    const nuova = await shell.evaluate(() => window.filoShell.tabs.open('filo://newtab/'));
    expect(nuova && nuova.id).toBeTruthy();
    await new Promise((r) => setTimeout(r, 1500));
    const u = lento.url('scritta');
    await shell.evaluate(({ id, x }) => window.filoShell.tabs.navigate(id, x), { id: nuova.id, x: u });
    await expect.configure({ soft: true }).poll(async () => (await schede(shell)).find((t) => t.id === nuova.id)?.title, { timeout: 5000, message: 'nella barra, mentre il sito non risponde' }).toBe(lento.host);
    await chiudiEControlla(app, shell, nuova.id, lento, 'scritta');
  } finally { await lento.chiudi(); }
});

test('un collegamento che apre il sito in una scheda nuova, chiusa prima della risposta: si chiama col nome del sito', async ({ app, shell, testServer, openTab }) => {
  const lento = await sitoLento();
  try {
    const u = lento.url('collegamento');
    const page = await testServer.openReady(openTab, `<a id="l" href="${u}" target="_blank" style="font-size:40px">vai</a>`);
    const prima = new Set((await schede(shell)).map((t) => t.id));
    await page.click('#l');
    let nuova = null;
    await expect.poll(async () => { nuova = (await schede(shell)).find((t) => !prima.has(t.id)); return !!nuova; }, { timeout: 8000 }).toBe(true);
    await expect.poll(async () => (await schede(shell)).find((t) => t.id === nuova.id)?.title, { timeout: 5000 }).toBe(lento.host);
    await chiudiEControlla(app, shell, nuova.id, lento, 'collegamento');
  } finally { await lento.chiudi(); }
});
