// Verifica #2555.4, giro 1: i menu che il main compone, ora a icone, si usano anche dalla tastiera (tasto singolo,
// frecce) e passando sopra un'icona la riga del nome la dice, come il resto del tasto destro.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { aspettaGriglia, fotoDelMenu, scegli } from '../../helpers/menuLinguetta.mjs';
import { vistaAvviso } from '../../helpers/avvisoSito.mjs';
import { chiudiLaRete } from '../../helpers/reteChiusa.mjs';

const SHOTS = 'tests/.shots/verifica-2555.4';

function nelMenu(app, js) {
  return app.evaluate(({ BrowserWindow }, js) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    return m ? m.webContents.executeJavaScript(js) : null;
  }, js);
}
const menuInVista = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .some((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html')));

// Un tasto dalla tastiera vera, nella finestra del menu.
function tastoNelMenu(app, k) {
  return app.evaluate(({ BrowserWindow }, k) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    m.webContents.focus();
    m.webContents.sendInputEvent({ type: 'keyDown', keyCode: k });
    if (k.length === 1) m.webContents.sendInputEvent({ type: 'char', keyCode: k });
    m.webContents.sendInputEvent({ type: 'keyUp', keyCode: k });
  }, k);
}

// Il puntatore sopra la cella n: la riga del nome dice quello che dice la cella.
async function rigaSopraCella(app, n) {
  const c = JSON.parse(await nelMenu(app, `JSON.stringify((() => { const r = document.querySelectorAll('.griglia .cella')[${n}].getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })())`));
  await app.evaluate(({ BrowserWindow }, c) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    m.webContents.sendInputEvent({ type: 'mouseMove', x: c.x, y: c.y });
  }, c);
  let riga = '';
  await expect.poll(async () => { riga = await nelMenu(app, `(document.querySelector('.nome') || {}).textContent || ''`); return riga; }, { timeout: 3000 }).not.toBe('');
  return riga;
}

const tastoDi = (detto) => detto.split(' · ').pop().toLowerCase();

test('pannello degli scaricamenti: la riga del nome segue il puntatore e il tasto singolo agisce sul file', async ({ app, shell, openTab, testServer }) => {
  const corpo = Buffer.from('%PDF-1.4\n% prova\n');
  const srv = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': corpo.length, 'Content-Disposition': 'attachment; filename="prova-2555.pdf"' });
    res.end(corpo);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const url = `http://127.0.0.1:${srv.address().port}/prova-2555.pdf`;
    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px"><a id="dl" href="${url}">Scarica</a></body></html>`);
    await page.locator('#dl').click();
    let rec = null;
    await expect.poll(async () => {
      const r = await shell.evaluate(() => window.filoShell.downloads.list());
      rec = ((r && r.items) || []).find((it) => it.url === url) || null;
      return rec ? rec.state : null;
    }, { timeout: 20000 }).toBe('completed');
    if (!(await shell.locator('#dl-panel').isVisible())) {
      await app.evaluate(({ BrowserWindow }, it) => {
        BrowserWindow.getAllWindows().find((x) => x._filoTabs).webContents.send('shell:download', { kind: 'ask', item: it });
      }, rec);
    }
    await expect(shell.locator('#dl-panel')).toBeVisible({ timeout: 10000 });
    const riga = shell.locator('#dl-panel .dl-row', { hasText: 'prova-2555.pdf' });
    await expect(riga).toBeVisible();

    for (const tema of ['light', 'dark']) {
      await app.evaluate(async (_e, t) => {
        const M = process.getBuiltinModule('module');
        await M._cache[Object.keys(M._cache).find((x) => /services[\\/]handlers\.js$/.test(x))].exports.applySettingsUpdate({ theme: t });
      }, tema);
      await new Promise((r) => setTimeout(r, 300));
      await riga.click({ button: 'right' });
      await aspettaGriglia(app, ['Rimuovi']);
      await fotoDelMenu(app, `${SHOTS}/pannello-${tema}.png`);
      expect(await nelMenu(app, `document.documentElement.classList.contains('scuro')`)).toBe(tema === 'dark');
      await tastoNelMenu(app, 'Escape');
      await expect.poll(() => menuInVista(app)).toBe(false);
    }

    await riga.click({ button: 'right' });
    const celle = await aspettaGriglia(app, ['Rimuovi']);
    for (let i = 0; i < celle.length; i++) expect(await rigaSopraCella(app, i)).toBe(celle[i].detto);
    const rimuovi = celle.find((c) => c.nome === 'Rimuovi');
    await tastoNelMenu(app, tastoDi(rimuovi.detto));
    await expect.poll(() => menuInVista(app)).toBe(false);
    await new Promise((r) => setTimeout(r, 3000));
    const dopoTasto = { righe: await riga.count(), inLista: !!(((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || []).find((it) => it.id === rec.id) };
    let dopoClic = null;
    if (dopoTasto.righe) {
      await riga.click({ button: 'right' });
      await aspettaGriglia(app, ['Rimuovi']);
      await scegli(app, 'Rimuovi');
      await new Promise((r) => setTimeout(r, 3000));
      dopoClic = { righe: await riga.count(), inLista: !!(((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || []).find((it) => it.id === rec.id) };
    }
    expect({ dopoTasto, dopoClic }).toEqual({ dopoTasto: { righe: 0, inLista: false }, dopoClic: null });
  } finally {
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  }
});

test('avviso del sito pericoloso: dal menu a icone il tasto singolo copia l\'indirizzo', async ({ app, shell }) => {
  await chiudiLaRete(app);
  const URL_SITO = 'https://conto-verifica.com/login';
  await app.evaluate(async ({ session }, html) => {
    const risposta = (req) => (new URL(req.url).hostname === 'conto-verifica.com'
      ? new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }) : globalThis.__reteChiusa.resto(req));
    for (const s of ['http', 'https']) {
      try { session.defaultSession.protocol.unhandle(s); } catch (_) {}
      session.defaultSession.protocol.handle(s, risposta);
    }
    globalThis.SN_SAFEBROWSE.setProviders({ gsb: async () => ({ listed: true, category: 'phishing' }), rdap: null, ct: null, sandbox: null,
      llm: async () => ({ suspicious: false, reason: null }) });
  }, '<title>Accedi</title><form><input name="email"><input type="password" name="pw"><button>Accedi</button></form>');
  await shell.evaluate((u) => window.filoShell.tabs.open(u), URL_SITO);
  const avviso = await vistaAvviso(app);
  await expect(avviso.getByText('Sito segnalato come pericoloso')).toBeVisible({ timeout: 10_000 });
  await avviso.locator('#titolo').click({ button: 'right' });
  const celle = await aspettaGriglia(app, ['Copia l\'indirizzo']);
  for (let i = 0; i < celle.length; i++) expect(await rigaSopraCella(app, i)).toBe(celle[i].detto);
  await app.evaluate(({ clipboard }) => clipboard.writeText('niente'));
  await tastoNelMenu(app, tastoDi(celle.find((c) => c.nome === 'Copia l\'indirizzo').detto));
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText()), { timeout: 8000 }).toBe(URL_SITO);
});

test('pannello degli scaricamenti: il tasto destro su un file che sta arrivando', async ({ app, shell, openTab, testServer }) => {
  let risposta = null;
  const srv = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': 10_000_000, 'Content-Disposition': 'attachment; filename="lento-2555.bin"' });
    res.write(Buffer.alloc(1000));
    risposta = res;
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const url = `http://127.0.0.1:${srv.address().port}/lento-2555.bin`;
    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px"><a id="dl" href="${url}">Scarica</a></body></html>`);
    await page.locator('#dl').click();
    let rec = null;
    await expect.poll(async () => {
      const r = await shell.evaluate(() => window.filoShell.downloads.list());
      rec = ((r && r.items) || []).find((it) => it.url === url) || null;
      return rec ? rec.state : null;
    }, { timeout: 20000 }).toBe('progressing');
    if (!(await shell.locator('#dl-panel').isVisible())) {
      await app.evaluate(({ BrowserWindow }, it) => {
        BrowserWindow.getAllWindows().find((x) => x._filoTabs).webContents.send('shell:download', { kind: 'ask', item: it });
      }, rec);
    }
    const riga = shell.locator('#dl-panel .dl-row', { hasText: 'lento-2555.bin' });
    await expect(riga).toBeVisible({ timeout: 10000 });
    await shell.screenshot({ path: `${SHOTS}/pannello-in-corso.png` });
    await riga.click({ button: 'right' });
    await aspettaGriglia(app, ['Annulla']);
  } finally {
    try { risposta && risposta.destroy(); } catch (_) {}
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  }
});

const EMAIL = 'chi-usa-filo@example.com';
const PAGINA_EMAIL = `<!doctype html><html><head><title>Accedi</title></head>
<body style="margin:0;padding:40px;font-family:sans-serif">
  <form onsubmit="return false"><input type="email" id="e" name="email" style="width:320px;height:32px;box-sizing:border-box"></form>
  <p><input type="text" id="altro" name="citta"></p></body></html>`;

test('proposta dell\'email: dal menu a icone il tasto singolo inserisce l\'email', async ({ app, openTab, testServer }) => {
  await app.evaluate((_e, email) => {
    const M = process.getBuiltinModule('module');
    const ga = M._cache[Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x))].exports;
    ga.isSignedIn = () => true;
    ga.getProfile = () => ({ email, name: 'Chi Usa Filo', picture: '' });
  }, EMAIL);
  const page = await testServer.openReady(openTab, PAGINA_EMAIL);
  await page.click('#e');
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.propostaEmail.mostrata), { timeout: 8000 }).toBe(true);
  const vista = await aspettaFinestra(app, (w) => w.url() === 'filo://shell/proposta-email.html', 'la vista della proposta non è nata');
  await vista.click('#voce', { button: 'right' });
  const celle = await aspettaGriglia(app, ['Inserisci l\'email']);
  for (let i = 0; i < celle.length; i++) expect(await rigaSopraCella(app, i)).toBe(celle[i].detto);
  await tastoNelMenu(app, tastoDi(celle.find((c) => c.nome === 'Inserisci l\'email').detto));
  await expect.poll(() => page.inputValue('#e'), { timeout: 8000 }).toBe(EMAIL);
});

const PAGINA_PIENO = `<html><body style="margin:0;background:#16324f;color:#fff;font:16px sans-serif">
<button id="vai" style="position:fixed;left:40px;top:40px;width:240px;height:90px">Guarda</button>
<script>document.getElementById('vai').addEventListener('click', () => document.documentElement.requestFullscreen().catch(() => {}));</script>
</body></html>`;

test('pillola dello schermo intero: frecce e Invio, e il tasto singolo, escono', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, PAGINA_PIENO);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ avvisoSchermoPieno: { durataMs: 10000 } }));
  const stato = () => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const v = tm.schermoPieno.vista;
    const b = v && !v.webContents.isDestroyed() ? v.getBounds() : null;
    return { pieno: tm.contentFullscreen, b: b && b.width > 0 ? b : null };
  });
  const aSchermoPieno = async () => {
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
      try { wc.focus(); } catch (_) {}
      wc.sendInputEvent({ type: 'mouseMove', x: 120, y: 80 });
      wc.sendInputEvent({ type: 'mouseDown', x: 120, y: 80, button: 'left', clickCount: 1 });
      wc.sendInputEvent({ type: 'mouseUp', x: 120, y: 80, button: 'left', clickCount: 1 });
    });
    await expect.poll(async () => { const s = await stato(); return JSON.stringify({ pieno: s.pieno, pillola: !!s.b }); }, { timeout: 8000 })
      .toBe(JSON.stringify({ pieno: true, pillola: true }));
  };
  const destro = async () => {
    const { b } = await stato();
    await app.evaluate(({ BrowserWindow }, c) => {
      const v = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.schermoPieno.vista.webContents;
      v.sendInputEvent({ type: 'mouseMove', x: c.x, y: c.y });
      v.sendInputEvent({ type: 'mouseDown', x: c.x, y: c.y, button: 'right', clickCount: 1 });
      v.sendInputEvent({ type: 'mouseUp', x: c.x, y: c.y, button: 'right', clickCount: 1 });
    }, { x: Math.round(b.width / 2), y: Math.round(b.height / 2) - 6 });
    return aspettaGriglia(app, ['Esci dallo schermo intero']);
  };

  await aSchermoPieno();
  let celle = await destro();
  await fotoDelMenu(app, `${SHOTS}/pillola.png`);
  await tastoNelMenu(app, tastoDi(celle.find((c) => c.nome === 'Esci dallo schermo intero').detto));
  await expect.poll(async () => (await stato()).pieno, { timeout: 8000 }).toBe(false);

  await aSchermoPieno();
  celle = await destro();
  await tastoNelMenu(app, 'ArrowRight');
  await new Promise((r) => setTimeout(r, 500));
  const dopoFreccia = await nelMenu(app, `JSON.stringify({ riga: (document.querySelector('.nome') || {}).textContent || '', fuoco: (document.activeElement && document.activeElement.getAttribute('aria-label')) || '' })`);
  await tastoNelMenu(app, 'Enter');
  await new Promise((r) => setTimeout(r, 1500));
  expect({ dopoFreccia: JSON.parse(dopoFreccia || 'null'), pieno: (await stato()).pieno })
    .toEqual({ dopoFreccia: { riga: celle[0].detto, fuoco: celle[0].nome }, pieno: false });
});
