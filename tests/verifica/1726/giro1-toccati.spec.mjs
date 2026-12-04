// Verifica #1726 giro 1: un riquadro dello stesso sito toccato mentre carica, da ogni strada, ha Filo a caricamento
// finito (tasto destro e Alt+E), senza essere ricaricato e senza Filo doppio.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { statoDi } from '../../helpers/riquadri.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const INNER = (extra = '') => `<!doctype html><html><body style="margin:0;padding:16px;font:16px sans-serif">
  <p id="inner-text">Testo dentro il riquadro incorporato, lungo abbastanza da poterlo selezionare e spiegare.</p>
  <textarea id="inner-field" rows="2" cols="24"></textarea>
  <script>window.__carichi = (window.__carichi || 0) + 1; window.__stato = 'pagina viva';</script>${extra}
</body></html>`;

// Come la pagina tocca il riquadro appena inserito.
const TOCCHI = {
  contentWindow: 'void f.contentWindow.document;',
  contentDocument: 'void f.contentDocument.body;',
  postMessage: "f.contentWindow.postMessage('ciao', '*');",
  proprieta: 'f.contentWindow.__segno = 1;',
  'per indice': 'void window.frames[window.frames.length - 1].document;',
};

function cornice(tocco, ritardo, quanti = 1) {
  return `<!doctype html><html><body style="margin:0;padding:12px;font:16px sans-serif">
  <p id="outer-text">Testo della pagina, fuori dal riquadro, lungo abbastanza per il tasto destro.</p>
  <div id="box"></div>
  <script>
    for (let i = 0; i < ${quanti}; i++) {
      const f = document.createElement('iframe');
      f.id = i ? 'embed' + i : 'embed';
      f.width = 600; f.height = 220;
      f.src = '/riquadro?i=' + i + '&d=${ritardo}';
      document.getElementById('box').appendChild(f);
      ${tocco}
    }
  </script></body></html>`;
}

async function sito(paginaPerPercorso) {
  const serviti = {};
  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const rispondi = (html) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); };
    serviti[u.pathname + u.search] = (serviti[u.pathname + u.search] || 0) + 1;
    const corpo = paginaPerPercorso(u);
    const d = Number(u.searchParams.get('d') || 0);
    if (d) setTimeout(() => { try { rispondi(corpo); } catch (_) {} }, d).unref?.(); else rispondi(corpo);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    url: (p) => `http://127.0.0.1:${server.address().port}${p}`,
    serviti: (pref) => Object.entries(serviti).filter(([k]) => k.startsWith(pref)).reduce((a, [, v]) => a + v, 0),
    chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }),
  };
}

async function riquadroPronto(page, sel = (u) => u.includes('/riquadro')) {
  await expect.poll(async () => {
    const f = page.frames().find((x) => sel(x.url()));
    if (!f) return 'manca';
    return f.evaluate(() => document.readyState).catch(() => 'staccato');
  }, { timeout: 15_000 }).toBe('complete');
  return page.frames().find((x) => sel(x.url()));
}

// Il gesto dell'utente: tasto destro; se il menu non c'è riprova, come farebbe lui, per qualche secondo.
async function menuNelRiquadro(page, frameSel = '#embed', testo = '#inner-text') {
  const fl = page.frameLocator(frameSel);
  const fine = Date.now() + 10_000;
  for (;;) {
    await fl.locator(testo).click({ button: 'right' });
    const menu = menuDi(fl).locator('.sn-menu');
    if (await menu.first().isVisible({ timeout: 2000 }).catch(() => false)) {
      await expect(menu.first().getByText('Invia feedback', { exact: true })).toBeAttached();
      return menuDi(fl).locator('.sn-menu:not(.sn-menu-sub)').count();
    }
    if (Date.now() > fine) return 0;
    await page.keyboard.press('Escape').catch(() => {});
  }
}

for (const [nome, tocco] of Object.entries(TOCCHI)) {
  test(`toccato con ${nome} mentre carica: a caricamento finito il tasto destro apre il menu di Filo, e il riquadro non è stato ricaricato`, async ({ openTab }) => {
    test.setTimeout(60_000);
    const s = await sito((u) => (u.pathname === '/riquadro' ? INNER() : cornice(tocco, 800)));
    try {
      const page = await openTab(s.url('/'));
      const f = await riquadroPronto(page);
      await f.locator('#inner-field').fill('scritto prima del tasto destro');
      expect(await menuNelRiquadro(page)).toBe(1);
      expect(await f.evaluate(() => [window.__carichi, window.__stato, document.getElementById('inner-field').value]))
        .toEqual([1, 'pagina viva', 'scritto prima del tasto destro']);
      expect(s.serviti('/riquadro')).toBe(1);
    } finally { await s.chiudi(); }
  });
}

test('toccato con contentWindow e la protezione dall\'impronta spenta: il menu di Filo compare', async ({ openTab }) => {
  test.setTimeout(60_000);
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator('input[name="fp-mode"][value="off"]').check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
  const s = await sito((u) => (u.pathname === '/riquadro' ? INNER() : cornice(TOCCHI.contentWindow, 800)));
  try {
    const page = await openTab(s.url('/'));
    await riquadroPronto(page);
    expect(await menuNelRiquadro(page)).toBe(1);
  } finally { await s.chiudi(); }
});

test('toccato con contentWindow: Alt+E sul testo selezionato apre la spiegazione nel riquadro', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const s = await sito((u) => (u.pathname === '/riquadro' ? INNER() : cornice(TOCCHI.contentWindow, 800)));
  try {
    const page = await openTab(s.url('/'));
    const frame = await riquadroPronto(page);
    await page.waitForTimeout(1500);
    await page.frameLocator('#embed').locator('#inner-text').click({ clickCount: 3 });
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'E', modifiers: ['alt'] });
    });
    await expect.poll(async () => (await statoDi(app, page, '.sn-popup .sn-popup-title', frame))?.testo, { timeout: 8000 })
      .toBe('Approfondimento');
  } finally { await s.chiudi(); }
});

test('cinque riquadri toccati insieme mentre caricano: il menu di Filo compare nel primo e nell\'ultimo', async ({ openTab }) => {
  test.setTimeout(90_000);
  const s = await sito((u) => (u.pathname === '/riquadro' ? INNER() : cornice(TOCCHI.contentWindow, 600, 5)));
  try {
    const page = await openTab(s.url('/'));
    await riquadroPronto(page, (u) => u.includes('i=4'));
    await riquadroPronto(page, (u) => u.includes('i=0'));
    expect(await menuNelRiquadro(page, '#embed')).toBe(1);
    await page.keyboard.press('Escape');
    expect(await menuNelRiquadro(page, '#embed4')).toBe(1);
  } finally { await s.chiudi(); }
});

test('riquadro toccato e poi mandato a un\'altra pagina dello stesso sito, toccato di nuovo: il menu di Filo compare', async ({ openTab }) => {
  test.setTimeout(60_000);
  const s = await sito((u) => (u.pathname.startsWith('/riquadro') ? INNER() : cornice(TOCCHI.contentWindow, 600)));
  try {
    const page = await openTab(s.url('/'));
    await riquadroPronto(page);
    await page.evaluate(() => { const f = document.getElementById('embed'); f.src = '/riquadro2?d=800'; void f.contentWindow.document; });
    await riquadroPronto(page, (u) => u.includes('/riquadro2'));
    expect(await menuNelRiquadro(page)).toBe(1);
  } finally { await s.chiudi(); }
});

test('un riquadro dentro il riquadro, toccato dal riquadro mentre carica: il menu di Filo compare lì dentro', async ({ openTab }) => {
  test.setTimeout(60_000);
  const nipote = `<script>const g = document.createElement('iframe'); g.id = 'nipote'; g.width = 500; g.height = 150;
    g.src = '/nipote?d=800'; document.body.appendChild(g); void g.contentWindow.document;</script>`;
  const s = await sito((u) => (u.pathname === '/nipote' ? INNER() : u.pathname === '/riquadro' ? INNER(nipote) : cornice('', 0)));
  try {
    const page = await openTab(s.url('/'));
    await riquadroPronto(page, (u) => u.includes('/nipote'));
    const fl = page.frameLocator('#embed').frameLocator('#nipote');
    const fine = Date.now() + 10_000;
    let visto = false;
    while (!visto && Date.now() < fine) {
      await fl.locator('#inner-text').click({ button: 'right' });
      visto = await menuDi(fl).locator('.sn-menu').first().isVisible({ timeout: 2000 }).catch(() => false);
    }
    expect(visto).toBe(true);
  } finally { await s.chiudi(); }
});

test('tasto destro sulla pagina mentre il riquadro carica (Filo tocca i riquadri): poi il menu di Filo compare nel riquadro', async ({ openTab }) => {
  test.setTimeout(60_000);
  const s = await sito((u) => (u.pathname === '/riquadro' ? INNER() : cornice('', 3000)));
  try {
    const page = await openTab(s.url('/'));
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15_000 });
    await page.locator('#outer-text').click({ button: 'right' });
    await expect(menuDi(page).locator('.sn-menu').first()).toBeVisible();
    await page.keyboard.press('Escape');
    expect(s.serviti('/riquadro')).toBe(1);
    await riquadroPronto(page);
    expect(await menuNelRiquadro(page)).toBe(1);
  } finally { await s.chiudi(); }
});

test('toccato con contentWindow: il primo tasto destro appena il riquadro ha finito di caricare apre già il menu', async ({ openTab }) => {
  test.setTimeout(60_000);
  const s = await sito((u) => (u.pathname === '/riquadro' ? INNER() : cornice(TOCCHI.contentWindow, 800)));
  try {
    const page = await openTab(s.url('/'));
    await riquadroPronto(page);
    const fl = page.frameLocator('#embed');
    const t0 = Date.now();
    await fl.locator('#inner-text').click({ button: 'right' });
    await expect(menuDi(fl).locator('.sn-menu').first()).toBeVisible({ timeout: 3000 });
    console.log('menu dopo', Date.now() - t0, 'ms');
  } finally { await s.chiudi(); }
});

test('toccato con contentWindow, con un\'immagine lenta dentro: il tasto destro sul testo già visibile apre il menu prima che l\'immagine arrivi', async ({ openTab }) => {
  test.setTimeout(60_000);
  const img = '<img src="/immagine?d=12000" width="10" height="10">';
  const s = await sito((u) => (u.pathname === '/immagine' ? '' : u.pathname === '/riquadro' ? INNER(img) : cornice(TOCCHI.contentWindow, 500)));
  try {
    const page = await openTab(s.url('/'));
    await expect.poll(async () => {
      const f = page.frames().find((x) => x.url().includes('/riquadro'));
      return f ? f.evaluate(() => document.readyState).catch(() => '') : '';
    }, { timeout: 15_000 }).toBe('interactive');
    await page.waitForTimeout(2500);
    const fl = page.frameLocator('#embed');
    await fl.locator('#inner-text').click({ button: 'right' });
    await expect(menuDi(fl).locator('.sn-menu').first()).toBeVisible({ timeout: 4000 });
  } finally { await s.chiudi(); }
});

for (const [nome, d] of [['lenta 12 s', 12000], ['che non arriva', 600000]]) {
  test(`DIAG immagine ${nome}: quando arriva Filo`, async ({ openTab }) => {
    test.setTimeout(90_000);
    const img = `<img src="/immagine?d=${d}" width="10" height="10">`;
    const s = await sito((u) => (u.pathname === '/immagine' ? '' : u.pathname === '/riquadro' ? INNER(img) : cornice(TOCCHI.contentWindow, 500)));
    try {
      const page = await openTab(s.url('/'));
      await expect.poll(async () => {
        const f = page.frames().find((x) => x.url().includes('/riquadro'));
        return f ? f.evaluate(() => document.readyState).catch(() => '') : '';
      }, { timeout: 15_000 }).toBe('interactive');
      const t0 = Date.now();
      const fl = page.frameLocator('#embed');
      let visto = -1;
      while (Date.now() - t0 < 30_000) {
        await fl.locator('#inner-text').click({ button: 'right' });
        if (await menuDi(fl).locator('.sn-menu').first().isVisible({ timeout: 1500 }).catch(() => false)) { visto = Date.now() - t0; break; }
        await page.keyboard.press('Escape').catch(() => {});
      }
      console.log(nome, 'menu dopo', visto, 'ms');
    } finally { await s.chiudi(); }
  });
}

test('riquadro non toccato: un menu solo, come prima', async ({ openTab }) => {
  test.setTimeout(60_000);
  const s = await sito((u) => (u.pathname === '/riquadro' ? INNER() : cornice('', 600)));
  try {
    const page = await openTab(s.url('/'));
    await riquadroPronto(page);
    expect(await menuNelRiquadro(page)).toBe(1);
  } finally { await s.chiudi(); }
});
