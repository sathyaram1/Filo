// #2307.1, giro 1 — la risposta si trattiene nel processo principale, dove nasce il ritardo vero, e non nella pagina.
// In più: il giro senza ritardi, «Non scaricare», «Svuota», e l'elenco che continua a seguire i cambi dopo.

import { test, expect } from '../../fixtures/electron.mjs';
import { clickConfirm } from '../../helpers/confirm.mjs';
import { createServer } from 'node:http';

const META = Buffer.alloc(4096, 0x61);

// /lento/ manda metà file e finisce a comando; /subito/ lo manda intero.
async function apriServer() {
  const aperte = new Map();
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const nome = u.pathname.split('/').pop();
    if (u.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><body style="padding:40px">${u.searchParams.get('file').split(',').map((f, i) => `<p><a id="l${i}" download href="/${f}">${f}</a></p>`).join('')}</body></html>`);
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': META.length * 2,
      'Content-Disposition': `attachment; filename="${nome}"`,
    });
    if (u.pathname.startsWith('/subito/')) { res.end(Buffer.concat([META, META])); return; }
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

async function trattieniNelMain(app, tipo) {
  await app.evaluate(({ ipcMain }, t) => {
    const vero = ipcMain._invokeHandlers.get('filo:message');
    globalThis.__trattenute = [];
    ipcMain._invokeHandlers.set('filo:message', async (e, m) => {
      const res = await vero(e, m);
      // Copiata adesso: è la fotografia che sarebbe partita.
      if (!m || m.type !== t) return res;
      const foto = JSON.parse(JSON.stringify(res));
      await new Promise((via) => { globalThis.__trattenute.push({ foto, via }); });
      return foto;
    });
  }, tipo);
}
async function fotoTrattenuta(app, nome) {
  await expect.poll(() => app.evaluate(() => globalThis.__trattenute.length), { timeout: 15000 }).toBe(1);
  return app.evaluate((_e, n) => globalThis.__trattenute[0].foto.items.find((x) => x.url.endsWith(`/${n}`))?.state ?? null, nome);
}
// Ogni stato che la riga mostra da qui in poi, non solo l'ultimo: un «In corso» che dura un attimo si vede lo stesso.
const registraStati = (dl, nome) => dl.evaluate((n) => {
  const leggi = () => {
    const s = Array.from(document.querySelectorAll('.dl-item')).find((x) => x.querySelector('.dl-name').textContent.includes(n))?.dataset.state ?? 'assente';
    if (window.__stati[window.__stati.length - 1] !== s) window.__stati.push(s);
  };
  window.__stati = [];
  leggi();
  new MutationObserver(leggi).observe(document.getElementById('list'), { childList: true, subtree: true, attributes: true });
}, nome);
const lascia = async (app, dl) => {
  await app.evaluate(() => globalThis.__trattenute[0].via());
  await dl.waitForTimeout(700);
};

async function apri(openTab, srv, file) {
  const page = await openTab(`${srv.base}/?file=${file.join(',')}`);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  return page;
}

test('senza ritardi: tre programmi confermati uno dopo l\'altro finiscono tutti «Completato»', async ({ shell, openTab }) => {
  test.setTimeout(120_000);
  const srv = await apriServer();
  try {
    const nomi = ['uno.exe', 'due.exe', 'tre.exe'];
    for (const [i, nome] of nomi.entries()) {
      const page = await apri(openTab, srv, nomi.map((n) => `subito/${n}`));
      await page.locator(`#l${i}`).click();
      await expect.poll(() => statoDi(shell, nome), { timeout: 30000 }).toBe('pending');
    }
    const dl = await openTab('filo://downloads/downloads.html');
    for (const nome of nomi) {
      const riga = rigaDi(dl, nome);
      await bottone(riga, 'Scarica').click();
      const t0 = Date.now();
      await expect(riga).toHaveAttribute('data-state', 'completed', { timeout: 10000 });
      console.log(`${nome}: «Completato» dopo ${Date.now() - t0} ms`);
      await expect(bottone(riga, 'Apri file')).toBeVisible();
    }
    // Dal più recente, come prima.
    expect(await dl.locator('.dl-name').allTextContents()).toEqual(['tre.exe', 'due.exe', 'uno.exe'].map((n) => expect.stringContaining(n)));
    await expect(dl.locator('#count')).toHaveText('3 in elenco');
  } finally { await srv.close(); }
});

test('«Scarica» con la risposta lenta dal processo principale: la riga non torna mai «In corso»', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const srv = await apriServer();
  try {
    const page = await apri(openTab, srv, ['lento/programma.exe', 'subito/dopo.pdf']);
    await page.locator('#l0').click();
    await expect.poll(() => statoDi(shell, 'programma.exe'), { timeout: 30000 }).toBe('pending');
    const dl = await openTab('filo://downloads/downloads.html');
    const riga = rigaDi(dl, 'programma.exe');
    await trattieniNelMain(app, 'download_confirm');
    await bottone(riga, 'Scarica').click();
    expect(await fotoTrattenuta(app, 'programma.exe')).toBe('progressing');
    await srv.finisci('programma.exe');
    await expect(riga).toHaveAttribute('data-state', 'completed', { timeout: 20000 });
    await registraStati(dl, 'programma.exe');
    await lascia(app, dl);
    expect(await dl.evaluate(() => window.__stati)).toEqual(['completed']);
    await expect(bottone(riga, 'Apri file')).toBeVisible();
    await expect(dl.locator('#dl-flash')).toHaveText('Scaricamento avviato');

    // L'elenco segue ancora i cambi: un file nuovo compare, uno tolto sparisce.
    await page.locator('#l1').click();
    await expect(rigaDi(dl, 'dopo.pdf')).toHaveAttribute('data-state', 'completed', { timeout: 20000 });
    await bottone(riga, 'Rimuovi').click();
    await expect(riga).toHaveCount(0);
    await expect(rigaDi(dl, 'dopo.pdf')).toHaveCount(1);
  } finally { await srv.close(); }
});

for (const [azione, tipo] of [['Non scaricare', 'download_confirm'], ['Svuota', 'downloads_clear']]) {
  test(`«${azione}» con la risposta lenta: un altro file finito intanto resta «Completato»`, async ({ app, shell, openTab }) => {
    test.setTimeout(120_000);
    const srv = await apriServer();
    try {
      const page = await apri(openTab, srv, ['subito/vecchio.pdf', 'subito/setup.exe', 'lento/nuovo.pdf']);
      await page.locator('#l0').click();
      await expect.poll(() => statoDi(shell, 'vecchio.pdf'), { timeout: 30000 }).toBe('completed');
      await page.locator('#l1').click();
      await expect.poll(() => statoDi(shell, 'setup.exe'), { timeout: 30000 }).toBe('pending');
      await page.locator('#l2').click();
      await expect.poll(() => statoDi(shell, 'nuovo.pdf'), { timeout: 30000 }).toBe('progressing');

      const dl = await openTab('filo://downloads/downloads.html');
      const nuovo = rigaDi(dl, 'nuovo.pdf');
      await expect(nuovo).toHaveAttribute('data-state', 'progressing', { timeout: 10000 });
      await trattieniNelMain(app, tipo);
      if (azione === 'Svuota') { await dl.locator('#clear').click(); await clickConfirm(dl, 'ok'); } else await bottone(rigaDi(dl, 'setup.exe'), azione).click();
      expect(await fotoTrattenuta(app, 'nuovo.pdf')).toBe('progressing');
      await srv.finisci('nuovo.pdf');
      await expect(nuovo).toHaveAttribute('data-state', 'completed', { timeout: 20000 });
      await registraStati(dl, 'nuovo.pdf');
      await lascia(app, dl);
      expect(await dl.evaluate(() => window.__stati)).toEqual(['completed']);
      if (azione === 'Svuota') {
        await expect(rigaDi(dl, 'vecchio.pdf')).toHaveCount(0);
        // Quella in attesa di una risposta non è conclusa: resta.
        await expect(rigaDi(dl, 'setup.exe')).toHaveAttribute('data-state', 'pending');
      } else {
        await expect(rigaDi(dl, 'vecchio.pdf')).toHaveCount(1);
        await expect(rigaDi(dl, 'setup.exe')).not.toHaveAttribute('data-state', 'pending');
      }
    } finally { await srv.close(); }
  });
}
