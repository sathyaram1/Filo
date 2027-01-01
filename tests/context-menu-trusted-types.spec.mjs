// #1122 — Su una pagina che impone Trusted Types (accounts.google.com, Gmail, YouTube…) il tasto destro apre il menu di
// Filo con le sue voci e i riquadri di Filo si aprono, anche se la pagina limita i nomi delle policy o tocca un riquadro
// prima che carichi; e se il menu di Filo non parte (guasto, caricamento, Filo spento, Shift) compare quello di riserva.

import http from 'node:http';
import { test, expect } from './fixtures/electron.mjs';
import { statoDi } from './helpers/riquadri.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { htmlNegliAppunti } from './helpers/cronologiaAppunti.mjs';
import { spiaAvvisiDellaBarra } from './helpers/avvisiDellaBarra.mjs';

const HTML = `<!doctype html><html><body style="padding:40px;font:16px sans-serif">
  <h1>Accedi</h1>
  <p id="paragraph">Usa il tuo account per continuare: una frase da selezionare e spiegare.</p>
  <input id="email" type="text" spellcheck="false" value="mario.rossi@example.com" style="width:300px">
</body></html>`;

const CSP = {
  // Le intestazioni che manda la pagina di accesso di Google (ottobre 2026), una riga per intestazione.
  'come accounts.google.com': [
    "script-src 'report-sample' 'nonce-xK_ILijz3EKLktHBWcdeMg' 'unsafe-inline';object-src 'none';base-uri 'self';report-uri /cspreport;worker-src 'self'",
    "require-trusted-types-for 'script';report-uri /cspreport",
  ],
  'solo obbligo': "require-trusted-types-for 'script'",
  'nessun nome ammesso': "require-trusted-types-for 'script'; trusted-types 'none'",
  'solo i nomi della pagina': "require-trusted-types-for 'script'; trusted-types goog#html",
};

async function apri(openTab, testServer, csp, html = HTML) {
  const page = await openTab(testServer.html(html, { headers: { 'Content-Security-Policy': csp } }));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  // La pagina impone davvero Trusted Types: un HTML scritto dal sito stesso viene rifiutato.
  const prova = await page.evaluate(() => { try { document.body.insertAdjacentHTML('beforeend', '<b></b>'); return 'passato'; } catch (_) { return 'rifiutato'; } });
  expect(prova).toBe('rifiutato');
  return page;
}

// Su una frase selezionata, come chi la vuole spiegare: lì il menu ha «Leggi ad alta voce», una voce con l'icona.
async function tastoDestroSullaFrase(frase) {
  await frase.selectText();
  await frase.click({ button: 'right', position: { x: 20, y: 8 } });
}

// `menu`: menuDi(...). A icone (#2555): la voce è un'icona della griglia o dietro il «+».
async function menuCompleto(menu) {
  await expect(menu.principale).toBeVisible();
  await expect(menu.voce('Invia feedback')).toHaveCount(1);
  // Le icone delle voci sono SVG costruite da stringa: devono esserci davvero, non riquadri vuoti.
  await expect(menu.locator('.sn-menu-griglia .sn-menu-row-btn:visible svg').first()).toBeVisible();
}

for (const [caso, csp] of Object.entries(CSP)) {
  test(`Trusted Types (${caso}): il tasto destro apre il menu di Filo, e la sua voce apre il riquadro`, async ({ app, openTab, testServer }) => {
    const page = await apri(openTab, testServer, csp);
    await tastoDestroSullaFrase(page.locator('#paragraph'));
    const menu = menuDi(page);
    await menuCompleto(menu);
    await menu.scegli('Invia feedback');
    await expect.poll(async () => (await statoDi(app, page, '.sn-fb-text'))?.visibile ?? false).toBe(true);
  });

  // Electron rifà il mondo isolato a ogni documento nuovo del processo, e per un riquadro toccato prima del suo
  // caricamento senza rifare il preload: lì l'esenzione di Filo spariva.
  test(`Trusted Types (${caso}): il menu si apre anche dopo un riquadro toccato prima del caricamento`, async ({ openTab, testServer }) => {
    const figlio = testServer.html('<p>riquadro</p>', { headers: { 'Content-Security-Policy': csp } });
    const page = await apri(openTab, testServer, csp);
    await page.evaluate((u) => {
      const a = document.createElement('iframe'); a.src = u; document.body.append(a); void a.contentWindow.document;
      const b = document.createElement('iframe'); document.body.append(b); b.contentWindow.document.body.textContent = 'vuoto';
    }, figlio);
    await page.waitForTimeout(1200);
    await tastoDestroSullaFrase(page.locator('#paragraph'));
    await menuCompleto(menuDi(page));
  });
}

test('Trusted Types: il tasto destro dentro un riquadro della pagina apre il menu di Filo lì', async ({ openTab, testServer }) => {
  const csp = CSP['solo i nomi della pagina'];
  const figlio = testServer.html('<body style="padding:20px"><p id="inner">Testo dentro il riquadro</p></body>', { headers: { 'Content-Security-Policy': csp } });
  const page = await apri(openTab, testServer, csp, HTML.replace('</body>', `<iframe id="embed" src="${figlio}" width="500" height="200"></iframe></body>`));
  const frame = page.frameLocator('#embed');
  await tastoDestroSullaFrase(frame.locator('#inner'));
  await menuCompleto(menuDi(frame));
});

// Il riquadro in streaming col tasto di Traduci: quello della spiegazione estesa su un sito apre la chat della home (#2259).
test('Trusted Types: il riquadro di una parola si apre e mostra la risposta formattata', async ({ app, openTab, testServer }) => {
  const page = await apri(openTab, testServer, CSP['come accounts.google.com']);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.EXPLAIN_DEEP]: 'deepseek-flash', [C.ACTIONS.TRANSLATE_SELECTION]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const pezzi = ['Un **account** è ', 'il tuo profilo su un servizio.'];
    globalThis.SN_PROVIDER_OPENROUTER = {
      ...globalThis.SN_PROVIDER_OPENROUTER,
      streamComplete: async ({ onDelta }) => {
        for (const p of pezzi) { onDelta(p); await new Promise((r) => setTimeout(r, 40)); }
        return { text: pezzi.join(''), usage: {} };
      },
    };
  });
  await page.evaluate(() => {
    const p = document.getElementById('paragraph');
    const r = document.createRange();
    r.setStart(p.firstChild, 11); r.setEnd(p.firstChild, 18);
    getSelection().removeAllRanges(); getSelection().addRange(r);
  });
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__filoShortcuts.dispatch('translate-selection', BrowserWindow.getAllWindows().find((w) => w._filoTabs));
  });
  await expect.poll(async () => (await statoDi(app, page, '.sn-popup'))?.testo ?? '', { timeout: 10_000 }).toContain('il tuo profilo su un servizio');
  const grassetto = await statoDi(app, page, '.sn-popup strong');
  expect(grassetto && grassetto.visibile && grassetto.testo).toBe('account');
});

// Il menu di riserva è una finestra a sé, fuori dalla pagina: le sue voci si leggono e si scelgono da lì.
const vociDiRiserva = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && x.webContents.getURL().startsWith('data:text/html'));
  return w ? w.webContents.executeJavaScript("[...document.querySelectorAll('.item .lbl')].map((n) => n.textContent)") : [];
});
const scegliDiRiserva = (app, voce) => app.evaluate(({ BrowserWindow }, v) => {
  const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && x.webContents.getURL().startsWith('data:text/html'));
  return w.webContents.executeJavaScript(`[...document.querySelectorAll('button.item')].find((b) => b.textContent.trim() === ${JSON.stringify(v)}).click()`);
}, voce);
const rompiIlMenu = (app, origine) => app.evaluate(({ webContents }, o) => {
  const wc = webContents.getAllWebContents().filter((w) => String(w.getURL()).startsWith(o)).pop();
  return wc.executeJavaScriptInIsolatedWorld(999, [{ code: "SN_MENU.open = () => { throw new Error('prova #1122'); }; true" }]);
}, origine);

test('se il menu di Filo non si costruisce compare quello di riserva, e le sue voci funzionano', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  await rompiIlMenu(app, testServer.origin);

  await page.locator('#email').click({ button: 'right' });
  await expect.poll(() => vociDiRiserva(app), { timeout: 5000 }).toEqual(expect.arrayContaining(['Seleziona tutto', 'Ricarica']));
  await expect(menuDi(page).locator('.sn-menu')).toHaveCount(0);

  await scegliDiRiserva(app, 'Seleziona tutto');
  await expect.poll(() => page.evaluate(() => {
    const el = document.getElementById('email');
    return document.activeElement === el && el.selectionStart === 0 && el.selectionEnd === el.value.length;
  })).toBe(true);
});

test('il menu di riserva su un collegamento lo apre e lo copia', async ({ app, openTab, testServer }) => {
  const meta = testServer.html('<p>destinazione</p>');
  const page = await testServer.openReady(openTab, HTML.replace('</body>', `<a id="link" href="${meta}">vai avanti</a></body>`));
  await rompiIlMenu(app, testServer.origin);

  await page.locator('#link').click({ button: 'right' });
  await expect.poll(() => vociDiRiserva(app), { timeout: 5000 }).toEqual(expect.arrayContaining(['Apri in nuova tab', 'Copia l\'indirizzo', 'Ricarica']));
  const avvisi = await spiaAvvisiDellaBarra(app);
  await scegliDiRiserva(app, 'Copia l\'indirizzo');
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(meta);
  await expect.poll(avvisi.testi).toEqual(['Copiato negli appunti']);

  // Gli appunti che non si lasciano scrivere: lo dice, invece di far credere che la copia ci sia (#2294.1).
  await app.evaluate(({ clipboard }) => { globalThis.__scriviVero = clipboard.write; clipboard.write = async () => { throw new Error('occupati'); }; });
  await page.locator('#link').click({ button: 'right' });
  await expect.poll(() => vociDiRiserva(app), { timeout: 5000 }).toContain('Copia l\'indirizzo');
  await scegliDiRiserva(app, 'Copia l\'indirizzo');
  await expect.poll(avvisi.testi).toEqual(['Copiato negli appunti', 'Gli appunti non si sono lasciati scrivere: riprova']);
  await app.evaluate(({ clipboard }) => { clipboard.write = globalThis.__scriviVero; });

  await page.locator('#link').click({ button: 'right' });
  await expect.poll(() => vociDiRiserva(app), { timeout: 5000 }).toContain('Apri in nuova tab');
  await scegliDiRiserva(app, 'Apri in nuova tab');
  await expect.poll(() => app.evaluate(({ webContents }, u) => webContents.getAllWebContents().some((w) => w.getURL() === u), meta)).toBe(true);
});

test('«Copia immagine» del menu di riserva porta i pixel, l\'indirizzo e il collegamento attorno, e la voce entra in cronologia', async ({ app, openTab, testServer }) => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR42mO4Y2NEEmIY1TCqYfhqAAAatkoQSZYreAAAAABJRU5ErkJggg==', 'base64');
  const foto = testServer.asset(png, 'image/png');
  const page = await testServer.openReady(openTab, HTML.replace('</body>', `<a href="https://esempio.test/galleria"><img id="foto" src="${foto}" alt="Un quadro" width="120" height="120"></a></body>`));
  await page.waitForFunction(() => document.getElementById('foto').complete);
  await rompiIlMenu(app, testServer.origin);
  await app.evaluate(({ clipboard }) => clipboard.writeText('quello di prima'));

  await page.locator('#foto').click({ button: 'right' });
  await expect.poll(() => vociDiRiserva(app), { timeout: 5000 }).toContain('Copia immagine');
  await scegliDiRiserva(app, 'Copia immagine');
  await expect.poll(() => app.evaluate(async ({ clipboard }) => [await clipboard.has('image/png'), await clipboard.readText()])).toEqual([true, foto]);
  expect(await htmlNegliAppunti(app)).toContain(`<a href="https://esempio.test/galleria"><img src="${foto}" alt="Un quadro"></a>`);
  const immagini = () => app.evaluate(async () => (await globalThis.__filoAppunti.leggi()).filter((v) => v.type === 'image').map((v) => [v.da, v.html]));
  await expect.poll(immagini).toEqual([[`sito:${new URL(page.url()).hostname}`, expect.stringContaining(foto)]]);
  // La guardia non la prende per una copia nuova.
  await page.waitForTimeout(2_200);
  expect(await immagini()).toHaveLength(1);
});

// Ogni tasto destro dell'utente apre un menu: anche quando quello di Filo non parte senza un guasto (verifica #1122, r1).
const riservaAperta = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .some((x) => !x.isDestroyed() && x.isVisible() && x.webContents.getURL().startsWith('data:text/html')));

test('col menu di Filo che si apre, quello di riserva non compare', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  await page.locator('#paragraph').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
  await page.waitForTimeout(1200);
  expect(await riservaAperta(app)).toBe(false);
});

test('tasto destro mentre la pagina carica ancora: compare il menu di riserva', async ({ app, shell }) => {
  let rilascia;
  const lento = new Promise((r) => { rilascia = r; });
  const srv = http.createServer(async (req, res) => {
    if (req.url === '/lento.js') { await lento; res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end(''); return; }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<!doctype html><body style="padding:40px"><p id="p" style="font-size:30px">Testo che compare subito</p><script src="/lento.js"></script></body>');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const url = `http://127.0.0.1:${srv.address().port}/`;
    await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    let page = null;
    await expect.poll(() => { page = app.windows().find((w) => w.url().startsWith(url)); return !!page; }, { timeout: 10000 }).toBe(true);
    await page.locator('#p').waitFor();
    await page.locator('#p').click({ button: 'right' });
    await expect.poll(() => vociDiRiserva(app), { timeout: 5000 }).toContain('Ricarica');
  } finally { rilascia(); srv.close(); }
});

test('Shift + tasto destro: compare il menu di riserva, ma non sopra il menu della pagina', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML.replace('</body>', `<div id="suo" style="padding:20px">menu suo</div>
    <script>document.getElementById('suo').addEventListener('contextmenu', (e) => { e.preventDefault(); e.target.dataset.aperto = '1'; });</script></body>`));
  await page.keyboard.down('Shift');
  await page.locator('#suo').click({ button: 'right' });
  await page.keyboard.up('Shift');
  await expect(page.locator('#suo')).toHaveAttribute('data-aperto', '1');
  await page.waitForTimeout(1200);
  expect(await riservaAperta(app)).toBe(false);

  await page.keyboard.down('Shift');
  await page.locator('#email').click({ button: 'right' });
  await page.keyboard.up('Shift');
  await expect.poll(() => vociDiRiserva(app), { timeout: 5000 }).toContain('Seleziona tutto');
  await expect(menuDi(page).locator('.sn-menu')).toHaveCount(0);
});

test('su un sito dove Filo è spento il tasto destro apre il menu di riserva', async ({ app, openTab, testServer }) => {
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ blocklist: ['127.0.0.1'] }); });
  const page = await openTab(testServer.html(HTML));
  await page.waitForFunction(() => document.readyState === 'complete');
  await page.waitForTimeout(500);
  await page.locator('#paragraph').click({ button: 'right' });
  await expect.poll(() => vociDiRiserva(app), { timeout: 5000 }).toContain('Ricarica');
  await expect(menuDi(page).locator('.sn-menu')).toHaveCount(0);
});
