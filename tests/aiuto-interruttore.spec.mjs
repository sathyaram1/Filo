// #841 — chiedere a Filo di spegnere l'Aiuto lo spegne davvero: la voce sparisce dal tasto destro sulla pagina e dal
// menu dell'app, Alt+H non apre il pannello (e dice perché); riacceso, tutto torna. Sulla linguetta l'Aiuto non c'è
// più (#2087, sentinella in tests/unit/menuLinguetta.test.mjs). Interruttori in Preferenze; dati vecchi lo trovano acceso.

import { test as base, expect, chiudiApp, argomentiScala } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { rmSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { statoDi, conta } from './helpers/riquadri.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// `semeDisco`: lo storage.json con cui parte l'app, come lo lascia una versione di prima.
const test = base.extend({
  semeDisco: [null, { option: true }],
  app: async ({ semeDisco }, use) => {
    const userData = cartellaTemporanea('filo-test-');
    if (semeDisco) writeFileSync(join(userData, 'storage.json'), JSON.stringify(semeDisco));
    const app = await electron.launch({
      args: [...argomentiScala, '.'],
      cwd: APP_ROOT,
      env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
    });
    await use(app);
    await chiudiApp(app);
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  },
});

const PAGINA = '<!doctype html><title>Pagina qualunque</title><body style="margin:0;padding:24px;font:16px sans-serif"><p id="p">Un paragrafo dove fare tasto destro.</p></body>';

const chiedi = (app, valore) => app.evaluate((_e, v) =>
  globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'aiuto', valore: v }), valore);

const impostazioni = (app) => app.evaluate(() => globalThis.SN_STORAGE.getSettings());

async function apriPagina(openTab, testServer) {
  const page = await openTab(testServer.html(PAGINA));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  return page;
}

// Le voci del tasto destro sulla pagina, aperto e richiuso.
async function vociPagina(page) {
  await page.locator('#p').click({ button: 'right' });
  const menu = menuDi(page).locator('.sn-menu[role=menu]');
  await expect(menu).toBeVisible();
  const voci = await menu.locator('.sn-menu-item .sn-menu-label').allTextContents();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  return voci;
}

function premiAltH(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'H', modifiers: ['alt'] });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'H', modifiers: ['alt'] });
  });
}

// La chat della home accanto alla pagina, che su un sito è l'Aiuto (#2259): aperta e a schermo.
const chatAperta = (app) => app.evaluate(({ BrowserWindow }) => {
  const c = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.chatAccanto;
  return !!(c.aperta && c.vista && c.vista.getVisible());
});

const vocesulMenuApp = (app) => app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('assistente-laterale')?.visible);

test('«spegni l\'Aiuto» lo toglie da tasto destro, menu dell\'app e Alt+H; «riaccendilo» lo rimette', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await apriPagina(openTab, testServer);
  expect(await vociPagina(page)).toContain('Chiedi a Filo');
  expect(await vocesulMenuApp(app)).toBe(true);

  const r = await chiedi(app, 'spento');
  expect(r.executed).toBe(true);
  await expect.poll(async () => (await impostazioni(app)).featureFlags.help).toBe(false);

  await expect.poll(() => vociPagina(page)).not.toContain('Chiedi a Filo');
  await expect.poll(() => vocesulMenuApp(app)).toBe(false);

  // Su un sito l'Aiuto è la chat della home accanto alla pagina (#2259): da spento il tasto lo dice nella cornice.
  const avvisi = () => shell.evaluate(() => [...document.querySelectorAll('#shell-notifs > .shell-notif')].filter((c) => c.textContent.includes('L\'Aiuto è spento')).length);
  await premiAltH(app);
  await expect.poll(avvisi, { timeout: 8000 }).toBe(1);
  // Nemmeno il canale della scheda, che le versioni di prima chiamavano dalla linguetta, apre la chat.
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  await page.waitForTimeout(600);
  expect(await chatAperta(app)).toBe(false);
  expect(await conta(app, page, '.sn-sidebar')).toBe(0);

  expect((await chiedi(app, 'acceso')).executed).toBe(true);
  await expect.poll(() => vociPagina(page)).toContain('Chiedi a Filo');
  await expect.poll(() => vocesulMenuApp(app)).toBe(true);
  await premiAltH(app);
  await expect.poll(() => chatAperta(app), { timeout: 8000 }).toBe(true);
});

test('spento con la chat dell\'Aiuto aperta, la chat se ne va', async ({ app, openTab, testServer }) => {
  await apriPagina(openTab, testServer);
  await premiAltH(app);
  await expect.poll(() => chatAperta(app), { timeout: 8000 }).toBe(true);
  expect((await chiedi(app, 'spento')).executed).toBe(true);
  await expect.poll(() => chatAperta(app), { timeout: 8000 }).toBe(false);
});

test('sotto l\'avviso del sito, da spento Alt+H e la linguetta dicono perché nella cornice', async ({ app, shell, openTab, testServer }) => {
  await apriPagina(openTab, testServer);
  await chiedi(app, 'spento');
  await expect.poll(async () => (await impostazioni(app)).featureFlags.help).toBe(false);
  // L'avviso vero chiede un sito finto in lista: qui basta che la scheda risulti coperta.
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
    const tab = tm.tabs.find((t) => t.id === tm.activeId);
    tm.avvisoSito.coperta = () => tab;
  });
  // Le carte della cornice si disegnano in un riquadro sopra le pagine: la cornice ne tiene l'elenco.
  const avvisi = () => shell.evaluate(() => [...document.querySelectorAll('#shell-notifs > .shell-notif')].filter((c) => c.textContent.includes('L\'Aiuto è spento')).length);
  await premiAltH(app);
  await expect.poll(avvisi, { timeout: 8000 }).toBe(1);
  await shell.evaluate(() => document.querySelectorAll('#shell-notifs > .shell-notif').forEach((c) => c.remove()));
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  await expect.poll(avvisi, { timeout: 8000 }).toBe(1);
});

test('in Preferenze ci sono gli interruttori: cambiano le stesse impostazioni della chat e seguono la chat', async ({ app, openTab }) => {
  const page = await openTab('filo://preferences/preferences.html');
  const aiuto = page.locator('#aiutoAcceso');
  const correttore = page.locator('#correttoreAcceso');
  await expect(aiuto).toBeChecked();
  await expect(correttore).toBeChecked();
  // #979: le categorie automatiche non ci sono più.
  await expect(page.locator('#categorieAutomatiche')).toHaveCount(0);

  // Dalla chat: la pagina aperta si aggiorna da sola.
  await chiedi(app, 'spento');
  await expect(aiuto).not.toBeChecked();
  await chiedi(app, 'acceso');
  await expect(aiuto).toBeChecked();

  // Dalla pagina: cambia la stessa impostazione che legge la chat.
  await aiuto.uncheck();
  await expect.poll(async () => (await impostazioni(app)).featureFlags.help).toBe(false);
  await correttore.uncheck();
  await expect.poll(async () => (await impostazioni(app)).featureFlags.spellcheck).toBe(false);
  await aiuto.check();
  await expect.poll(async () => (await impostazioni(app)).featureFlags).toMatchObject({ help: true, spellcheck: false });

  await page.reload();
  await expect(aiuto).toBeChecked();
  await expect(correttore).not.toBeChecked();
});

const VECCHIE = { theme: 'dark', featureFlags: { help: false, categorize: false, spellcheck: true } };

test.describe('un file di dati di prima, con l\'Aiuto spento perché era il valore di serie', () => {
  test.use({ semeDisco: { settings: VECCHIE, filo_onboarding: { done: true } } });
  test('lo trova acceso, senza un cambio inventato nel filo', async ({ app, openTab, testServer }) => {
    const page = await apriPagina(openTab, testServer);
    expect(await vociPagina(page)).toContain('Chiedi a Filo');
    const s = await impostazioni(app);
    expect(s.featureFlags.help).toBe(true);
    expect(s.theme).toBe('dark');
    const registro = await app.evaluate(async () => globalThis.SN_REGISTRO_CAMBI.lista());
    expect(JSON.stringify(registro)).not.toContain('featureFlags.help');
  });
});

test.describe('un file di dati di prima dove l\'Aiuto l\'aveva spento l\'utente', () => {
  test.use({
    semeDisco: {
      settings: VECCHIE,
      filo_onboarding: { done: true },
      filo_cambi: [
        { id: 'c1', ts: '2026-09-01T10:00:00.000Z', tipo: 'impostazioni', via: 'chat', cambi: [{ chiave: 'featureFlags.help', prima: false, dopo: true }] },
        { id: 'c2', ts: '2026-09-02T10:00:00.000Z', tipo: 'impostazioni', via: 'chat', cambi: [{ chiave: 'featureFlags.help', prima: true, dopo: false }] },
      ],
    },
  });
  test('lo trova spento', async ({ app, openTab, testServer }) => {
    const page = await apriPagina(openTab, testServer);
    expect(await vociPagina(page)).not.toContain('Chiedi a Filo');
    expect((await impostazioni(app)).featureFlags.help).toBe(false);
  });
});
