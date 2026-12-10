// #2782 — nel tasto destro di una parola sbagliata la proposta e il suo perché sono una voce sola (il perché sotto, più
// tenue); il nome dell'icona sta sopra le icone, sempre al suo posto, con la combinazione di tasti sulla stessa riga, e
// passarci sopra non sposta niente; «Aggiungi al dizionario» non ha la stessa icona del «+».

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi } from './helpers/segniDelCorrettore.mjs';
import { batti } from './helpers/tastiera.mjs';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const { MONDO } = createRequire(import.meta.url)('../src/preload/mondo-esente.js');
const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '.shots');
mkdirSync(SHOTS, { recursive: true });

const PAGINA = `<!doctype html><meta charset="utf-8">
<body style="margin:0;padding:20px;font:16px sans-serif">
  <textarea id="ta" lang="it" style="display:block;width:760px;height:120px;font:22px monospace"></textarea>
</body>`;

// Il controllo rapido finto: `errori` è pezzo → [correzione, motivo].
async function apri(app, openTab, testServer, errori, tema = 'light') {
  await app.evaluate(async (_e, { errori, tema }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      theme: tema,
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: true, ripetizioni: true, automatica: false },
    });
    const M = globalThis.SN_ESTERNO.marcature('TESTO_IN_PAGINA');
    const tag = (t, nome) => {
      const a = t.indexOf(`<${nome}>\n`);
      const b = t.indexOf(`</${nome}>`, a);
      if (a < 0 || b < 0) return '';
      const dentro = t.slice(a, b);
      const i = dentro.indexOf(M.inizio);
      return i < 0 ? '' : dentro.slice(i + M.inizio.length + 1, dentro.indexOf(M.fine) - 1);
    };
    const finto = async ({ messages }) => {
      const sistema = String(messages[0].content);
      const t = String(messages[messages.length - 1].content);
      const fine = (text) => ({ text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      if (!sistema.includes('Sei il controllo rapido')) return fine('');
      const nuovo = tag(t, 'testo_nuovo');
      const righe = Object.entries(errori).filter(([p]) => nuovo.includes(p)).map(([p, v]) => `[${p}][${v[0]}][${v[1]}][errore]`);
      return fine(righe.join('\n') || 'NIENTE');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, { errori, tema });
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  // Il dizionario si chiede alla scheda: con lo strato acceso il mondo del menu è un altro documento.
  const dizionarioPronto = () => app.evaluate(({ BrowserWindow }, { u, mondo }) => {
    for (const win of BrowserWindow.getAllWindows()) {
      const tab = (win._filoTabs?.tabs || []).find((t) => { try { return t.view?.webContents?.getURL() === u; } catch (_) { return false; } });
      if (tab) return tab.view.webContents.executeJavaScriptInIsolatedWorld(mondo, [{ code: '!!globalThis.SN_DIZIONARIO?.sbagliata("quseta")' }]);
    }
    return false;
  }, { u: page.url(), mondo: MONDO });
  await expect.poll(dizionarioPronto, { timeout: 20_000 }).toBe(true);
  return page;
}

async function menuSullErrore(page, parola) {
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: parola });
  await expect(segno).not.toHaveClass(/sn-dubbio/, { timeout: 6000 });
  const b = await riquadroDelSegno(segno);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.pannelli.first()).toBeVisible({ timeout: 5000 });
  // Il menu entra scivolando di 2 px: le misure partono a menu fermo.
  await menu.valuta(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
  return menu;
}

// Dove sta ogni pezzo del menu principale, in px arrotondati.
const pose = (menu) => menu.valuta(() => {
  const m = document.querySelector('.sn-menu:not(.sn-menu-sub)');
  const r = (e) => { const x = e.getBoundingClientRect(); return [Math.round(x.x), Math.round(x.y), Math.round(x.width), Math.round(x.height)]; };
  const nome = m.querySelector('.sn-menu-nome');
  return {
    icone: [...m.querySelectorAll('.sn-menu-griglia .sn-menu-row:not(.sn-menu-altro) .sn-menu-row-btn')].filter((b) => b.getClientRects().length).map(r),
    proposta: r(m.querySelector('.sn-menu-correction')),
    nome: r(nome),
    altezza: r(m)[3],
    righeDelNome: (() => {
      const s = getComputedStyle(nome);
      return Math.round((nome.getBoundingClientRect().height - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)) / parseFloat(s.lineHeight));
    })(),
  };
});

test('la proposta e il suo perché sono una voce sola: la parola, e sotto, più tenue, il motivo; il clic corregge', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, { parti: ['parte', 'accordo tra soggetto e verbo'] });
  await page.locator('#ta').click();
  await batti(page, 'la barra a destra parti dal alto con le app ');
  const menu = await menuSullErrore(page, 'parti');
  const prima = menu.primaCorrezione;
  await expect(prima.locator('.sn-menu-label')).toHaveText('parte');
  const motivo = prima.locator('.sn-menu-correction-main .sn-menu-segno');
  await expect(motivo).toHaveText('accordo tra soggetto e verbo');
  // Una voce: niente separatore né riquadro a parte fra la parola e il perché.
  expect(await menu.locator('.sn-menu:not(.sn-menu-sub) > .sn-menu-segno, .sn-menu:not(.sn-menu-sub) > .sn-menu-inline').count()).toBe(0);
  const [parola, perche] = await Promise.all([prima.locator('.sn-menu-label'), motivo].map((l) => l.boundingBox()));
  expect(perche.y, 'il perché sta sotto la parola').toBeGreaterThanOrEqual(parola.y + parola.height - 1);
  expect(Math.abs(perche.x - parola.x), 'allineato alla parola').toBeLessThan(2);
  const colori = await prima.evaluate((w) => {
    const c = (sel) => getComputedStyle(w.querySelector(sel)).color;
    return { parola: c('.sn-menu-label'), perche: c('.sn-menu-segno'), tenue: getComputedStyle(w).getPropertyValue('--sn-muted') };
  });
  expect(colori.perche, 'il perché è più tenue della parola').not.toBe(colori.parola);
  await page.screenshot({ path: resolve(SHOTS, '2782-proposta-col-motivo.png') });
  await motivo.click();
  await expect(page.locator('#ta')).toHaveValue('la barra a destra parte dal alto con le app ');
});

test('il nome dell\'icona sta sopra le icone, in una riga con la combinazione: passarci sopra non sposta niente', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, { parti: ['parte', 'accordo tra soggetto e verbo'] });
  await page.locator('#ta').click();
  await batti(page, 'la barra a destra parti dal alto con le app ');
  const menu = await menuSullErrore(page, 'parti');
  const riposo = await pose(menu);
  expect(riposo.righeDelNome).toBe(1);
  expect(riposo.nome[1] + riposo.nome[3], 'il nome sta sopra le icone').toBeLessThanOrEqual(Math.min(...riposo.icone.map((i) => i[1])) + 1);
  await page.screenshot({ path: resolve(SHOTS, '2782-nome-riposo.png') });
  // Incolla porta la sua combinazione di sempre: accanto al nome, non sotto.
  await menu.incolla.hover();
  await expect(menu.nome).toHaveText(/^Incolla · .+ · V/);
  const combinazione = menu.locator('.sn-menu-nome .sn-menu-nome-nota');
  await expect(combinazione).toHaveText(/Ctrl\+V|⌘V|Cmd\+V/);
  const sopra = await pose(menu);
  expect(sopra.righeDelNome, 'una riga sola').toBe(1);
  expect(sopra.icone, 'le icone restano ferme').toEqual(riposo.icone);
  expect(sopra.proposta[1], 'la proposta resta ferma').toBe(riposo.proposta[1]);
  expect(sopra.altezza, 'il menu non cresce').toBe(riposo.altezza);
  const [nome, nota] = await Promise.all([menu.nome, combinazione].map((l) => l.boundingBox()));
  expect(Math.abs((nota.y + nota.height / 2) - (nome.y + nome.height / 2)), 'sulla stessa riga del nome').toBeLessThan(4);
  await page.screenshot({ path: resolve(SHOTS, '2782-nome-incolla.png') });
  // Ogni icona visibile: nessuna sposta le altre.
  const icone = menu.locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia .sn-menu-row:not(.sn-menu-altro) .sn-menu-row-btn:visible');
  for (let i = 0, n = await icone.count(); i < n; i++) {
    await icone.nth(i).hover();
    const p = await pose(menu);
    expect(p.icone, `icona ${i}`).toEqual(riposo.icone);
    expect(p.altezza, `icona ${i}`).toBe(riposo.altezza);
    expect(p.righeDelNome, `icona ${i}`).toBe(1);
  }
});

test.describe('nello strato sopra la scheda', () => {
  test.use({ stratoDelMenu: true });
  test('la proposta col suo perché e il nome sopra le icone arrivano uguali nello strato', async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, { parti: ['parte', 'accordo tra soggetto e verbo'] });
    await page.locator('#ta').click();
    await batti(page, 'la barra a destra parti dal alto con le app ');
    const menu = await menuSullErrore(page, 'parti');
    expect(menu.superficie.url()).toMatch(/^filo:\/\/menu\//);
    await expect(menu.primaCorrezione.locator('.sn-menu-label')).toHaveText('parte');
    await expect(menu.primaCorrezione.locator('.sn-menu-correction-main .sn-menu-segno')).toHaveText('accordo tra soggetto e verbo');
    const riposo = await pose(menu);
    await menu.incolla.hover();
    await expect(menu.locator('.sn-menu-nome .sn-menu-nome-nota')).toHaveText(/Ctrl\+V|⌘V|Cmd\+V/);
    const sopra = await pose(menu);
    expect(sopra.icone).toEqual(riposo.icone);
    expect(sopra.altezza).toBe(riposo.altezza);
    await menu.primaCorrezione.locator('.sn-menu-correction-main').click();
    await expect(page.locator('#ta')).toHaveValue('la barra a destra parte dal alto con le app ');
  });
});

test('«Aggiungi al dizionario» ha un\'icona sua, diversa dal «+» delle icone rare; in tema scuro il perché resta tenue', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, { parti: ['parte', 'accordo tra soggetto e verbo'] }, 'dark');
  await page.locator('#ta').click();
  await batti(page, 'la barra a destra parti dal alto con le app ');
  const menu = await menuSullErrore(page, 'parti');
  const disegno = (loc) => loc.evaluate((b) => b.querySelector('svg')?.innerHTML || '');
  const dizionario = menu.voce('Aggiungi al dizionario').first();
  await expect(dizionario).toBeVisible();
  expect(await disegno(dizionario)).not.toBe(await disegno(menu.piu));
  const colori = await menu.primaCorrezione.evaluate((w) => ({
    parola: getComputedStyle(w.querySelector('.sn-menu-label')).color,
    perche: getComputedStyle(w.querySelector('.sn-menu-segno')).color,
    fondo: getComputedStyle(w.closest('.sn-menu')).backgroundColor,
  }));
  expect(colori.perche).not.toBe(colori.parola);
  expect(colori.perche).not.toBe(colori.fondo);
  await page.screenshot({ path: resolve(SHOTS, '2782-scuro.png') });
});
