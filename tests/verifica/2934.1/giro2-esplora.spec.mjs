// #2934.1 giro 2 — esplorazione: altre strade verso una scheda che parte per un sito lento.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

async function sitoLento() {
  const appese = new Set();
  const server = createServer((req, res) => {
    if (req.url.startsWith('/tardi-titolo')) { setTimeout(() => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>Vero</title><p>ok'); }, 2500); return; }
    if (req.url.startsWith('/tardi-senza')) { setTimeout(() => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><p>ok senza titolo'); }, 2500); return; }
    appese.add(res);
  });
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
const attesa = (ms) => new Promise((r) => setTimeout(r, ms));

test('E1 pagina caricata che riparte via barra verso un sito lento, chiusa prima della risposta', async ({ app, shell, testServer, openTab }) => {
  const lento = await sitoLento();
  try {
    await testServer.openReady(openTab, '<title>Pagina A</title><p>a');
    const a = (await schede(shell)).find((t) => t.title === 'Pagina A');
    await shell.evaluate(({ id, x }) => window.filoShell.tabs.navigate(id, x), { id: a.id, x: lento.url('e1') });
    await attesa(1500);
    console.log('E1 barra', JSON.stringify((await schede(shell)).find((t) => t.id === a.id)));
    await shell.evaluate((x) => window.filoShell.tabs.close(x), a.id);
    await attesa(2000);
    console.log('E1 archivio', JSON.stringify(await archiviate(app)));
    await shell.evaluate(() => window.filoShell.tabs.riapriChiusa('test'));
    await attesa(1500);
    console.log('E1 riaperta', JSON.stringify(await schede(shell)));
  } finally { await lento.chiudi(); }
});

test('E2 clic su un collegamento nella stessa scheda verso un sito lento, chiusa prima della risposta', async ({ app, shell, testServer, openTab }) => {
  const lento = await sitoLento();
  try {
    const page = await testServer.openReady(openTab, `<title>Pagina B</title><a id="l" href="${lento.url('e2')}" style="font-size:40px">vai</a>`);
    const b = (await schede(shell)).find((t) => t.title === 'Pagina B');
    await page.click('#l', { noWaitAfter: true }).catch(() => {});
    await attesa(1500);
    console.log('E2 barra', JSON.stringify((await schede(shell)).find((t) => t.id === b.id)));
    await shell.evaluate((x) => window.filoShell.tabs.close(x), b.id);
    await attesa(2000);
    console.log('E2 archivio', JSON.stringify(await archiviate(app)));
  } finally { await lento.chiudi(); }
});

for (const [nome, opz] of [['ctrl', { modifiers: ['Control'] }], ['centrale', { button: 'middle' }]]) {
  test(`E3 collegamento aperto con clic ${nome} verso un sito lento, chiusa prima della risposta`, async ({ app, shell, testServer, openTab }) => {
    const lento = await sitoLento();
    try {
      const page = await testServer.openReady(openTab, `<title>Pagina C</title><a id="l" href="${lento.url('e3' + nome)}" style="font-size:40px">vai</a>`);
      const prima = new Set((await schede(shell)).map((t) => t.id));
      await page.click('#l', opz);
      await attesa(1500);
      const nuova = (await schede(shell)).find((t) => !prima.has(t.id));
      console.log(`E3 ${nome} barra`, JSON.stringify(nuova));
      expect.soft(nuova && nuova.title, 'nome nella barra').toBe(lento.host);
      if (nuova) {
        await shell.evaluate((x) => window.filoShell.tabs.close(x), nuova.id);
        await expect.configure({ soft: true }).poll(async () => (await archiviate(app)).filter((e) => e.url.includes('e3' + nome)).map((e) => e.title), { timeout: 5000 }).toEqual([lento.host]);
        console.log(`E3 ${nome} archivio`, JSON.stringify(await archiviate(app)));
      }
    } finally { await lento.chiudi(); }
  });
}

test('E4 il nome provvisorio cede al titolo vero quando il sito risponde, anche senza titolo', async ({ shell }) => {
  const lento = await sitoLento();
  try {
    const t1 = await shell.evaluate((x) => window.filoShell.tabs.open(x), lento.url('tardi-titolo'));
    const t2 = await shell.evaluate((x) => window.filoShell.tabs.open(x), lento.url('tardi-senza'));
    await attesa(800);
    console.log('E4 prima', JSON.stringify(await schede(shell)));
    await expect.poll(async () => (await schede(shell)).find((t) => t.id === t1.id)?.title, { timeout: 10000 }).toBe('Vero');
    await attesa(2000);
    console.log('E4 dopo', JSON.stringify(await schede(shell)));
  } finally { await lento.chiudi(); }
});
