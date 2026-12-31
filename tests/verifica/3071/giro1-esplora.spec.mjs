// Esplorazione del giro 1 di #3071: la riga con la pagina di partenza nel dettaglio di Gestione.
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDiFilo, paginaDelloStrato } from '../../helpers/riquadri.mjs';
import { menuDi, davanti } from '../../helpers/menuContestuale.mjs';

test.use({ envInPiu: { FILO_PAGINA_PRONTA: '1' } });
const SH = '/tmp/filo-lavori/shots-3071';
mkdirSync(SH, { recursive: true });

let server; let base; const visite = [];
test.beforeAll(async () => {
  server = createServer((req, res) => {
    visite.push(req.url);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><title>Scarpe</title><h1>Scarpe da corsa</h1><p>Prodotto numero 123 del negozio.</p>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.afterAll(async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); });

const fbDi = (o) => ({ _id: 'v3071', seq: 3071, subSeq: 0, text: 'Il tasto destro qui non traduce', name: 'Tasto destro', clientId: 'tester', createdAt: '2026-12-09T10:00:00Z', status: 'todo', ...o });
async function apri(page, fb) {
  await page.evaluate((f) => { window.__mgTest.setAdmin(true); window.__mgTest.setData([f]); window.__mgTest.setTab('queue'); window.__mgTest.openDetail(f._id); }, fb);
}
const schede = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs?.tabs || []).map((t) => t.view.webContents.getURL())));

test('giro intero: invio dal sito, riga, hover, tasto destro, trascinamento, clic', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await app.evaluate(() => { globalThis.__p = []; globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__p.push(p); return { id: 'x', seq: 1, failed: [] }; }; });
  const url = `${base}/scarpe/123?taglia=42&nome=Rossi`;
  const sito = await openTab(url);
  await sito.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await nelMondoDiFilo(app, sito, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, sito);
  await strato.locator('.sn-fb-text').fill('Il tasto destro qui non traduce');
  await strato.locator('.sn-fb-send').click();
  await expect.poll(() => app.evaluate(() => globalThis.__p.length), { timeout: 15_000 }).toBe(1);
  const p = await app.evaluate(() => globalThis.__p[0]);
  console.log('PARTITO', JSON.stringify({ url: p.url, ua: p.userAgent }));

  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => !!window.__mgTest);
  const prima = visite.length;
  await apri(page, fbDi({ url: p.url, userAgent: p.userAgent }));
  const riga = page.locator('#mgDetailHead .mg-origine, .mg-origine').first();
  await expect(riga).toBeVisible();
  console.log('RIGA', await riga.innerText(), '| href', await riga.getAttribute('href'));
  await page.screenshot({ path: `${SH}/01-sito.png` });
  await riga.hover();
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `${SH}/02-hover.png` });
  console.log('HOVER', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.sn-tip,[class*=tooltip],[role=tooltip]')].map((x) => x.innerText))), JSON.stringify(await riga.evaluate((e) => [e.title, e.dataset.tip])));
  console.log('VISITE DOPO HOVER', visite.length - prima);

  await davanti(app, page);
  await riga.click({ button: 'right' });
  const m = menuDi(page);
  await expect(m.principale).toBeVisible();
  await page.waitForTimeout(1500);
  console.log('MENU', JSON.stringify(await m.vociScritte()));
  console.log('VISITE DOPO TASTO DESTRO', visite.length - prima);
  await m.superficie.screenshot({ path: `${SH}/03-menu.png` });
  await m.scegli('Copia link').catch((e) => console.log('NIENTE COPIA LINK', e.message.slice(0, 200)));
  await page.waitForTimeout(400);
  console.log('APPUNTI', await app.evaluate(({ clipboard }) => clipboard.readText()));
  await page.keyboard.press('Escape');

  const dt = await riga.evaluate((el) => { const d = new DataTransfer(); el.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: d })); const o = {}; for (const t of d.types) o[t] = d.getData(t); return o; });
  console.log('DRAG', JSON.stringify(dt));

  // Ciò che si stava scrivendo resta dopo il clic.
  const bozza = page.locator('textarea:visible').first();
  const ce = await bozza.count();
  if (ce) await bozza.fill('bozza a metà');
  const n = (await schede(app)).length;
  await riga.click();
  await expect.poll(() => visite.filter((u) => u === '/scarpe/123?taglia=42&nome=Rossi').length, { timeout: 10_000 }).toBeGreaterThan(1);
  await expect.poll(async () => (await schede(app)).length).toBe(n + 1);
  console.log('SCHEDE', JSON.stringify(await schede(app)), 'bozza', ce ? await bozza.inputValue() : 'nessuna', await page.evaluate(() => document.querySelector('.mg-origine')?.innerText));
});

test('casi: pagine di Filo, senza indirizzo, lunghissimo, inganni', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => !!window.__mgTest);
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
  const casi = {
    vuoto: '', assente: undefined,
    preferenze: 'filo://preferences/preferences.html#sec-pannello', home: 'filo://newtab/', dash: 'filo://dashboard/dashboard.html',
    editor: 'filo://editor/editor.html?id=abc', manage: 'filo://manage/manage.html', shell: 'filo://shell/index.html', ignota: 'filo://pippo/x.html',
    errore: `filo://error/error.html?url=${encodeURIComponent('https://negozio.it/a?b=1')}`,
    lungo: `https://negozio.it/${'categoria/'.repeat(300)}?x=1`, sitolungo: `https://${'sotto.'.repeat(20)}vero-sito.example/x`,
    esca: 'https://filo.app/guida@estraneo.example/accedi', esca2: 'https://filo.app%2Fguida:x@estraneo.example/accedi',
    file: 'file:///C:/Users/Mario Rossi/doc.html', js: 'javascript:alert(document.cookie)', data: 'data:text/html,<script>alert(1)</script>', testo: 'boh non so <img src=x onerror="window.__xss=1">',
    attr: 'https://a.example/"onmouseover="window.__xss=1"x=', rtl: 'https://a.example/\u202Egnp.exe', idn: 'https://аррӏе.com/login', about: 'about:blank', view: 'view-source:https://a.example/',
    ip: 'http://192.168.1.1/admin?reboot=1', accenti: 'https://it.wikipedia.org/wiki/Città_di_Castello',
  };
  for (const [nome, url] of Object.entries(casi)) {
    await apri(page, fbDi({ url, userAgent: UA }));
    const r = await page.evaluate(() => {
      const e = document.querySelector('.mg-origine'); if (!e) return null;
      const b = e.getBoundingClientRect();
      return { tag: e.tagName, testo: e.innerText.slice(0, 120), href: (e.getAttribute('href') || '').slice(0, 90), hover: (e.title || e.dataset.tip || '').slice(0, 160), h: b.height, w: b.width, padre: e.parentElement.getBoundingClientRect().width, cur: getComputedStyle(e).cursor };
    });
    console.log('CASO', nome, JSON.stringify(r));
    if (['preferenze', 'lungo', 'sitolungo', 'js', 'vuoto', 'testo', 'accenti'].includes(nome)) await page.screenshot({ path: `${SH}/c-${nome}.png` });
  }
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  for (const [ua, n] of [['', 'vuoto'], ['Filo desktop 0.3.7', 'filo'], ['curl/8', 'curl']]) {
    await apri(page, fbDi({ url: casi.preferenze, userAgent: ua }));
    console.log('UA', n, JSON.stringify(await page.evaluate(() => document.querySelector('.mg-origine').title || document.querySelector('.mg-origine').dataset.tip)));
  }
  // Pagina di Filo: il clic la apre.
  await apri(page, fbDi({ url: casi.preferenze, userAgent: UA }));
  await page.locator('.mg-origine').click();
  await expect.poll(async () => (await schede(app)).some((u) => u.startsWith('filo://preferences'))).toBe(true);
  await davanti(app, page);
  await apri(page, fbDi({ url: casi.home, userAgent: UA }));
  const quante = (await schede(app)).length;
  await page.locator('.mg-origine').click();
  await expect.poll(async () => (await schede(app)).length).toBe(quante + 1);
  console.log('SCHEDE', JSON.stringify(await schede(app)));
  await davanti(app, page);
  // Stati diversi e tema scuro.
  for (const status of ['done', 'archived', 'attack', 'spam', 'unlabeled', 'clarify']) {
    await page.evaluate((f) => { window.__mgTest.setData([f]); window.__mgTest.openDetail(f._id); }, fbDi({ status, url: casi.errore, userAgent: UA }));
    console.log('STATO', status, await page.evaluate(() => document.querySelector('.mg-origine')?.innerText));
  }
  await page.evaluate(() => { document.documentElement.dataset.snTheme = 'dark'; document.body.dataset.snTheme = 'dark'; });
  await apri(page, fbDi({ url: casi.lungo, userAgent: UA }));
  await page.screenshot({ path: `${SH}/04-scuro.png` });
});
