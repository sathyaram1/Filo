// Esplorazione della verifica #3069: si cancella prima della critica.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const SHOTS = 'tests/.shots';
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
const out = {};
const salva = () => writeFileSync(`${SHOTS}/v3069-esplora.json`, JSON.stringify(out, null, 1));

const stato = (menu) => menu.valuta(() => {
  const root = document.querySelector('.sn-menu:not(.sn-menu-sub)');
  if (!root) return null;
  const r = root.getBoundingClientRect();
  const btns = [...root.querySelectorAll('.sn-menu-griglia .sn-menu-row-btn')].filter((x) => x.getClientRects().length);
  const b = btns.map((x) => x.getBoundingClientRect());
  const nome = root.querySelector('.sn-menu-nome');
  return {
    icone: btns.map((x) => `${x.getAttribute('aria-label')}|${x.getAttribute('data-sn-verbo')}|v${x.getAttribute('data-sn-varianti')}`),
    nome: nome ? nome.textContent : null, nomeTitle: nome ? nome.getAttribute('title') : null,
    nomeVisibile: !!(nome && nome.getClientRects().length && nome.getBoundingClientRect().height > 0),
    largo: r.width, alto: r.height, top: r.top,
    sinistra: Math.min(...b.map((x) => x.left)) - r.left, destra: r.right - Math.max(...b.map((x) => x.right)),
    primaIcona: b[0] ? { x: b[0].left, y: b[0].top } : null,
    html: root.outerHTML.length,
  };
});

async function pagina(openTab, testServer, titolo = 'Pane fatto in casa senza impastare: la ricetta facile') {
  const img = testServer.asset(PNG, 'image/png');
  const audio = testServer.asset(wav(65), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>${titolo}</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:2600px">
  <p id="testo">Questo è un paragrafo con parecchie parole da selezionare per vedere cosa dice la riga del nome a riposo.</p>
  <a id="link" href="https://www.esempio.it/ricette/pane/fatto-in-casa?x=1" style="display:inline-block;padding:8px">un collegamento</a>
  <p><input id="campo" name="cognome" placeholder="Il tuo cognome" style="width:300px"></p>
  <img id="foto" src="${img}" width="160" height="90" alt="Un gatto rosso">
  <audio id="aud" src="${audio}" controls preload="auto" style="display:block"></audio>
  <video id="film" src="${audio}" title="Il mio filmato" width="700" height="300" preload="auto" style="display:block;background:#222"></video>
  </body></html>`);
  await page.waitForFunction(() => document.getElementById('film').readyState >= 1 && document.getElementById('foto').complete);
  return page;
}

async function apri(page, sel, nomeShot) {
  const menu = menuDi(page);
  await page.locator(sel).click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await page.waitForTimeout(300);
  await menu.principale.screenshot({ path: `${SHOTS}/v3069-e-${nomeShot}.png` }).catch(() => {});
  return { menu, s: await stato(menu) };
}

test('esplora contesti', async ({ app, openTab, testServer }) => {
  const page = await pagina(openTab, testServer);
  for (const [sel, n] of [['#film', 'film'], ['#aud', 'audio'], ['#link', 'link'], ['#foto', 'foto'], ['#campo', 'campo'], ['body', 'pagina']]) {
    const { menu, s } = await apri(page, sel, n);
    out[n] = s;
    // «+» aperto
    if (await menu.piu.count()) {
      out[n].piuChiuso = await menu.piu.getAttribute('aria-label');
      await menu.piu.click();
      await page.waitForTimeout(300);
      out[n].piuAperto = await menu.piu.getAttribute('aria-label');
      await menu.principale.screenshot({ path: `${SHOTS}/v3069-e-${n}-piu.png` }).catch(() => {});
      out[n].dopoPiu = await stato(menu);
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    salva();
  }
  // selezione
  await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('testo')); getSelection().removeAllRanges(); getSelection().addRange(r); });
  const sel = await apri(page, '#testo', 'selezione');
  out.selezione = sel.s;
  await page.keyboard.press('Escape');
  salva();
});

test('esplora appunti', async ({ app, openTab, testServer }) => {
  const page = await pagina(openTab, testServer);
  const leggi = () => app.evaluate(({ clipboard }) => clipboard.readText());
  const scrivi = (t) => app.evaluate(({ clipboard }, t) => clipboard.writeText(t), t);
  for (const [s, n] of [['#link', 'link'], ['#film', 'film'], ['body', 'pagina']]) {
    await scrivi('vuoto');
    const { menu } = await apri(page, s, `${n}-share`);
    const share = menu.icona('share');
    out[`share_${n}`] = { c: await share.count() };
    if (out[`share_${n}`].c) {
      await share.first().click();
      await page.waitForTimeout(800);
      out[`share_${n}`].appunti = await leggi();
      await page.screenshot({ path: `${SHOTS}/v3069-e-${n}-dopo-share.png` }).catch(() => {});
      out[`share_${n}`].toast = await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => /toast/i.test(e.className?.toString?.() || '')).map((e) => e.textContent).join(' | ')).catch(() => 'err');
    }
    await page.keyboard.press('Escape');
    salva();
  }
  // immagine: copia
  await app.evaluate(({ clipboard }) => clipboard.clear());
  const { menu } = await apri(page, '#foto', 'foto-copia');
  out.copiaFoto = { c: await menu.icona('copy').count() };
  if (out.copiaFoto.c) {
    await menu.icona('copy').first().click();
    await page.waitForTimeout(800);
    out.copiaFoto.immagineVuota = await app.evaluate(({ clipboard }) => clipboard.readImage().isEmpty());
    out.copiaFoto.testo = await leggi();
  }
  await page.keyboard.press('Escape');
  // tasto destro su Copia dell'immagine
  const m2 = await apri(page, '#foto', 'foto-sub');
  if (await m2.menu.icona('copy').count()) {
    await m2.menu.icona('copy').first().click({ button: 'right' });
    await page.waitForTimeout(400);
    out.copiaFotoSub = await m2.menu.locator('.sn-menu-sub .sn-menu-item').allTextContents();
  }
  if (await m2.menu.icona('share').count()) {
    await page.keyboard.press('ArrowLeft').catch(() => {});
    await m2.menu.icona('share').first().click({ button: 'right' });
    await page.waitForTimeout(400);
    out.shareFotoSub = await m2.menu.locator('.sn-menu-sub .sn-menu-item').allTextContents();
  }
  await page.keyboard.press('Escape');
  salva();
});

test('esplora passaggio', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { nome: 'passaggio' } }));
  const page = await pagina(openTab, testServer);
  const menu = menuDi(page);
  await page.locator('#film').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await page.waitForTimeout(400);
  const prima = await stato(menu);
  await menu.principale.screenshot({ path: `${SHOTS}/v3069-e-pass-riposo.png` }).catch(() => {});
  const btn = menu.locator('.sn-menu-griglia .sn-menu-row-btn').nth(1);
  const box = await btn.boundingBox();
  const mouse = menu.mouse;
  const t0 = Date.now();
  await mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 });
  await menu.valuta(() => new Promise((ok) => { const f = () => { const n = document.querySelector('.sn-menu:not(.sn-menu-sub) .sn-menu-nome'); if (n && n.getBoundingClientRect().height > 0 && n.textContent.trim()) ok(); else requestAnimationFrame(f); }; f(); }));
  const ms = Date.now() - t0;
  const durante = await stato(menu);
  await menu.principale.screenshot({ path: `${SHOTS}/v3069-e-pass-hover.png` }).catch(() => {});
  // ultima icona
  const tutte = menu.locator('.sn-menu-griglia .sn-menu-row-btn:visible');
  const ult = await tutte.nth((await tutte.count()) - 1).boundingBox();
  await mouse.move(ult.x + ult.width / 2, ult.y + ult.height / 2, { steps: 5 });
  await page.waitForTimeout(150);
  const sullUltima = await stato(menu);
  // fuori dalle icone ma nel menu? poi fuori
  const r = await menu.principale.boundingBox();
  await mouse.move(r.x + r.width + 80, r.y + r.height + 80, { steps: 5 });
  await page.waitForTimeout(900);
  const dopo = await stato(menu);
  await menu.principale.screenshot({ path: `${SHOTS}/v3069-e-pass-dopo.png` }).catch(() => {});
  out.passaggio = { prima, durante, sullUltima, dopo, ms };
  await page.keyboard.press('Escape');
  // in cima alla pagina: spazio sopra?
  await page.evaluate(() => scrollTo(0, 0));
  await page.mouse.click(60, 12, { button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await page.waitForTimeout(300);
  const inCima = await stato(menu);
  const b0 = await menu.locator('.sn-menu-griglia .sn-menu-row-btn').first().boundingBox();
  await menu.mouse.move(b0.x + b0.width / 2, b0.y + b0.height / 2, { steps: 3 });
  await page.waitForTimeout(250);
  const inCimaHover = await stato(menu);
  await menu.principale.screenshot({ path: `${SHOTS}/v3069-e-pass-cima.png` }).catch(() => {});
  out.passaggioCima = { inCima, inCimaHover };
  await page.keyboard.press('Escape');
  salva();
});

test('esplora titolo lungo e html', async ({ app, openTab, testServer }) => {
  const lungo = 'Un titolo lunghissimo '.repeat(30) + '<b>grassetto</b> &lt;img src=x onerror=alert(1)&gt; 😀';
  const page = await pagina(openTab, testServer, lungo);
  const { s } = await apri(page, 'body', 'lungo');
  out.lungo = s;
  await page.keyboard.press('Escape');
  const f = await apri(page, '#film', 'film-lungo');
  out.filmLungo = f.s;
  await page.keyboard.press('Escape');
  salva();
});
