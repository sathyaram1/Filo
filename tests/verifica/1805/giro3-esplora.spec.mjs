// Verifica #1805 giro 3: «non tracciarmi» dal primo script anche ricaricando molte volte e nelle finestrelle di accesso;
// in incognito con Privacy massima il cambio di sito nella stessa scheda passa al jar del sito nuovo.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

test.use({ hostInPiu: ['sito-a.test', 'sito-b.test', 'sito-c.test'] });

async function apriSiti() {
  const log = [];
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const port = srv.address().port;
    log.push({ host: req.headers.host, path: u.pathname, gpc: req.headers['sec-gpc'] ?? null });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    if (u.pathname === '/c') {
      res.end(`<!doctype html><script>
        ${u.searchParams.has('set') ? "document.cookie = 'c=1; SameSite=None; Secure; Max-Age=3600';" : ''}
        parent.postMessage({ c: document.cookie || '-' }, '*');</script>`);
      return;
    }
    if (u.pathname.startsWith('/o/oauth2')) {
      res.end(`<!doctype html><html><head><script>document.title = 'gpc=' + navigator.globalPrivacyControl;
        ${u.searchParams.has('set') ? "document.cookie = 'acc=1; Max-Age=3600';" : ''}</script></head><body>login</body></html>`);
      return;
    }
    if (u.pathname === '/testa') {
      res.end(`<!doctype html><html><head><script>window.__g = navigator.globalPrivacyControl;</script></head><body><p id="ok">ok</p></body></html>`);
      return;
    }
    if (u.pathname === '/bottone') {
      const dest = `http://sito-c.test:${port}/o/oauth2/v2/auth?client_id=1${u.searchParams.has('set') ? '&set=1' : ''}`;
      res.end(`<!doctype html><title>Negozio</title><button id="b" style="width:220px;height:60px"
        onclick="window.open('${dest}','login','width=420,height=520')">Accedi con…</button><p id="ok">ok</p>`);
      return;
    }
    const set = u.searchParams.has('set') ? '&set=1' : '';
    res.end(`<!doctype html><html><head><title>${u.pathname}</title><script>
      window.__c = null; addEventListener('message', (e) => { if (e.data && 'c' in e.data) window.__c = e.data.c; });
    </script></head><body><iframe src="http://localhost:${port}/c?x=${Math.random()}${set}"></iframe><p id="ok">ok</p></body></html>`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  return {
    log,
    url: (host, p) => `http://${host}:${port}${p}`,
    async close() { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((x) => srv.close(x)); },
  };
}

async function setMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="cookie-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="cookie-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

async function nuovoIncognito(app, shell) {
  await shell.evaluate(() => window.filoShell.openIncognito());
  let id = null;
  await expect.poll(async () => {
    id = await app.evaluate(({ BrowserWindow }) => (BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs) || {}).id || null);
    return Boolean(id);
  }, { timeout: 15000 }).toBe(true);
  return id;
}

const apriIn = (app, winId, u) => app.evaluate(({ BrowserWindow }, a) => BrowserWindow.fromId(a.id)._filoTabs.openTab(a.u), { id: winId, u });

async function pagina(app, prova, tetto = 20000) {
  const fine = Date.now() + tetto;
  while (Date.now() < fine) {
    const cand = app.windows().filter((w) => { try { return !w.isClosed() && prova(w.url()); } catch (_) { return false; } }).reverse();
    for (const p of cand) {
      try { await p.waitForSelector('#ok', { timeout: 1500 }); return p; } catch (_) {}
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('pagina non trovata');
}

async function letturaTesta(app, winId, s, quante) {
  const id = await apriIn(app, winId, s.url('sito-a.test', '/testa?n=0'));
  const spente = [];
  for (let i = 1; i <= quante; i++) {
    const u = s.url('sito-a.test', `/testa?n=${i}`);
    await app.evaluate(({ BrowserWindow }, a) => {
      for (const w of BrowserWindow.getAllWindows()) if (w._filoTabs && w._filoTabs.tabs.some((t) => t.id === a.id)) w._filoTabs.navigate(a.id, a.u);
    }, { id, u });
    const p = await pagina(app, (x) => x === u);
    const g = await p.evaluate(() => window.__g);
    if (g !== true) spente.push({ i, g: String(g) });
  }
  return spente;
}

test('il primo script legge «non tracciarmi» acceso a ogni caricamento, in finestra normale e in incognito con Privacy massima', async ({ app, shell, openTab }) => {
  test.setTimeout(240_000);
  const s = await apriSiti();
  try {
    const norm = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).id);
    expect(await letturaTesta(app, norm, s, 30), 'finestra normale').toEqual([]);
    await setMode(openTab, 'privacy');
    const inc = await nuovoIncognito(app, shell);
    expect(await letturaTesta(app, inc, s, 30), 'incognito con Privacy massima').toEqual([]);
  } finally { await s.close(); }
});

const finestrelle = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .filter((w) => !w._filoTabs && !w.isDestroyed() && /^https?:/.test(w.webContents.getURL()))
  .map((w) => ({ url: w.webContents.getURL(), titolo: w.webContents.getTitle() })));

async function finestrellaDa(app, s, winId) {
  await apriIn(app, winId, s.url('sito-a.test', '/bottone'));
  const p = await pagina(app, (x) => x.includes('/bottone'));
  await p.click('#b');
  let f = [];
  await expect.poll(async () => { f = await finestrelle(app); return f.some((x) => /^gpc=/.test(x.titolo)); }, { timeout: 10000 }).toBe(true);
  return f.find((x) => /^gpc=/.test(x.titolo)).titolo;
}

test('la finestrella di accesso legge «non tracciarmi» dal primo script e manda l\'intestazione, anche dall\'incognito con Privacy massima', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const s = await apriSiti();
  try {
    const norm = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).id);
    expect(await finestrellaDa(app, s, norm)).toBe('gpc=true');
    await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) if (!w._filoTabs && /^https?:/.test(w.webContents.getURL())) w.close(); });
    await setMode(openTab, 'privacy');
    const inc = await nuovoIncognito(app, shell);
    expect(await finestrellaDa(app, s, inc)).toBe('gpc=true');
    const senza = s.log.filter((r) => r.path.startsWith('/o/oauth2') && r.gpc !== '1');
    expect(senza).toEqual([]);
  } finally { await s.close(); }
});

test('incognito con Privacy massima: la finestrella di accesso non lascia l\'accesso nella finestra normale', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const s = await apriSiti();
  try {
    await setMode(openTab, 'privacy');
    const inc = await nuovoIncognito(app, shell);
    await apriIn(app, inc, s.url('sito-a.test', '/bottone?set=1'));
    const p = await pagina(app, (x) => x.includes('/bottone?set=1'));
    await p.click('#b');
    await expect.poll(async () => (await finestrelle(app)).some((x) => /^gpc=/.test(x.titolo)), { timeout: 10000 }).toBe(true);
    const dove = await app.evaluate(async ({ BrowserWindow, session }) => {
      const w = BrowserWindow.getAllWindows().find((x) => !x._filoTabs && /^https?:/.test(x.webContents.getURL()));
      const ses = w.webContents.session;
      const nelPopup = (await ses.cookies.get({ name: 'acc' })).length;
      const nelDefault = (await session.defaultSession.cookies.get({ name: 'acc' })).length;
      const persist = typeof ses.isPersistent === 'function' ? ses.isPersistent() : null;
      return { nelPopup, nelDefault, persist };
    });
    expect(dove).toEqual({ nelPopup: 1, nelDefault: 0, persist: false });
  } finally { await s.close(); }
});

async function statoCauto(app, id) {
  return app.evaluate(async ({ BrowserWindow }, i) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const tab = w._filoTabs && w._filoTabs.tabs.find((x) => x.id === i);
      if (!tab) continue;
      const wc = tab.view && tab.view.webContents;
      if (!wc || wc.isDestroyed()) return { x: 'senza vista' };
      const base = { url: wc.getURL(), titolo: wc.getTitle(), carica: wc.isLoading(), crash: wc.isCrashed(), part: tab.partition };
      const ls = await Promise.race([wc.executeJavaScript('window.__ls || null').catch((e) => 'err:' + e.message), new Promise((r) => setTimeout(() => r('BLOCCATO'), 2500))]);
      return { ...base, ls };
    }
    return { x: 'scheda sparita' };
  }, id);
}

for (const rip of [1, 2, 3]) test(`incognito con Privacy massima: dopo «Dimentica» le due schede ripartono e rispondono (${rip})`, async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const { tastoDestro, aspettaMenu, scegli } = await import('../../helpers/menuLinguetta.mjs');
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const head = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' };
    if (u.searchParams.has('set')) head['Set-Cookie'] = 'sess=abc; Max-Age=86400; Path=/';
    res.writeHead(200, head);
    const set = u.searchParams.has('set') ? "localStorage.setItem('k', 'v');" : '';
    res.end(`<!doctype html><meta charset="utf-8"><title>C=${(req.headers.cookie || '-').replace(/[<&]/g, '')}</title>
      <script>${set} window.__ls = localStorage.getItem('k') || '-';</script><p id="ok">pagina`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = (p) => `http://127.0.0.1:${srv.address().port}${p}`;
  try {
    await setMode(openTab, 'privacy');
    const inc = await nuovoIncognito(app, shell);
    const a = await apriIn(app, inc, url('/p?set'));
    await expect.poll(async () => (await statoCauto(app, a)).ls, { timeout: 15000 }).toBe('v');
    await app.evaluate(({ BrowserWindow }, x) => BrowserWindow.fromId(x.w)._filoTabs.navigate(x.id, x.u), { w: inc, id: a, u: url('/p?altra=1') });
    await expect.poll(async () => { const s = await statoCauto(app, a); return `${s.url}|${s.titolo}|${s.ls}`; }, { timeout: 15000 }).toBe(`${url('/p?altra=1')}|C=sess=abc|v`);
    const b = await apriIn(app, inc, url('/p'));
    await expect.poll(async () => (await statoCauto(app, b)).titolo, { timeout: 15000 }).toBe('C=sess=abc');
    const shellInc = app.windows().find((w) => { try { return w.url().includes('incognito=1'); } catch (_) { return false; } });
    await tastoDestro(shellInc, `.tab[data-id="${b}"]`);
    await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Dimentica questo sito adesso'));
    await scegli(app, 'Dimentica questo sito adesso');
    const storia = [];
    const fine = Date.now() + 20000;
    let ok = false;
    while (Date.now() < fine) {
      const sa = await statoCauto(app, a); const sb = await statoCauto(app, b);
      storia.push(JSON.stringify([sa, sb]));
      if (sa.titolo === 'C=-' && sb.titolo === 'C=-' && sa.ls === '-' && sb.ls === '-') { ok = true; break; }
      await new Promise((r) => setTimeout(r, 300));
    }
    console.log('STORIA', storia.slice(0, 3).join('\n'), '\n...\n', storia.slice(-2).join('\n'));
    await app.evaluate(({ BrowserWindow }, ids) => {
      for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs?.tabs || [])) if (ids.includes(t.id)) t.view.webContents.reload();
    }, [a, b]);
    await new Promise((r) => setTimeout(r, 3000));
    const c = await apriIn(app, inc, url('/p?nuova=1'));
    await new Promise((r) => setTimeout(r, 3000));
    console.log('DOPO RICARICA', JSON.stringify([await statoCauto(app, a), await statoCauto(app, b), await statoCauto(app, c)]));
    expect(ok, storia.slice(-3).join('\n')).toBe(true);
  } finally { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); }
});

test('aspetto: menu della scheda con «Dimentica» e la voce nelle Preferenze', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const { tastoDestro, aspettaMenu } = await import('../../helpers/menuLinguetta.mjs');
  const { mkdirSync, writeFileSync } = await import('node:fs');
  mkdirSync('tests/.shots', { recursive: true });
  const s = await apriSiti();
  try {
    await setMode(openTab, 'privacy');
    const norm = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).id);
    const id = await apriIn(app, norm, s.url('sito-a.test', '/testa'));
    await pagina(app, (x) => x.includes('/testa'));
    await tastoDestro(shell, `.tab[data-id="${id}"]`);
    const voci = await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Dimentica questo sito adesso'));
    console.log('VOCI', JSON.stringify(voci));
    const png = await app.evaluate(async ({ BrowserWindow }) => {
      const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
      return (await m.webContents.capturePage()).toPNG().toString('base64');
    });
    writeFileSync('tests/.shots/1805-giro3-menu-scheda.png', Buffer.from(png, 'base64'));
    await shell.keyboard.press('Escape');
    for (const tema of ['light', 'dark']) {
      const pref = await openTab('filo://preferences/');
      await pref.emulateMedia({ colorScheme: tema });
      const sez = pref.locator('#sec-dimentica-sito');
      await sez.scrollIntoViewIfNeeded().catch(() => {});
      await pref.screenshot({ path: `tests/.shots/1805-giro3-preferenze-${tema}.png` });
      console.log('SEZ', tema, await sez.isVisible(), await sez.innerText().catch(() => '-'));
    }
  } finally { await s.close(); }
});

test('incognito con Privacy massima: passando da A a B nella stessa scheda il riquadro di C non ritrova il cookie messo su A', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const s = await apriSiti();
  try {
    await setMode(openTab, 'privacy');
    const inc = await nuovoIncognito(app, shell);
    const id = await apriIn(app, inc, s.url('sito-a.test', '/a?set=1'));
    let p = await pagina(app, (x) => x.includes('/a?set=1'));
    await expect.poll(() => p.evaluate(() => window.__c), { timeout: 10000 }).toBe('c=1');
    const ub = s.url('sito-b.test', '/b');
    await app.evaluate(({ BrowserWindow }, a) => BrowserWindow.fromId(a.w)._filoTabs.navigate(a.id, a.u), { w: inc, id, u: ub });
    p = await pagina(app, (x) => x === ub);
    await expect.poll(() => p.evaluate(() => window.__c), { timeout: 10000 }).not.toBeNull();
    expect(await p.evaluate(() => window.__c)).toBe('-');
  } finally { await s.close(); }
});
