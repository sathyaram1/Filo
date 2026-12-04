// Verifica #1699 giro 1: i contatori della home pronta e dei tre gesti, rifatti coi passi della persona.

import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { _electron as electron } from '@playwright/test';
import { writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaInCasa, cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { neiRiquadri, nelMondoDiFilo, paginaDellAiuto } from '../../helpers/riquadri.mjs';
import { barraPage, comandaBarra, pannelloFermo } from '../../helpers/barra.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const homeOggi = (app) => app.evaluate(async () => {
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const C = globalThis.SN_CONTATORI;
  const g = C.giornoDi(Date.now());
  const out = {};
  for (const [k, ora] of Object.entries(s.ore || {})) {
    if (!k.startsWith(`${g}T`)) continue;
    for (const [c, n] of Object.entries(ora.home || {})) out[c] = (out[c] || 0) + n;
  }
  return out;
});
const homeTot = async (app) => Object.values(await homeOggi(app)).reduce((a, n) => a + n, 0);

const gesti = (app) => app.evaluate(async () => {
  const C = globalThis.SN_CONTATORI;
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const g = C.giornoDi(Date.now());
  const ore = Object.entries(s.ore || {}).filter(([k]) => k.startsWith(`${g}T`)).sort();
  const tot = {};
  for (const [k, dati] of ore) {
    const d = C.documentoGesti({ pseudonimo: 'a'.repeat(20), chiave: k, app: '0.0.0', os: 'linux', dati });
    for (const c of C.MISURE_GESTI) {
      if (c === 'disposizione_di_serie') continue;
      tot[c] = tot[c] || {};
      for (const [chiave, v] of Object.entries(d[c])) {
        const per = tot[c][chiave] || (tot[c][chiave] = {});
        for (const voce of v.split(';')) {
          const p = voce.split('|');
          const [nome, n] = c === 'barra_aperta' ? [p[0], p[1]] : p.length === 1 ? ['', p[0]] : [p.slice(0, -1).join('|'), p[p.length - 1]];
          per[nome] = (per[nome] || 0) + Number(n);
        }
      }
    }
  }
  return tot;
});
const somma = (o, filtro = () => true) => Object.entries(o || {}).filter(([k]) => filtro(k)).reduce((a, [, n]) => a + n, 0);
const filePosati = async (app) => somma((await gesti(app)).trascinamento?.file_disco, (k) => k.endsWith('|posato'));
const spostate = async (app) => Object.values((await gesti(app)).icona_spostata || {}).reduce((a, o) => a + somma(o), 0);
const menuTr = async (app, esito) => somma((await gesti(app)).trascinamento?.icona_menu, (k) => k.endsWith(`|${esito}`));
const barraTr = async (app, esito) => somma((await gesti(app)).trascinamento?.icona_barra, (k) => k.endsWith(`|${esito}`));

function immagine() {
  const p = join(cartellaInCasa('filo-verifica-1699-'), 'foto.png');
  writeFileSync(p, PNG);
  return p;
}
async function lascia(page, files, { x = 200, y = 200 } = {}) {
  const s = await page.context().newCDPSession(page);
  const data = { items: [], files, dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x, y, data });
  await s.detach().catch(() => {});
}
async function home(app) {
  let page = null;
  await expect.poll(() => { page = app.windows().find((w) => w.url().startsWith('filo://newtab') && !w.url().includes('incognito')); return Boolean(page); }, { timeout: 10_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#input')).toBeVisible();
  return page;
}
const statoAiuto = (app, page) => neiRiquadri(app, page, () => ({
  aperto: !!globalThis.SN_SIDEBAR?.isOpen?.(),
  allegati: (globalThis.__filoSidebarTest?.allegati?.() || []).length,
}));
const SITO = '<!doctype html><html><head><meta charset="utf-8"><title>Sito</title></head>'
  + '<body style="margin:0;height:100vh;font:16px sans-serif"><p>Una pagina che i file non li vuole.</p></body></html>';

// ── #1467.1 ─────────────────────────────────────────────────────────────
test.describe('home pronta accesa', () => {
  test.use({ riservaNuovaScheda: true });

  test('avvio senza chiave: una home; la scheda nuova dopo la chiave si conta con la chiave; la finestra nuova una', async ({ app, shell }) => {
    test.setTimeout(90_000);
    await expect.poll(() => app.evaluate(({ webContents }) => webContents.getAllWebContents()
      .filter((w) => w.getURL().startsWith('filo://newtab')).length), { timeout: 15_000 }).toBe(2);
    await pausa(4000);
    expect(await homeOggi(app)).toEqual({ senza_ai_chiave: 1 });

    await app.evaluate(async () => {
      const C = globalThis.SN_CONST;
      await globalThis.SN_STORAGE.updateSettings({
        useDefaultModels: false,
        apiKeys: { openrouter: 'k-test' },
        models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash' },
        modelRegistry: globalThis.SN_TEST_MODELS.registry,
      });
      await globalThis.SN_FILO_MEMORY.setDashboardCache({ message: 'ciao', suggestions: [{ title: 'Le notizie', action: { type: 'NAVIGA', url: 'https://esempio.it' } }], signature: 'x' });
    });
    await shell.keyboard.press('Control+t');
    await expect(shell.locator('.tab')).toHaveCount(2, { timeout: 8_000 });
    await expect.poll(() => homeOggi(app), { timeout: 8_000 }).toEqual({ senza_ai_chiave: 1, generata: 1 });
    await pausa(3000);
    expect(await homeTot(app)).toBe(2);

    // Una finestra nuova: la sua home si vede, la sua home pronta no.
    const finestre = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs).length);
    await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION?.({ type: 'NEW_WINDOW' })).catch(() => null);
    await shell.keyboard.press('Control+n');
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs).length), { timeout: 10_000 }).toBeGreaterThan(finestre);
    await pausa(5000);
    const nuove = (await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs).length)) - finestre;
    expect(await homeTot(app)).toBe(2 + nuove);
    await chiudiFinestreNuove(app, finestre);

    // Due schede nuove di fila, in fretta: due home viste.
    await shell.keyboard.press('Control+t');
    await shell.keyboard.press('Control+t');
    await expect(shell.locator('.tab')).toHaveCount(4, { timeout: 8_000 });
    await expect.poll(() => homeTot(app), { timeout: 8_000 }).toBe(4);
    await pausa(3000);
    expect(await homeTot(app)).toBe(4);
  });
});

test('sessione riaperta con home dietro: si contano quando passano davanti', async () => {
  test.setTimeout(180_000);
  const userData = cartellaTemporanea('filo-verifica-1699-sess-');
  const server = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(SITO); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const sito = `http://127.0.0.1:${server.address().port}/pagina`;
  const env = { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', FILO_RISERVA_NUOVA_SCHEDA: '1', FILO_STRATO_MENU: '0', NODE_ENV: 'test' };
  const avvia = async () => {
    const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env });
    const shell = await primaFinestra(app);
    return { app, shell };
  };
  try {
    let { app, shell } = await avvia();
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 10_000 });
    await app.evaluate(({ BrowserWindow }, u) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      tm.openTab('filo://newtab/?prova=a');
      tm.openTab('filo://newtab/?prova=b');
      tm.openTab(u);
    }, sito);
    await expect(shell.locator('.tab')).toHaveCount(4, { timeout: 8_000 });
    await pausa(2500);
    await chiudiApp(app);

    ({ app, shell } = await avvia());
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)?._filoTabs?.tabs.length || 0), { timeout: 15_000 }).toBe(4);
    // Le home rimaste dietro si caricano: nessuna si conta finché resta dietro.
    await pausa(8000);
    const base = await homeTot(app);
    const dopoAvvio = await homeOggi(app);
    const schede = await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      return { attiva: tm.activeTabId, tabs: tm.tabs.map((t) => ({ id: t.id, url: t.url, wc: t.view?.webContents?.getURL?.() || null })) };
    });
    test.info().annotations.push({ type: 'schede', description: JSON.stringify({ schede, dopoAvvio }) });
    expect(schede.tabs.map((t) => t.url).slice(1, 3)).toEqual(['filo://newtab/?prova=a', 'filo://newtab/?prova=b']);
    expect(base).toBe(0);
    await shell.locator('.tab').nth(1).click();
    await pausa(3000);
    test.info().annotations.push({ type: 'dopo il clic', description: JSON.stringify(await homeOggi(app)) });
    await expect.poll(() => homeTot(app), { timeout: 8_000 }).toBe(base + 1);
    await shell.locator('.tab').nth(2).click();
    await expect.poll(() => homeTot(app), { timeout: 8_000 }).toBe(base + 2);
    await shell.locator('.tab').nth(1).click();
    await pausa(2000);
    expect(await homeTot(app)).toBe(base + 2);
    test.info().annotations.push({ type: 'home dopo la riapertura', description: JSON.stringify(dopoAvvio) });
    await chiudiApp(app);
  } finally {
    server.close();
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});

// ── #1471.2 a ───────────────────────────────────────────────────────────
test('immagine dal disco: casella della home, fila delle schede, sito, casella e pannello dell’Aiuto contano 1 ciascuna', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const casa = await home(app);
  const foto = immagine();
  const esiti = {};

  // casella della home
  let prima = await filePosati(app);
  const campo = await casa.locator('#input').boundingBox();
  await lascia(casa, [foto], { x: campo.x + 20, y: campo.y + campo.height / 2 });
  await expect(casa.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 5_000 });
  await pausa(1500);
  esiti.casellaHome = (await filePosati(app)) - prima;

  // fila delle schede, home davanti
  prima = await filePosati(app);
  const box = await shell.locator('.tab').first().boundingBox();
  await lascia(shell, [foto], { x: box.x + box.width + 120, y: box.y + box.height / 2 });
  await expect(casa.locator('#imgPreviews .dash-img-preview img')).toHaveCount(2, { timeout: 5_000 });
  await pausa(1500);
  esiti.filaHome = (await filePosati(app)) - prima;

  // sito
  const page = await testServer.openReady(openTab, SITO);
  prima = await filePosati(app);
  await lascia(page, [foto]);
  await expect.poll(() => statoAiuto(app, page), { timeout: 8_000 }).toMatchObject({ aperto: true, allegati: 1 });
  await pausa(1500);
  esiti.sito = (await filePosati(app)) - prima;

  // fila delle schede, sito davanti
  prima = await filePosati(app);
  const box2 = await shell.locator('.tab').last().boundingBox();
  await lascia(shell, [foto], { x: box2.x + box2.width + 120, y: box2.y + box2.height / 2 });
  await expect.poll(async () => (await statoAiuto(app, page)).allegati, { timeout: 8_000 }).toBe(2);
  await pausa(1500);
  esiti.filaSito = (await filePosati(app)) - prima;

  // casella dell'Aiuto
  const A = await paginaDellAiuto(app, page);
  await A.waitForSelector('.sn-sidebar-input textarea');
  const sullaCasella = await neiRiquadri(app, page, () => {
    const b = document.querySelector('.sn-sidebar-input textarea').getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  });
  prima = await filePosati(app);
  await lascia(page, [foto], sullaCasella);
  await expect.poll(async () => (await statoAiuto(app, page)).allegati, { timeout: 8_000 }).toBe(3);
  await pausa(1500);
  esiti.casellaAiuto = (await filePosati(app)) - prima;

  // pannello dell'Aiuto
  const sulPannello = await neiRiquadri(app, page, () => {
    const b = document.querySelector('.sn-sidebar').getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 3 };
  });
  prima = await filePosati(app);
  await lascia(page, [foto], sulPannello);
  await expect.poll(async () => (await statoAiuto(app, page)).allegati, { timeout: 8_000 }).toBe(4);
  await pausa(1500);
  esiti.pannelloAiuto = (await filePosati(app)) - prima;

  // barra laterale delle icone
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  const bb = await barra.locator('#pannello').boundingBox();
  prima = await filePosati(app);
  await lascia(barra, [foto], { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 });
  await expect.poll(async () => (await statoAiuto(app, page)).allegati, { timeout: 8_000 }).toBe(5);
  await pausa(1500);
  esiti.barraLaterale = (await filePosati(app)) - prima;

  expect(esiti).toEqual({ casellaHome: 1, filaHome: 1, sito: 1, filaSito: 1, casellaAiuto: 1, pannelloAiuto: 1, barraLaterale: 1 });
});

test('immagine dal disco su una pagina di Filo che non è la home: entra nell’Aiuto e si conta', async ({ app, openTab }) => {
  const page = await openTab('filo://history/history.html');
  await page.waitForLoadState('domcontentloaded');
  await pausa(1000);
  const prima = await filePosati(app);
  await lascia(page, [immagine()], { x: 300, y: 300 });
  await expect.poll(() => statoAiuto(app, page), { timeout: 8_000 }).toMatchObject({ aperto: true, allegati: 1 });
  await pausa(1500);
  expect((await filePosati(app)) - prima).toBe(1);
});

test('due immagini in un gesto contano un trascinamento; un file che non entra non si conta posato', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const casa = await home(app);
  const a = immagine(); const b = immagine();
  const esiti = {};
  let prima = await filePosati(app);
  await lascia(casa, [a, b], { x: 120, y: 120 });
  await expect(casa.locator('#imgPreviews .dash-img-preview img')).toHaveCount(2, { timeout: 5_000 });
  await pausa(1500);
  esiti.homeDue = (await filePosati(app)) - prima;

  const page = await testServer.openReady(openTab, SITO);
  prima = await filePosati(app);
  await lascia(page, [a, b]);
  await expect.poll(() => statoAiuto(app, page), { timeout: 8_000 }).toMatchObject({ aperto: true, allegati: 2 });
  await pausa(1500);
  esiti.sitoDue = (await filePosati(app)) - prima;

  const pdf = join(cartellaInCasa('filo-verifica-1699-pdf-'), 'contratto.pdf');
  writeFileSync(pdf, Buffer.from('%PDF-1.4'));
  prima = await filePosati(app);
  await lascia(page, [pdf]);
  await pausa(2500);
  esiti.sitoPdf = (await filePosati(app)) - prima;
  esiti.allegatiDopoPdf = (await statoAiuto(app, page)).allegati;
  test.info().annotations.push({ type: 'esiti', description: JSON.stringify(esiti) });
  expect({ homeDue: esiti.homeDue, sitoDue: esiti.sitoDue }).toEqual({ homeDue: 1, sitoDue: 1 });
});

// ── #1471.2 b ───────────────────────────────────────────────────────────
test('pastiglia delle Impostazioni rapide: clic e tastiera contano un uso della carta ciascuno', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const casa = await home(app);
  const carta = casa.locator('article.dash-carta', { has: casa.locator('.dash-pastiglia', { hasText: 'Tema scuro' }) });
  await expect(carta).toBeVisible({ timeout: 10_000 });
  const chiave = await carta.getAttribute('data-chiave');
  const usi = async () => somma((await gesti(app)).carta_home?.[chiave], (k) => /\|(clic|invio)$/.test(k));
  expect(await usi()).toBe(0);
  const pas = carta.locator('.dash-pastiglia', { hasText: 'Tema scuro' });
  const prima = await pas.getAttribute('aria-pressed');
  await pas.click();
  await expect(pas).not.toHaveAttribute('aria-pressed', prima);
  await expect.poll(usi, { timeout: 8_000 }).toBe(1);
  await pausa(1000);
  expect(await usi()).toBe(1);
  await pas.focus();
  await casa.keyboard.press('Enter');
  await expect(pas).toHaveAttribute('aria-pressed', prima);
  await expect.poll(usi, { timeout: 8_000 }).toBe(2);
});

// ── #1471.2 c ───────────────────────────────────────────────────────────
const SITO_TESTO = '<!doctype html><html><head><meta charset="utf-8"><title>Fila</title></head><body style="margin:0;padding:40px;font:16px sans-serif;height:1200px">'
  + '<p id="testo">Un paragrafo di prova da selezionare col mouse.</p><div id="vuoto" style="height:300px"></div></body></html>';
async function fermo(loc) {
  let prima = null;
  for (let i = 0; i < 40; i++) {
    const ora = await loc.boundingBox();
    if (ora && prima && ['x', 'y', 'width', 'height'].every((k) => Math.abs(ora[k] - prima[k]) < 0.5)) return ora;
    prima = ora;
    await pausa(120);
  }
  return prima;
}
async function menuSulTesto(page) {
  await page.evaluate(() => {
    const el = document.getElementById('testo');
    const r = document.createRange();
    r.selectNodeContents(el.firstChild);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
  const r = await page.locator('#testo').boundingBox();
  await page.mouse.click(r.x + 30, r.y + r.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.locator('.sn-menu-row:not(.sn-menu-altro)')).toBeVisible();
  return menu;
}
const fila = (menu) => menu.locator('.sn-menu-row:not(.sn-menu-altro) .sn-menu-row-btn[data-sn-icon-id]').evaluateAll((els) => els.map((e) => e.dataset.snIconId));

for (const strato of [false, true]) {
  test.describe(`menu ${strato ? 'nello strato' : 'nella pagina'}`, () => {
    test.use({ stratoDelMenu: strato });
    test('icona del tasto destro rilasciata al suo posto: annullato; portata altrove: spostata e posata', async ({ app, openTab, testServer }) => {
      test.setTimeout(60_000);
      const page = await testServer.openReady(openTab, SITO_TESTO);
      await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
      // Condividi portata dalla barra nella fila della pagina: lì è un'icona del catalogo, e uno spostamento si conta.
      await app.evaluate(async () => globalThis.SN_LAYOUT_ICONE.posa({ id: 'share', target: 'fila:pagina', beforeId: 'pagina:help' }));
      await app.evaluate(async () => globalThis.SN_LAYOUT_ICONE.posa({ id: 'qrCode', target: 'fila:pagina', beforeId: 'pagina:help' }));
      const menuSullaPagina = async () => {
        await page.locator('#vuoto').click({ button: 'right' });
        const m = menuDi(page);
        await expect(m.locator('.sn-menu-row:not(.sn-menu-altro)')).toBeVisible();
        return m;
      };
      let menu = await menuSullaPagina();
      const ordine = await fila(menu);
      expect(ordine).toEqual(['share', 'qrCode', 'pagina:help']);
      const sup = strato ? page.context().pages().find((x) => x.url().startsWith('filo://menu/')) : page;
      const mouse = sup.mouse;
      await pausa(500);
      const s0 = await spostate(app); const p0 = await menuTr(app, 'posato'); const a0 = await menuTr(app, 'annullato');
      const azioni0 = await app.evaluate(async () => { await globalThis.SN_REGISTRO_CAMBI.attesa(); return globalThis.SN_REGISTRO_CAMBI.lista().length; });
      const id = ordine[0];
      const b = await fermo(menu.locator(`.sn-menu-row:not(.sn-menu-altro) [data-sn-icon-id="${id}"]`));
      await mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await mouse.down();
      await mouse.move(b.x + b.width / 2 + 8, b.y + b.height / 2 + 3, { steps: 4 });
      await mouse.move(b.x + b.width / 2 + 2, b.y + b.height / 2, { steps: 3 });
      await mouse.up();
      await pausa(1500);
      menu = menuDi(page);
      const dopo = await fila(menu).catch(() => null);
      const r1 = { fila: dopo, spostate: (await spostate(app)) - s0, posati: (await menuTr(app, 'posato')) - p0, annullati: (await menuTr(app, 'annullato')) - a0 };
      const azioni1 = await app.evaluate(async () => { await globalThis.SN_REGISTRO_CAMBI.attesa(); return globalThis.SN_REGISTRO_CAMBI.lista().length; });
      test.info().annotations.push({ type: 'registro cambi dopo il rilascio al posto', description: String(azioni1 - azioni0) });
      expect(r1).toEqual({ fila: ordine, spostate: 0, posati: 0, annullati: 1 });

      // Portata dopo la seconda.
      await page.keyboard.press('Escape').catch(() => {});
      await pausa(300);
      menu = await menuSullaPagina();
      const s1 = await spostate(app); const p1 = await menuTr(app, 'posato');
      const da = await fermo(menu.locator(`.sn-menu-row:not(.sn-menu-altro) [data-sn-icon-id="share"]`));
      const davanti = await fermo(menu.locator(`.sn-menu-row:not(.sn-menu-altro) [data-sn-icon-id="pagina:help"]`));
      await mouse.move(da.x + da.width / 2, da.y + da.height / 2);
      await mouse.down();
      await mouse.move(da.x + 10, da.y + 10, { steps: 3 });
      await mouse.move(davanti.x + 4, davanti.y + davanti.height / 2, { steps: 8 });
      await mouse.up();
      await expect.poll(() => fila(menuDi(page)), { timeout: 5_000 }).toEqual(['qrCode', 'share', 'pagina:help']);
      await expect.poll(async () => ({ spostate: (await spostate(app)) - s1, posati: (await menuTr(app, 'posato')) - p1 }), { timeout: 5_000 }).toEqual({ spostate: 1, posati: 1 });
    });
  });
}
