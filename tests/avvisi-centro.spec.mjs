// #4306 — gli avvisi al centro dello schermo: compaiono sopra ogni programma senza prendere il fuoco e spariscono da soli;
// si spengono da Preferenze e dal tasto destro della home; la riga della home rimette l'avviso di Windows. Il computer è
// finto (letture e Windows); finestra, coda, impostazioni e pagine sono quelle vere.

import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const SHOTS = join('tests', '.shots');
const CUFFIE = { indirizzo: 'AA:BB:CC:DD:EE:02', nome: 'WH-1000XM4', collegato: true, classe: 0x240404 };
const PC = {
  batteria: { livello: 41, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa' },
  bluetooth: { acceso: true, dispositivi: ['WH-1000XM4'] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};

async function avvia(app, { windows = false } = {}) {
  await app.evaluate(async (_, a) => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({ async btElenco() { return { ok: true, acceso: true, dispositivi: [{ ...a.cuffie }] }; } });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => a.pc);
    globalThis.__tace = null;
    const finta = globalThis.SN_AVVISI_CENTRO_MAIN;
    const win = { async allinea(tace) { const prima = globalThis.__tace; globalThis.__tace = tace; return { spento: tace && prima !== true }; }, rimettiSubito() {} };
    await finta.avvia({ computer: {
      finestra: async () => null, interoFinito: null, cariche: async () => new Map(), collegamenti: () => '', online: () => true,
      firmaRete: () => 'wlan=1', leggi: async () => null, nomeRete: async (n) => n, dispositivi: true, elenco: async () => ({ ok: true }),
      collegati: async () => [], radioSpenta: () => false, davanti: () => false, windows: a.windows ? win : null,
    } });
    // Ciò che arriva alla finestra: quanti avvisi, e quali suonano.
    const { finestra } = globalThis.process.getBuiltinModule('module').createRequire(a.radice)('./src/main/avvisoCentro.js');
    const wc = finestra().webContents;
    globalThis.__mostrati = [];
    const manda = wc.send.bind(wc);
    wc.send = (canale, v) => { if (canale === 'avviso-centro:mostra') globalThis.__mostrati.push(v); return manda(canale, v); };
  }, { pc: PC, cuffie: CUFFIE, windows, radice: join(process.cwd(), 'package.json') });
}
const scende = (app, da, a) => app.evaluate(async (_, [x, y]) => {
  for (let livello = x; livello >= y; livello--) {
    globalThis.SN_AVVISI_CENTRO_MAIN._perProve.batteria({ livello, collegata: false });
    await new Promise((r) => setTimeout(r, 60));
  }
}, [da, a]);
const mostrati = (app) => app.evaluate(() => globalThis.__mostrati.map((v) => ({ tipo: v.tipo, livello: v.livello, suona: v.suona > 0 })));
const impostazione = (app, k) => app.evaluate(async (_, x) => (await globalThis.SN_STORAGE.getSettings()).avvisiCentro[x], k);
const voce = (page, v) => page.locator(`#altro .dash-sis-voce[data-voce="${v}"]`);

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_AVVISI_CENTRO_MAIN._perProve.ferma();
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
  }).catch(() => {});
});

test('la batteria dal 41 al 5%: dieci avvisi e due suoni, chi scrive non perde il fuoco, e l\'avviso sparisce da solo', async ({ app }) => {
  await avvia(app);
  const page = await home(app);
  await page.locator('#input').click();
  const stato = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('avviso-centro'));
    return { visibile: w.isVisible(), fuoco: w.isFocused(), prendeIlFuoco: w.isFocusable(), sopra: w.isAlwaysOnTop() };
  });
  const scesa = scende(app, 41, 5);
  await page.keyboard.type('la tesi continua', { delay: 60 });
  expect(await stato()).toEqual({ visibile: true, fuoco: false, prendeIlFuoco: false, sopra: true });
  await scesa;
  await expect(page.locator('#input')).toBeFocused();
  await expect(page.locator('#input')).toHaveValue('la tesi continua');
  const visti = await mostrati(app);
  expect(visti.map((v) => v.livello)).toEqual([40, 30, 20, 15, 10, 9, 8, 7, 6, 5]);
  expect(visti.filter((v) => v.suona).map((v) => v.livello)).toEqual([10, 6]);
  await expect.poll(async () => (await stato()).visibile, { timeout: 6000 }).toBe(false);
});

test('si spegne dal tasto destro della home e si riaccende in Preferenze, che mostra subito l\'esempio; un dispositivo solo si zittisce e si rimette', async ({ app, openTab }) => {
  await avvia(app);
  await scende(app, 41, 41);
  const page = await home(app);
  await expect(voce(page, 'batteria')).toBeVisible({ timeout: 8000 });
  await voce(page, 'batteria').click({ button: 'right' });
  await page.screenshot({ path: join(SHOTS, '4306-tasto-destro.png') });
  await page.locator('.dash-sis-box').getByText('Spegni gli avvisi sullo schermo').click();
  await expect.poll(() => impostazione(app, 'batteria')).toBe(false);

  await voce(page, 'bluetooth').click({ button: 'right' });
  await page.locator('.dash-sis-box .dash-sis-disp', { hasText: 'WH-1000XM4' }).click({ button: 'right' });
  const zittisci = menuDi(page).locator('.sn-menu-item', { hasText: 'Spegni gli avvisi di questo dispositivo' });
  await zittisci.click();

  const prefs = await openTab('filo://preferences/preferences.html#sec-avvisi-centro');
  await expect(prefs.locator('#centroBatteria')).not.toBeChecked({ timeout: 8000 });
  await expect(prefs.locator('#centroRete')).toBeChecked();
  await expect(prefs.locator('#avvisiCentroZittiti')).toContainText('WH-1000XM4');
  await prefs.locator('#sec-avvisi-centro').scrollIntoViewIfNeeded();
  await prefs.screenshot({ path: join(SHOTS, '4306-preferenze.png') });
  await prefs.locator('#centroBatteria').check();
  await expect.poll(() => impostazione(app, 'batteria')).toBe(true);
  await expect.poll(async () => (await mostrati(app)).at(-1)).toMatchObject({ tipo: 'soglia', livello: 20 });
  await prefs.locator('#avvisiCentroZittiti button').click();
  await expect(prefs.locator('#centroZittiti')).toBeHidden();
});

test('la riga della home: «Rimetti quello di Windows» spegne l\'avviso di Filo e riaccende quello, «Annulla» torna indietro', async ({ app }) => {
  await avvia(app, { windows: true });
  await scende(app, 41, 41);
  const page = await home(app);
  const carta = page.locator('.dash-carta', { hasText: 'Da ora ti avviso io della batteria' });
  await expect(carta).toBeVisible({ timeout: 8000 });
  await page.screenshot({ path: join(SHOTS, '4306-riga.png') });
  await carta.getByRole('button', { name: 'Rimetti quello di Windows' }).click();
  const dopo = page.locator('.dash-carta', { hasText: 'Ti avvisa Windows' });
  await expect(dopo).toBeVisible();
  expect([await impostazione(app, 'batteria'), await app.evaluate(() => globalThis.__tace)]).toEqual([false, false]);
  await dopo.getByRole('button', { name: 'Annulla' }).click();
  await expect(carta).toBeVisible();
  expect([await impostazione(app, 'batteria'), await app.evaluate(() => globalThis.__tace)]).toEqual([true, true]);
});
