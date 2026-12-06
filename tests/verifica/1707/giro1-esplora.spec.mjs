// Esplorazione della verifica #1707, giro 1.

import { readFileSync, existsSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SITO = 'sotto.esclusi-1707.test';
const RADICE = 'esclusi-1707.test';
test.use({ hostInPiu: [SITO, RADICE] });

const CAMPI = '<div id="ce" contenteditable="true" style="font:16px sans-serif;padding:8px;width:360px;height:60px;border:1px solid #999">Ciao,</div>'
  + '<input id="in" style="font:16px sans-serif;width:360px;margin-top:12px;display:block" value="Riga ">'
  + '<textarea id="ta" style="font:16px sans-serif;width:360px;height:50px;margin-top:12px;display:block">Testo </textarea>';

const SIGILLATO = `<!doctype html><html><head><meta charset="utf-8"><title>Blocco sigillato</title></head>
<body style="margin:0;padding:20px">
  <div id="fuori">${CAMPI.replace('id="ce"', 'id="ce-fuori"').replace('id="in"', 'id="in-fuori"').replace('id="ta"', 'id="ta-fuori"')}</div>
  <div id="host" style="margin-top:24px"></div>
  <script>
    const r = document.getElementById('host').attachShadow({ mode: 'closed' });
    r.innerHTML = ${JSON.stringify(CAMPI)};
    window.__dentro = () => ({ ce: r.getElementById('ce').innerHTML, in: r.getElementById('in').value, ta: r.getElementById('ta').value });
    window.__rect = (id) => { const b = r.getElementById(id).getBoundingClientRect(); return { x: b.left + 300, y: b.top + 14 }; };
  </script>
</body></html>`;

const verbi = (page) => menuDi(page).locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia [data-sn-verbo]')
  .evaluateAll((els) => els.map((e) => e.getAttribute('data-sn-verbo')));

test('471 tasto destro diretto (senza clic prima) nel blocco sigillato: Incolla scrive', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SIGILLATO);
  const menu = menuDi(page);
  for (const [id, atteso] of [['in', 'Riga appunti'], ['ta', 'Testo appunti'], ['ce', 'Ciao,appunti']]) {
    await app.evaluate(({ clipboard }) => clipboard.writeText('appunti'));
    await page.mouse.click(700, 10);
    const p = await page.evaluate((x) => window.__rect(x), id);
    const t0 = Date.now();
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await expect(menu.principale).toBeVisible();
    await expect(menu.incolla, id).toBeVisible();
    console.log('apertura', id, Date.now() - t0);
    await menu.incolla.click();
    await expect.poll(() => page.evaluate((x) => window.__dentro()[x], id), { timeout: 5000, message: id }).toContain(atteso);
  }
});

test('471 le stesse icone dentro e fuori dal blocco', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SIGILLATO);
  const menu = menuDi(page);
  const esito = {};
  for (const id of ['in', 'ta', 'ce']) {
    await page.locator(`#${id}-fuori`).click();
    await page.locator(`#${id}-fuori`).click({ button: 'right' });
    await expect(menu.incolla).toBeVisible();
    await page.waitForTimeout(300);
    const fuori = await verbi(page);
    await page.keyboard.press('Escape');
    const p = await page.evaluate((x) => window.__rect(x), id);
    await page.mouse.click(p.x, p.y);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await expect(menu.incolla).toBeVisible();
    await page.waitForTimeout(300);
    const dentro = await verbi(page);
    await page.keyboard.press('Escape');
    esito[id] = { fuori, dentro };
  }
  console.log(JSON.stringify(esito));
  for (const id of Object.keys(esito)) expect(esito[id].dentro, id).toEqual(esito[id].fuori);
});

test('471 un\'immagine negli appunti: fuori si incolla, dentro?', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SIGILLATO);
  const menu = menuDi(page);
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC';
  await app.evaluate(async ({ clipboard, ClipboardItem, nativeImage }, u) => {
    const png = nativeImage.createFromDataURL(u).toPNG();
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
  }, PNG);
  await page.locator('#ce-fuori').click();
  await page.locator('#ce-fuori').click({ button: 'right' });
  await expect(menu.incolla).toBeVisible();
  await menu.incolla.click();
  await page.waitForTimeout(1500);
  const fuori = await page.locator('#ce-fuori').innerHTML();
  const p = await page.evaluate(() => window.__rect('ce'));
  await page.mouse.click(p.x, p.y);
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await expect(menu.principale).toBeVisible();
  const conIncolla = await menu.incolla.count();
  if (conIncolla) await menu.incolla.click();
  await page.waitForTimeout(1500);
  console.log(JSON.stringify({ fuori, conIncolla, dentro: (await page.evaluate(() => window.__dentro())).ce }));
});

test('471 tempi: bottone col fuoco contro testo, e bottone del blocco col campo del blocco a fuoco', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SIGILLATO.replace('<div id="host"', '<button id="bt" style="display:block;width:200px;height:40px">Bottone</button><div id="host"')
    .replace('r.innerHTML = ', "r.innerHTML = '<button id=\"bb\" style=\"width:200px;height:40px\">Nel blocco</button>' + "));
  const menu = menuDi(page);
  const tempi = {};
  const misura = async (nome, fai) => {
    const v = [];
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Escape');
      await fai();
      const t0 = Date.now();
      await page.locator('#bt').click({ button: 'right' }).catch(() => {});
      await expect(menu.principale).toBeVisible();
      v.push(Date.now() - t0);
    }
    tempi[nome] = v;
  };
  await misura('senza fuoco', async () => { await page.mouse.click(700, 10); });
  await misura('col fuoco', async () => { await page.locator('#bt').focus(); });
  console.log('tempi', JSON.stringify(tempi));
  await page.keyboard.press('Escape');
  const pin = await page.evaluate(() => window.__rect('in'));
  await page.mouse.click(pin.x, pin.y);
  const pb = await page.evaluate(() => window.__rect('bb'));
  await page.mouse.click(pb.x - 200, pb.y, { button: 'right' });
  await expect(menu.principale).toBeVisible();
  await page.waitForTimeout(500);
  console.log('bottone del blocco incolla:', await menu.incolla.count());
});

// #589.2 su sottodominio, e sui bersagli diversi dal testo.
const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>Pagina 1707</title></head>
<body style="padding:40px;font:16px sans-serif"><p id="testo">Un paragrafo qualunque.</p>
<p><a id="link" href="/altro">un collegamento</a></p><input id="campo" value="scrivi">
<iframe id="fr" srcdoc="<p id=dentro style='font:16px sans-serif'>testo nel riquadro</p>" style="width:300px;height:80px"></iframe></body></html>`;

const finestraDiRiserva = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .some((x) => !x.isDestroyed() && x.isVisible() && x.webContents.getURL().startsWith('data:text/html')));

test('589.2 escluso il sito padre, la scheda sul sottodominio perde il menu su testo, link, campo, selezione e riquadro', async ({ app, shell, openTab, testServer }) => {
  const page = await openTab(testServer.html(PAGINA).replace('127.0.0.1', SITO));
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  const scheda = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await page.locator('#testo').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible({ timeout: 5000 });
  await page.keyboard.press('Escape');

  const altro = await openTab('filo://options/altro.html');
  const casella = altro.locator('#blocklist');
  await expect(casella).toHaveValue('', { timeout: 8000 });
  await casella.fill(RADICE);
  await altro.locator('#h-blocklist').click();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).blocklist)).toEqual([RADICE]);
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), scheda);
  await page.waitForTimeout(300);

  const bersagli = {
    testo: () => page.locator('#testo').click({ button: 'right' }),
    link: () => page.locator('#link').click({ button: 'right' }),
    campo: async () => { await page.locator('#campo').click(); await page.locator('#campo').click({ button: 'right' }); },
    selezione: async () => { await page.locator('#testo').dblclick(); await page.locator('#testo').click({ button: 'right' }); },
    riquadro: () => page.frameLocator('#fr').locator('#dentro').click({ button: 'right' }),
  };
  const esito = {};
  for (const [nome, fai] of Object.entries(bersagli)) {
    await fai();
    await page.waitForTimeout(800);
    esito[nome] = { filo: await menuDi(page).locator('.sn-menu').count(), riserva: await finestraDiRiserva(app) };
    await page.keyboard.press('Escape');
    await page.mouse.click(700, 400);
  }
  console.log(JSON.stringify(esito));
  for (const [nome, v] of Object.entries(esito)) expect(v.filo, nome).toBe(0);
});

// #975.1 con jQuery vero (3.6.1 del sistema, solo esplorazione).
const JQ = '/usr/share/javascript/jquery/jquery.min.js';
const MENU_CSS = '#menu-suo { position: fixed; width: 160px; height: 120px; background: #eee; border: 1px solid #999 } .riga { width: 420px; padding: 8px; border-bottom: 1px solid #ccc }';

test('975.1 jQuery vero: gestore delegato sulle righe', async ({ openTab, testServer }) => {
  test.skip(!existsSync(JQ), 'jQuery non c\'è');
  const src = testServer.asset(readFileSync(JQ), 'text/javascript');
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><meta property="og:site_name" content="Posta jQuery">
<style>${MENU_CSS}</style><script src="${src}"></script></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <div class="riga" id="riga1">Mario · Riunione</div><div class="riga" id="riga2">Lucia · Foto</div>
  <p id="testo">Testo del messaggio.</p><div id="menu-suo" hidden>menu della posta</div>
<script>
  window.aperture = 0;
  $(document).on('click dblclick mousedown mouseup mouseover mouseout keydown keyup focusin', function () {});
  $(document).on('contextmenu', '.riga', function (e) { $('#menu-suo').css({ left: e.clientX, top: e.clientY }).prop('hidden', false); window.aperture++; return false; });
  $(document).on('click', function () { $('#menu-suo').prop('hidden', true); });
</script></body></html>`);
  await page.locator('#riga1').click({ button: 'right' });
  const voce = menuDi(page).locator('.sn-menu-griglia [data-sn-verbo="siteMenu"]', { hasText: /^Menu di/ });
  await expect(voce).toHaveText(['Menu di Posta jQuery']);
  expect(await page.evaluate(() => window.aperture)).toBe(0);
  await voce.click();
  await expect(page.locator('#menu-suo')).toBeVisible();
});

test('975.1 gestore unico legato con bind (classe che smista per tipo)', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><meta property="og:site_name" content="App bind">
<style>${MENU_CSS}</style></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <div id="area" style="width:420px;height:200px;background:#cde">la tela</div><div id="menu-suo" hidden>menu</div>
<script>
  window.aperture = 0;
  class Eventi {
    constructor() {
      this.h = this.handleEvent.bind(this);
      ['click', 'dblclick', 'mousedown', 'mouseup', 'mouseover', 'mouseout', 'keydown', 'keyup', 'focusin', 'contextmenu'].forEach((t) => document.addEventListener(t, this.h));
    }
    handleEvent(e) { const f = this['on' + e.type]; if (f) f.call(this, e); }
    oncontextmenu(e) { e.preventDefault(); const m = document.getElementById('menu-suo'); m.style.left = e.clientX + 'px'; m.style.top = e.clientY + 'px'; m.hidden = false; window.aperture++; }
    onclick() { document.getElementById('menu-suo').hidden = true; }
  }
  new Eventi();
</script></body></html>`);
  await page.locator('#area').click({ button: 'right', position: { x: 60, y: 50 } });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
  const voce = menuDi(page).locator('.sn-menu-griglia [data-sn-verbo="siteMenu"]', { hasText: /^Menu di/ });
  await expect(voce).toHaveText(['Menu di App bind']);
});

const riservaAperta = finestraDiRiserva;
const POSTA_TABELLA = `<!doctype html><html><head><meta charset="utf-8"><meta property="og:site_name" content="Posta tabella">
<style>#menu-suo { position: fixed; width: 160px; height: 120px; background: #eee; border: 1px solid #999 } td { padding: 6px }</style>
<script>
  document.addEventListener('contextmenu', function (e) {
    if (!(e.target.closest && e.target.closest('#lista tr'))) return;
    e.preventDefault();
    var m = document.getElementById('menu-suo'); m.style.left = e.clientX + 'px'; m.style.top = e.clientY + 'px'; m.hidden = false;
  });
  document.addEventListener('click', function () { document.getElementById('menu-suo').hidden = true; });
</script></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <table id="lista"><tr><td id="r1">Mario</td><td>Riunione di domani</td></tr><tr><td id="r2">Lucia</td><td>Le foto</td></tr></table>
  <div id="msg"><table><tr><td id="corpo">Ciao Mario, ecco il testo del messaggio in una mail fatta a tabella.</td></tr></table></div>
  <div id="menu-suo" hidden>menu della posta</div>
</body></html>`;

test('975.1 posta a tabella: dopo un clic a vuoto sul messaggio la voce resta sulle righe', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, POSTA_TABELLA);
  const voce = menuDi(page).locator('.sn-menu-griglia [data-sn-verbo="siteMenu"]', { hasText: /^Menu di/ });
  await page.locator('#corpo').click({ button: 'right' });
  await expect(voce).toHaveText(['Menu di Posta tabella']);
  await voce.click();
  await expect.poll(() => riservaAperta(app), { timeout: 5000 }).toBe(true);
  await page.keyboard.press('Escape');
  await page.locator('#r1').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
  await expect(voce).toHaveText(['Menu di Posta tabella']);
  await voce.click();
  await expect(page.locator('#menu-suo')).toBeVisible();
});

const SOLO_RIGHE = `<!doctype html><html><head><meta charset="utf-8"><meta property="og:site_name" content="Posta di prova">
<style>${MENU_CSS}</style>
<script>
  document.addEventListener('contextmenu', function (e) {
    if (!(e.target.closest && e.target.closest('.riga'))) return;
    e.preventDefault();
    var m = document.getElementById('menu-suo'); m.style.left = e.clientX + 'px'; m.style.top = e.clientY + 'px'; m.hidden = false;
  });
  document.addEventListener('click', function () { document.getElementById('menu-suo').hidden = true; });
</script></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <div class="riga" id="riga1">Mario · Riunione di domani</div>
  <p id="testo" style="width:420px">Il testo del messaggio aperto.</p>
  <div id="menu-suo" hidden>menu della posta</div>
</body></html>`;

test('975.1 dopo un clic a vuoto, tre scelte sulle righe portano la proposta', async ({ app, openTab, testServer, avvisi }) => {
  const page = await testServer.openReady(openTab, SOLO_RIGHE, { pubblico: true });
  const voce = menuDi(page).locator('.sn-menu-griglia [data-sn-verbo="siteMenu"]', { hasText: /^Menu di/ });
  await page.locator('#testo').click({ button: 'right' });
  await voce.click();
  await expect.poll(() => riservaAperta(app), { timeout: 5000 }).toBe(true);
  await page.keyboard.press('Escape');
  for (let i = 1; i <= 3; i++) {
    await page.locator('#riga1').click({ button: 'right' });
    await expect(voce).toHaveText(['Menu di Posta di prova']);
    await voce.click();
    await expect(page.locator('#menu-suo')).toBeVisible();
    await page.mouse.click(700, 500);
    await expect(page.locator('#menu-suo')).toBeHidden();
  }
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif.show', { hasText: 'sito-pubblico.test' })).toBeVisible({ timeout: 10_000 });
});
