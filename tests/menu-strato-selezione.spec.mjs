// #1709 (#1054.2, #1450) — il menu nello strato: un giro di rotella fuori dal menu normale lo chiude e fa già scorrere la
// pagina; su un testo selezionato il menu si apre accanto alla selezione senza coprirla, entro le righe scelte.
// Regole: patterns/il-menu-del-tasto-destro-sta-in-uno-strato-sopra-la-scheda.md

import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { menuDi, paginaDelloStrato, statoDelloStrato } from './helpers/menuContestuale.mjs';

const SHOTS = 'tests/.shots/1709';
const RIGA = 24;

async function apriPagina(openTab, testServer, html) {
  const page = await testServer.openReady(openTab, html);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  return page;
}

async function pronto(app) {
  await paginaDelloStrato(app);
  await expect.poll(async () => (await statoDelloStrato(app))?.pronta).toBe(true);
}

const chiuso = (app) => expect.poll(async () => { const s = await statoDelloStrato(app); return !!s && !s.aperto && !s.visibile; }).toBe(true);

// Seleziona il testo di `sel` da `da` ad `a` (tutto senza indici) e dà i rettangoli della selezione e un punto dentro.
function seleziona(page, sel, da = null, a = null, dove = 0.5) {
  return page.evaluate(({ sel, da, a, dove }) => {
    const el = document.querySelector(sel);
    const r = document.createRange();
    if (da == null) r.selectNodeContents(el);
    else { r.setStart(el.firstChild, da); r.setEnd(el.firstChild, a); }
    getSelection().removeAllRanges();
    getSelection().addRange(r);
    const rects = [...r.getClientRects()].filter((x) => x.width > 0 && x.height > 0).map((x) => ({ x: x.left, y: x.top, w: x.width, h: x.height }));
    const b = r.getBoundingClientRect();
    return { rects, x: b.left + b.width / 2, y: b.top + b.height * dove, top: b.top, bottom: b.bottom };
  }, { sel, da, a, dove });
}

const interseca = (m, r) => m.x < r.x + r.w && m.x + m.width > r.x && m.y < r.y + r.h && m.y + m.height > r.y;

// La finestra come la vede l'utente: la pagina sotto e il menu dello strato sopra.
async function foto(page, nome) {
  mkdirSync(SHOTS, { recursive: true });
  const sotto = (await page.screenshot()).toString('base64');
  const strato = menuDi(page).superficie;
  await strato.evaluate((b) => { document.body.style.background = `url(data:image/png;base64,${b}) 0 0 / 100% 100% no-repeat`; }, sotto);
  await strato.screenshot({ path: `${SHOTS}/${nome}.png` });
  await strato.evaluate(() => { document.body.style.background = ''; });
}

// Il menu, già posato del tutto (cresce quando arriva la spiegazione): il suo rettangolo quando smette di muoversi.
async function menuFermo(page) {
  const principale = menuDi(page).principale;
  await expect(principale).toBeVisible();
  let prima = null;
  let b = null;
  await expect.poll(async () => {
    b = await principale.boundingBox();
    const fermo = !!prima && !!b && ['x', 'y', 'width', 'height'].every((k) => Math.abs(prima[k] - b[k]) < 0.5);
    prima = b;
    return fermo;
  }, { intervals: [250] }).toBe(true);
  return b;
}

const PAGINA = `<!doctype html><body style="margin:0;font:18px/${RIGA}px sans-serif">
  <p id="riga" style="margin:160px 40px 0">Una frase da selezionare in mezzo alla riga, con altre parole dopo.</p>
  <p id="paragrafo" style="margin:40px 40px 0;width:420px">${'Un paragrafo lungo che va a capo molte volte, '.repeat(9)}</p>
  <p id="fondo" style="position:absolute;left:40px;top:calc(100vh - 44px);margin:0">Una riga in fondo alla finestra da selezionare.</p>
  <div style="height:2000px"></div></body>`;

test.describe('#1709 menu nello strato', () => {
  test('#1054.2: un giro di rotella lontano dal menu di un collegamento chiude il menu e fa già scorrere la pagina', async ({ app, openTab, testServer }) => {
    await pronto(app);
    const page = await apriPagina(openTab, testServer, `<!doctype html><body style="margin:0;font:16px sans-serif">
      <a id="link" href="https://example.com/a" style="display:inline-block;margin:60px">un collegamento</a><div style="height:4000px"></div></body>`);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.locator('#link').click({ button: 'right' });
    await expect(menuDi(page).principale).toBeVisible();
    const strato = menuDi(page).superficie;
    await strato.mouse.move(900, 500);
    await strato.mouse.wheel(0, 400);
    await chiuso(app);
    await expect.poll(() => page.evaluate(() => window.scrollY), { message: 'la pagina scorre già col primo giro' }).toBeGreaterThan(100);
  });

  test('#1450: su una riga selezionata il menu si apre sotto, all\'altezza del puntatore, senza coprirla', async ({ app, openTab, testServer }) => {
    await pronto(app);
    const page = await apriPagina(openTab, testServer, PAGINA);
    const s = await seleziona(page, '#riga', 4, 30);
    expect(s.rects.length).toBe(1);
    const t0 = Date.now();
    await page.mouse.click(s.x, s.y, { button: 'right' });
    await expect(menuDi(page).principale).toBeVisible();
    const aperto = Date.now() - t0;
    const b = await menuFermo(page);
    expect(b.y, `menu a ${b.y}, selezione fino a ${s.bottom}`).toBeGreaterThanOrEqual(s.bottom - 0.5);
    expect(b.y - s.y, 'entro due righe dal puntatore').toBeLessThanOrEqual(2 * RIGA + 1);
    expect(Math.abs(b.x - s.x), 'all\'altezza orizzontale del puntatore').toBeLessThanOrEqual(1);
    for (const r of s.rects) expect(interseca(b, r), `menu ${JSON.stringify(b)} sopra ${JSON.stringify(r)}`).toBe(false);
    expect(await page.evaluate(() => getSelection().toString())).toBe('frase da selezionare in me');
    console.log(`[misura] menu accanto alla selezione a schermo in ${aperto} ms`);
    await foto(page, 'a-sotto');
  });

  test('#1450: su una riga in fondo alla finestra il menu si apre sopra, senza coprirla', async ({ app, openTab, testServer }) => {
    await pronto(app);
    const page = await apriPagina(openTab, testServer, PAGINA);
    const s = await seleziona(page, '#fondo', 4, 20);
    const alta = await page.evaluate(() => innerHeight);
    expect(s.bottom, 'la riga sta in fondo alla finestra').toBeGreaterThan(alta - 80);
    await page.mouse.click(s.x, s.y, { button: 'right' });
    const b = await menuFermo(page);
    expect(b.y + b.height, `menu fino a ${b.y + b.height}, selezione da ${s.top}`).toBeLessThanOrEqual(s.top + 0.5);
    for (const r of s.rects) expect(interseca(b, r)).toBe(false);
    await foto(page, 'b-sopra');
  });

  test('#1450: su un paragrafo intero il menu si apre al puntatore, come prima', async ({ app, openTab, testServer }) => {
    await pronto(app);
    const page = await apriPagina(openTab, testServer, PAGINA);
    const s = await seleziona(page, '#paragrafo');
    expect(s.bottom - s.top, 'più di quattro righe').toBeGreaterThan(4 * RIGA);
    await page.mouse.click(s.x, s.y, { button: 'right' });
    const b = await menuFermo(page);
    const { punto } = await statoDelloStrato(app);
    expect(Math.abs(b.y - punto.y) <= 2 || Math.abs(b.y + b.height - punto.y) <= 2, `menu a ${b.y}, punto ${punto.y}`).toBe(true);
    await foto(page, 'c-al-puntatore');
  });

  test('#4316: accanto a un testo lungo c\'è poco posto: la spiegazione si vede per più di metà senza scorrere', async ({ app, openTab, testServer }) => {
    await pronto(app);
    await app.evaluate(async (_e, testo) => {
      const C = globalThis.SN_CONST;
      const T = globalThis.SN_TEST_MODELS;
      await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: T.registry, models: { ...T.models, [C.ACTIONS.EXPLAIN]: 'deepseek-flash' } });
      const risposta = async (o) => {
        // Arriva a menu già posato, come dal modello vero.
        await new Promise((ok) => setTimeout(ok, 1500));
        o.onDelta?.(testo);
        return { text: testo, model: o.attempts[0].model, provider: o.attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      };
      globalThis.SN_PROVIDERS.completeWithFallback = risposta;
      globalThis.SN_PROVIDERS.streamCompleteWithFallback = risposta;
    }, `In breve: ${'non superare la dose e chiama il medico se stai male. '.repeat(9)}Fine.`);
    // Il testo comincia a 170 px dall'alto (c'è posto solo sotto) o finisce a 170 px dal fondo (solo sopra).
    for (const [nome, posa, riga] of [['alto', 'top:170px', 0.03], ['basso', 'bottom:170px', 0.97]]) {
      const page = await apriPagina(openTab, testServer, `<!doctype html><body style="margin:0;font:16px/${RIGA}px serif">
        <p id="lungo" style="position:absolute;left:260px;width:700px;margin:0;${posa}">${`Take one ${nome} tablet every day and never double the next dose. `.repeat(18)}</p></body>`);
      const s = await seleziona(page, '#lungo', null, null, riga);
      await page.mouse.click(300, s.y, { button: 'right' });
      await expect(menuDi(page).locator('.sn-menu-inline-explain')).toContainText('Fine.', { timeout: 20_000 });
      const m = await menuFermo(page);
      const t = await menuDi(page).locator('.sn-menu-inline-explain .sn-menu-inline-body').boundingBox();
      const visibile = Math.min(t.y + t.height, m.y + m.height) - Math.max(t.y, m.y);
      await foto(page, `d-lungo-${nome}`);
      expect(visibile / t.height, `${nome}: menu alto ${m.height}, spiegazione ${t.height}`).toBeGreaterThan(0.5);
      await page.keyboard.press('Escape');
    }
  });

  test('#1450: la distanza si cambia in Preferenze; a 0 il menu torna al puntatore', async ({ app, openTab, testServer }) => {
    await pronto(app);
    const pref = await openTab('filo://preferences/preferences.html');
    const campo = pref.locator('#menuRigheSelezione');
    await expect(campo).toHaveValue('2', { timeout: 15_000 });
    await campo.scrollIntoViewIfNeeded();
    mkdirSync(SHOTS, { recursive: true });
    await pref.locator('#sec-menu-icone').screenshot({ path: `${SHOTS}/preferenze.png` });
    await campo.fill('0');
    await campo.blur();
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).menuNelloStrato)).toEqual({ righeSelezione: 0 });

    const page = await apriPagina(openTab, testServer, PAGINA);
    await pronto(app);
    const s = await seleziona(page, '#riga', 4, 30);
    await page.mouse.click(s.x, s.y, { button: 'right' });
    const b = await menuFermo(page);
    const { punto } = await statoDelloStrato(app);
    expect(Math.abs(b.y - punto.y), `menu a ${b.y}, punto ${punto.y}`).toBeLessThanOrEqual(2);
  });
});
