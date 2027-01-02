// #2307.1 — nella pagina Download la risposta a «Scarica», «Riprova» e «Rimuovi» porta l'elenco di quel momento: se
// arriva dopo una rilettura che sa già della fine, la riga resta «Completato» con «Apri file». La risposta vera si
// trattiene nella pagina finché la riga dice che il file è arrivato, l'ordine che il caso produceva.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { ripresaSpenta } from './helpers/ripresaSpenta.mjs';

test.beforeEach(({ app }) => ripresaSpenta(app));

const META = Buffer.alloc(4096, 0x61);

// Ogni file manda metà dei byte e finisce solo con `finisci(nome)`; /a-volte/ la prima volta risponde 404.
async function apriServer() {
  const visti = new Set();
  const aperte = new Map();
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const nome = u.pathname.split('/').pop();
    if (u.pathname.startsWith('/pagina/')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><body style="padding:40px">${nome.split(',').map((n, i) => `<a id="l${i}" download href="/${u.searchParams.get('verso')}/${n}">${n}</a>`).join(' ')}</body></html>`);
      return;
    }
    if (u.pathname.startsWith('/a-volte/') && !visti.has(nome)) {
      visti.add(nome);
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('non ancora');
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': META.length * 2,
      'Content-Disposition': `attachment; filename="${nome}"`,
    });
    res.write(META);
    aperte.set(nome, res);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://127.0.0.1:${srv.address().port}`,
    async finisci(nome) {
      await expect.poll(() => aperte.has(nome), { timeout: 15000 }).toBe(true);
      aperte.get(nome).end(META);
    },
    async close() {
      try { srv.closeAllConnections?.(); } catch (_) {}
      await new Promise((r) => srv.close(r));
    },
  };
}

const statoDi = async (shell, nome) => {
  const r = await shell.evaluate(() => window.filoShell.downloads.list());
  return ((r && r.items) || []).find((x) => x.url.endsWith(`/${nome}`))?.state ?? null;
};
const rigaDi = (dl, nome) => dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: nome }) });
const bottone = (riga, nome) => riga.getByRole('button', { name: nome, exact: true });

async function trattieni(dl, tipo) {
  await dl.evaluate((t) => {
    const vero = chrome.runtime.sendMessage;
    window.__trattenute = [];
    chrome.runtime.sendMessage = async (m, ...resto) => {
      const res = await vero.call(chrome.runtime, m, ...resto);
      if (m && m.type === t) await new Promise((via) => { window.__trattenute.push({ res, via }); });
      return res;
    };
  }, tipo);
}
// Lo stato che la risposta in mano porta per quel file: se non è vecchio, la prova non prova niente.
async function statoTrattenuto(dl, nome) {
  await expect.poll(() => dl.evaluate(() => window.__trattenute.length), { timeout: 15000 }).toBe(1);
  return dl.evaluate((n) => window.__trattenute[0].res.items.find((x) => x.url.endsWith(`/${n}`))?.state ?? null, nome);
}
// Lascia passare la risposta e legge la riga appena la pagina l'ha usata, prima che un'altra rilettura la corregga.
const lasciaELeggi = (dl, nome) => dl.evaluate(async (n) => {
  window.__trattenute[0].via();
  await new Promise((r) => setTimeout(r, 0));
  return Array.from(document.querySelectorAll('.dl-item')).find((x) => x.querySelector('.dl-name').textContent.includes(n))?.dataset.state ?? null;
}, nome);

async function apriPagina(openTab, url) {
  const page = await openTab(url);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  return page;
}

async function rigaRestaCompletata({ shell, openTab }, { azione, tipo, verso, nome, prima }) {
  const srv = await apriServer();
  try {
    const page = await apriPagina(openTab, `${srv.base}/pagina/${nome}?verso=${verso}`);
    await page.locator('#l0').click();
    await expect.poll(() => statoDi(shell, nome), { timeout: 30000 }).toBe(prima);

    const dl = await openTab('filo://downloads/downloads.html');
    const riga = rigaDi(dl, nome);
    await expect(riga).toHaveAttribute('data-state', prima, { timeout: 10000 });
    await trattieni(dl, tipo);
    await bottone(riga, azione).click();
    expect(await statoTrattenuto(dl, nome)).toBe('progressing');

    await srv.finisci(nome);
    await expect(riga).toHaveAttribute('data-state', 'completed', { timeout: 20000 });
    expect(await lasciaELeggi(dl, nome)).toBe('completed');
    await expect(riga.locator('.dl-meta')).toContainText('Completato');
    await expect(bottone(riga, 'Apri file')).toBeVisible();
  } finally { await srv.close(); }
}

test('pagina Download: la risposta a «Scarica» che arriva dopo la fine lascia la riga «Completato» (#2307.1)', async ({ shell, openTab }) => {
  test.setTimeout(120_000);
  await rigaRestaCompletata({ shell, openTab }, { azione: 'Scarica', tipo: 'download_confirm', verso: 'file', nome: 'programma.exe', prima: 'pending' });
});

test('pagina Download: la risposta a «Riprova» che arriva dopo la fine lascia la riga «Completato» (#2307.1)', async ({ shell, openTab }) => {
  test.setTimeout(120_000);
  await rigaRestaCompletata({ shell, openTab }, { azione: 'Riprova', tipo: 'download_riprova', verso: 'a-volte', nome: 'fattura.pdf', prima: 'interrupted' });
});

test('pagina Download: la risposta a «Rimuovi» che arriva dopo la fine di un altro file non lo riporta «In corso» (#2307.1)', async ({ shell, openTab }) => {
  test.setTimeout(120_000);
  const srv = await apriServer();
  try {
    const page = await apriPagina(openTab, `${srv.base}/pagina/vecchio.pdf,nuovo.pdf?verso=file`);
    await page.locator('#l0').click();
    await srv.finisci('vecchio.pdf');
    await expect.poll(() => statoDi(shell, 'vecchio.pdf'), { timeout: 30000 }).toBe('completed');
    await page.locator('#l1').click();
    await expect.poll(() => statoDi(shell, 'nuovo.pdf'), { timeout: 30000 }).toBe('progressing');

    const dl = await openTab('filo://downloads/downloads.html');
    const nuovo = rigaDi(dl, 'nuovo.pdf');
    await expect(nuovo).toHaveAttribute('data-state', 'progressing', { timeout: 10000 });
    await trattieni(dl, 'download_remove');
    await bottone(rigaDi(dl, 'vecchio.pdf'), 'Rimuovi').click();
    expect(await statoTrattenuto(dl, 'nuovo.pdf')).toBe('progressing');

    await srv.finisci('nuovo.pdf');
    await expect(nuovo).toHaveAttribute('data-state', 'completed', { timeout: 20000 });
    expect(await lasciaELeggi(dl, 'nuovo.pdf')).toBe('completed');
    await expect(rigaDi(dl, 'vecchio.pdf')).toHaveCount(0);
    await expect(bottone(nuovo, 'Apri file')).toBeVisible();
  } finally { await srv.close(); }
});
