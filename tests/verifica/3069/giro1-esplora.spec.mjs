// Esplorazione della verifica di #3069, giro 1: raccoglie misure e foto, non asserisce.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { statoDi } from '../../helpers/riquadri.mjs';
import { tastoDestro, aspettaMenu, apriEAspetta, fotoDelMenu } from '../../helpers/menuLinguetta.mjs';
import { mkdirSync } from 'node:fs';

const SHOTS = 'tests/.shots/v3069';
mkdirSync(SHOTS, { recursive: true });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVQImWP8z8DwnwEJMDKgAQYGAH8IBAFwbpVFAAAAAElFTkSuQmCC', 'base64');
function wav(secondi) {
  const dati = 8000 * secondi;
  const b = Buffer.alloc(44 + dati, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + dati, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(dati, 40);
  return b;
}

const riga = (menu) => menu.valuta(() => {
  const r = document.querySelector('.sn-menu:not(.sn-menu-sub) .sn-menu-nome');
  const root = document.querySelector('.sn-menu:not(.sn-menu-sub)');
  if (!r || !root) return null;
  const rr = root.getBoundingClientRect();
  const b = [...root.querySelectorAll('.sn-menu-row:not(.sn-menu-altro) > .sn-menu-row-btn')].filter((x) => x.getClientRects().length)
    .map((x) => x.getBoundingClientRect());
  return { testo: r.textContent, html: r.innerHTML, titolo: r.title, visibile: r.getClientRects().length > 0,
    w: rr.width, sin: Math.min(...b.map((x) => x.left)) - rr.left, des: rr.right - Math.max(...b.map((x) => x.right)),
    icone: b.length, verbi: [...root.querySelectorAll('.sn-menu-griglia .sn-menu-row-btn')].map((x) => `${x.dataset.snVerbo || '-'}:${x.getAttribute('aria-label')}`) };
});

async function apriMenu(page, menu, sel, nome) {
  await page.locator(sel).click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await page.waitForTimeout(250);
  const r = await riga(menu);
  if (nome) await menu.principale.screenshot({ path: `${SHOTS}/${nome}.png` }).catch(() => {});
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  return r;
}

test('esplora: riga a riposo e larghezza nei contesti', async ({ openTab, testServer }) => {
  const img = testServer.asset(PNG, 'image/png');
  const audio = testServer.asset(wav(65), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Ricetta &lt;b&gt;pane&lt;/b&gt; - YouTube</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:2400px">
  <p id="testo">Ciao 😀 mondo</p>
  <p><a id="mail" href="mailto:mario@esempio.it">scrivi</a> <a id="js" href="javascript:void(0)">js</a> <a id="lungo" href="https://esempio.it/${'a'.repeat(300)}?q=1">lungo</a></p>
  <p><input id="pw" type="password" placeholder="Parola d'ordine"> <input id="nominato" name="email"> <textarea id="ta" aria-label="Messaggio"></textarea></p>
  <video id="vid" src="${audio}" width="900" height="500" preload="auto" style="display:block;background:#222"></video>
  <img id="nessuno" src="${img}" width="20" height="20">
  </body></html>`);
  await page.waitForFunction(() => document.getElementById('vid').readyState >= 1);
  const menu = menuDi(page);
  const out = {};
  out.video = await apriMenu(page, menu, '#vid', 'video');
  out.mail = await apriMenu(page, menu, '#mail', 'mail');
  out.js = await apriMenu(page, menu, '#js', 'js');
  out.lungo = await apriMenu(page, menu, '#lungo', 'lungo');
  out.pw = await apriMenu(page, menu, '#pw', 'pw');
  out.nominato = await apriMenu(page, menu, '#nominato', 'nominato');
  out.ta = await apriMenu(page, menu, '#ta', 'ta');
  out.img = await apriMenu(page, menu, '#nessuno', 'img');
  await page.locator('#testo').selectText();
  out.sel = await apriMenu(page, menu, '#testo', 'sel');
  await page.evaluate(() => getSelection().removeAllRanges());
  await page.evaluate(() => { document.title = ''; });
  out.pagina = await apriMenu(page, menu, 'body', 'pagina-vuota');
  await page.evaluate(() => { document.title = '   '; });
  out.paginaSpazi = await apriMenu(page, menu, 'body', 'pagina-spazi');
  console.log('ESPLORA', JSON.stringify(out, null, 1));
});

test('esplora: passaggio, tastiera e larghezza', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><title>Pagina</title><body style="margin:0;padding:40px;font:16px sans-serif;height:2000px">
  <p><a id="vai" href="https://www.esempio.it/blog/articolo">un collegamento</a></p><p id="t">testo qui</p></body>`);
  const menu = menuDi(page);
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { nome: 'passaggio' } }));
  await page.waitForTimeout(500);
  await page.locator('#vai').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await page.waitForTimeout(300);
  const prima = menu.locator('.sn-menu-row:not(.sn-menu-altro) .sn-menu-row-btn').first();
  const b0 = await prima.boundingBox();
  const r0 = await riga(menu);
  await menu.principale.screenshot({ path: `${SHOTS}/passaggio-riposo.png` });
  // Tastiera: freccia a destra
  await menu.tastiera.press('ArrowRight');
  await page.waitForTimeout(200);
  const b1 = await prima.boundingBox();
  const r1 = await riga(menu);
  await menu.principale.screenshot({ path: `${SHOTS}/passaggio-tastiera.png` });
  // Il «+» aperto, al passaggio
  const piu = menu.locator('.sn-menu-row:not(.sn-menu-altro) .sn-menu-row-overflow');
  const hasPiu = await piu.count();
  let b2 = null; let r2 = null;
  if (hasPiu) {
    const pb = await piu.boundingBox();
    await menu.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2);
    await page.waitForTimeout(200);
    await menu.mouse.down(); await menu.mouse.up();
    await page.waitForTimeout(300);
    b2 = await prima.boundingBox();
    r2 = await riga(menu);
    await menu.principale.screenshot({ path: `${SHOTS}/passaggio-meno.png` });
  }
  await page.keyboard.press('Escape');
  console.log('PASSAGGIO', JSON.stringify({ b0, b1, b2, r0, r1, r2 }, null, 1));
});

test('esplora: linguetta, sempre e passaggio', async ({ app, shell, testServer }) => {
  const id = await apriEAspetta(app, testServer.html('<title>Una scheda col titolo</title><p>uno'));
  const leggi = () => app.evaluate(({ BrowserWindow }) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    return m ? m.webContents.executeJavaScript(`JSON.stringify({ nome: document.querySelector('.nome')?.textContent, vis: !!document.querySelector('.nome')?.getClientRects().length,
      celle: [...document.querySelectorAll('.griglia .cella')].map((c) => c.getAttribute('aria-label') + '|' + (c.querySelector('svg')?.innerHTML || '').slice(0, 40) + '|' + getComputedStyle(c, '::after').content),
      menu: (() => { const r = document.querySelector('.menu').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })(),
      prima: (() => { const r = document.querySelector('.griglia .cella').getBoundingClientRect(); return [r.left, r.top]; })() })`) : null;
  });
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  const sempre = JSON.parse(await leggi());
  await fotoDelMenu(app, `${SHOTS}/linguetta-sempre.png`);
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) if (w.webContents.getURL().startsWith('data:text/html') && w.isVisible()) w.hide(); });
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { nome: 'passaggio' } }));
  await new Promise((r) => setTimeout(r, 500));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  await new Promise((r) => setTimeout(r, 400));
  const pass0 = JSON.parse(await leggi());
  await fotoDelMenu(app, `${SHOTS}/linguetta-passaggio.png`);
  await app.evaluate(({ BrowserWindow }) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    m.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Right' }); m.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Right' });
  });
  await new Promise((r) => setTimeout(r, 400));
  const pass1 = JSON.parse(await leggi());
  await fotoDelMenu(app, `${SHOTS}/linguetta-passaggio-tasto.png`);
  console.log('LINGUETTA', JSON.stringify({ sempre, pass0, pass1 }, null, 1));
});

test('esplora: barra laterale Chiedi a Filo, tasto accanto', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<title>X</title><p>x');
  const r = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const b = w._filoTabs.barra;
    return JSON.stringify(b._iconaAiuto('help', {}));
  });
  console.log('BARRA', r);
});

test('esplora: avviso su copia indirizzo collegamento', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><title>Pagina</title><body style="padding:40px"><p><a id="vai" href="https://www.esempio.it/blog/articolo">un collegamento</a></p></body>`);
  const menu = menuDi(page);
  await page.locator('#vai').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await page.waitForTimeout(600);
  await menu.locator('.sn-menu-griglia [data-sn-verbo="share"]').click();
  const t = [];
  for (let i = 0; i < 16; i++) { t.push((await statoDi(app, page, '.sn-toast'))?.testo || ''); await page.waitForTimeout(250); }
  console.log('AVVISO', JSON.stringify(t), await app.evaluate(({ clipboard }) => clipboard.readText()));
});
