// Verifica #2782.2, giro 1: in fondo al menu del correttore non resta una linea di separazione seguita da una fascia
// vuota, su ogni strada che apre quel menu.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';
import { createRequire } from 'node:module';

const { MONDO } = createRequire(import.meta.url)('../../../src/preload/mondo-esente.js');

const PAGINA = `<!doctype html><meta charset="utf-8">
<body style="margin:0;padding:20px;font:16px sans-serif">
<textarea id="ta" lang="it" style="display:block;width:760px;height:120px;font:22px monospace"></textarea>
<div id="ce" contenteditable="true" lang="it" style="margin-top:20px;width:760px;min-height:60px;font:22px monospace;border:1px solid #888"></div>
</body>`;

async function apri(app, openTab, testServer, { errori = {}, tema = 'light', modello = true } = {}) {
  await app.evaluate(async (_e, { errori, tema, modello }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      theme: tema,
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: modello, ripetizioni: true, automatica: false },
    });
    globalThis.__errori = errori;
    const finto = async ({ messages }) => {
      const sistema = String(messages[0].content);
      const t = String(messages[messages.length - 1].content);
      const fine = (text) => ({ text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      if (sistema.includes('Sei il controllo rapido')) {
        const righe = Object.entries(globalThis.__errori).filter(([p]) => t.includes(p))
          .map(([p, [c, m]]) => `[${p}][${c}][${m}][errore]`);
        return fine(righe.join('\n') || 'NIENTE');
      }
      return fine('');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, { errori, tema, modello });
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  // Il dizionario si chiede alla scheda: con lo strato acceso il mondo del menu è un altro documento.
  const pronto = () => app.evaluate(({ BrowserWindow }, { u, mondo }) => {
    for (const win of BrowserWindow.getAllWindows()) {
      const tab = (win._filoTabs?.tabs || []).find((t) => { try { return t.view?.webContents?.getURL() === u; } catch (_) { return false; } });
      if (tab) return tab.view.webContents.executeJavaScriptInIsolatedWorld(mondo, [{ code: '!!globalThis.SN_DIZIONARIO?.sbagliata("quseta")' }]);
    }
    return false;
  }, { u: page.url(), mondo: MONDO });
  await expect.poll(pronto, { timeout: 20_000 }).toBe(true);
  return page;
}

async function tastoDestroSulSegno(page, parola) {
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: parola });
  await expect(segno.first()).toBeVisible({ timeout: 8000 });
  const b = await riquadroDelSegno(segno.first());
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.pannelli.first()).toBeVisible({ timeout: 5000 });
  await menu.valuta(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
  return menu;
}

// La coda del menu principale: l'ultimo pezzo a vista è una linea? quanto spazio vuoto resta sotto l'ultimo contenuto?
const coda = (menu, sel = '.sn-menu:not(.sn-menu-sub)') => menu.valuta((sel) => {
  const m = document.querySelector(sel);
  const aVista = (e) => e.getClientRects().length && e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== 'hidden';
  const linea = (e) => e.matches('.sn-menu-sep, hr, [role="separator"]');
  const figli = [...m.children].filter(aVista);
  const pieno = (e) => !linea(e) && (e.textContent.trim() || e.querySelector('svg, input, img, button, textarea'));
  const pieni = figli.filter(pieno);
  const s = getComputedStyle(m);
  const r = m.getBoundingClientRect();
  const fondo = r.bottom - parseFloat(s.borderBottomWidth) - parseFloat(s.paddingBottom);
  const ultimoPieno = pieni.at(-1);
  const iUltimo = figli.indexOf(ultimoPieno);
  return {
    pezzi: figli.map((e) => `${e.className || e.tagName}:${Math.round(e.getBoundingClientRect().height)}`),
    lineaDopoUltimo: figli.slice(iUltimo + 1).some(linea),
    vuotoSotto: Math.round(fondo - ultimoPieno.getBoundingClientRect().bottom),
    ultimo: ultimoPieno.className,
  };
}, sel);

async function controllaCoda(page, menu, nome, sel) {
  // Una parte del menu può arrivare dopo (spiegazioni, proposte tardive): si misura subito e dopo un attimo.
  for (const attesa of [0, 1500]) {
    if (attesa) await page.waitForTimeout(attesa);
    const c = await coda(menu, sel);
    await menu.superficie.screenshot({ path: `tests/.shots/2782.2-g1-${nome}-${attesa}.png` }).catch(() => {});
    expect(c.lineaDopoUltimo, `${nome}: linea sotto l'ultima voce ${JSON.stringify(c)}`).toBe(false);
    expect(c.vuotoSotto, `${nome}: fascia vuota in fondo ${JSON.stringify(c)}`).toBeLessThanOrEqual(4);
  }
}

const ERRORI = { 'barra parti': ['barra parte', 'accordo tra soggetto e verbo'] };

for (const tema of ['light', 'dark']) {
  test(`proposta del controllo rapido: niente linea né fascia vuota in fondo (${tema})`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const page = await apri(app, openTab, testServer, { errori: ERRORI, tema });
    await page.locator('#ta').click();
    await batti(page, 'la barra parti dall alto ');
    const menu = await tastoDestroSulSegno(page, 'parti');
    await expect(menu.primaCorrezione).toContainText('parte');
    await controllaCoda(page, menu, `rapido-${tema}`);
    await codaDellaFreccia(page, menu, `rapido-${tema}-freccia`);
  });
}

test('parola sbagliata del dizionario (più proposte): niente linea né fascia vuota in fondo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await apri(app, openTab, testServer, { modello: false });
  await page.locator('#ta').click();
  await batti(page, 'oggi quseta casa ');
  const menu = await tastoDestroSulSegno(page, 'quseta');
  await expect(menu.primaCorrezione).toBeVisible();
  await controllaCoda(page, menu, 'dizionario');
  // Le altre proposte stanno nel pannello che apre la freccia della prima: anche lì niente coda vuota.
  await codaDellaFreccia(page, menu, 'dizionario-altre');
});

async function codaDellaFreccia(page, menu, nome) {
  const freccia = menu.primaCorrezione.locator('.sn-menu-correction-arrow');
  if (!(await freccia.count())) return;
  await freccia.click();
  await expect(menu.sottomenu.first()).toBeVisible({ timeout: 3000 });
  await menu.valuta(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
  await controllaCoda(page, menu, nome, '.sn-menu-sub');
}

test('parola sbagliata senza proposte: niente linea né fascia vuota in fondo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await apri(app, openTab, testServer, { modello: false });
  await page.locator('#ta').click();
  await batti(page, 'oggi xqzwvkj casa ');
  const menu = await tastoDestroSulSegno(page, 'xqzwvkj');
  await controllaCoda(page, menu, 'senza-proposte');
});

test('in un campo contenteditable: niente linea né fascia vuota in fondo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await apri(app, openTab, testServer, { errori: ERRORI });
  await page.locator('#ce').click();
  await batti(page, 'la barra parti dall alto ');
  const menu = await tastoDestroSulSegno(page, 'parti');
  await expect(menu.primaCorrezione).toContainText('parte');
  await controllaCoda(page, menu, 'contenteditable');
});

test('aperto, chiuso con Esc e riaperto: la coda resta pulita', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await apri(app, openTab, testServer, { errori: ERRORI });
  await page.locator('#ta').click();
  await batti(page, 'la barra parti dall alto ');
  let menu = await tastoDestroSulSegno(page, 'parti');
  await page.keyboard.press('Escape');
  await expect(menu.pannelli).toHaveCount(0, { timeout: 3000 });
  menu = await tastoDestroSulSegno(page, 'parti');
  await controllaCoda(page, menu, 'riaperto');
});

test('tasto destro su un campo senza errori: niente linea né fascia vuota in fondo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await apri(app, openTab, testServer);
  await page.locator('#ta').click();
  await batti(page, 'oggi una casa ');
  const b = await page.locator('#ta').boundingBox();
  await page.mouse.click(b.x + 30, b.y + 20, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.pannelli.first()).toBeVisible({ timeout: 5000 });
  await controllaCoda(page, menu, 'senza-errori');
});

test.describe('nello strato sopra la scheda', () => {
  test.use({ stratoDelMenu: true });
  test('proposta del controllo rapido nello strato: niente linea né fascia vuota in fondo', async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const page = await apri(app, openTab, testServer, { errori: ERRORI });
    await page.locator('#ta').click();
    await batti(page, 'la barra parti dall alto ');
    const menu = await tastoDestroSulSegno(page, 'parti');
    expect(menu.superficie.url()).toMatch(/^filo:\/\/menu\//);
    await expect(menu.primaCorrezione).toContainText('parte');
    await controllaCoda(page, menu, 'strato');
  });
});

test('nella home, parola sbagliata nel campo: niente linea né fascia vuota in fondo', async ({ openTab }) => {
  test.setTimeout(90_000);
  const home = await openTab('filo://newtab/');
  await home.waitForLoadState('domcontentloaded');
  const campo = home.locator('textarea:visible, [contenteditable="true"]:visible').first();
  await expect(campo).toBeVisible({ timeout: 15_000 });
  await campo.click();
  await batti(home, 'oggi quseta casa ');
  const segno = segniDi(home, '.sn-spell-overlay .sn-errore', { hasText: 'quseta' });
  const visto = await segno.first().isVisible({ timeout: 8000 }).catch(() => false);
  test.skip(!visto, 'nella home il correttore non segna la parola: strada non provabile qui');
  const menu = await tastoDestroSulSegno(home, 'quseta');
  await controllaCoda(home, menu, 'home');
});
