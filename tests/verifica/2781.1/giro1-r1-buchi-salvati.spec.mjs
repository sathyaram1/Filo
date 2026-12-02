// Verifica #2781.1 giro 1, rilievo 1: una disposizione salvata dalla versione che ha portato la griglia (ogni voce del
// computer col suo posto) su un computer fisso senza Bluetooth e senza batteria: le app devono stare una dopo l'altra.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const FISSO = { batteria: null, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: null, volume: { livello: 40, muto: false } };
// Com'era salvata dopo un qualunque cambio alla home (anche solo una carta di sinistra nascosta) con la versione 0.2.315.
const SALVATA = {
  versione: 2,
  destra: ['editor', 'mazzi', 'suggerimenti', 'rapide'],
  tolte: [],
  griglia: ['cerca', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca', 'impostazioni', 'profilo', 'ora',
    'rete', 'bluetooth', 'volume', 'batteria', null, null, null, null, null, null, null, null],
  riposti: [],
  sinistra: [],
  nascoste: ['download:vecchio'],
};

const posti = (page) => page.evaluate(() => [...document.querySelectorAll('#altro .dash-altro-griglia.vista > .dash-altro-cella[data-cella]')]
  .map((c) => { const a = c.querySelector(':scope > [data-id]'); return a ? a.dataset.id : null; }));

test('r1 una disposizione salvata con la versione di ieri non lascia il buco del Bluetooth su un computer che non ce l\'ha', async ({ app }) => {
  test.setTimeout(60_000);
  await app.evaluate(async (_, { l, salvata }) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
    await chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME]: salvata });
  }, { l: FISSO, salvata: SALVATA });
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altro .dash-altro-cella:has(> [data-id="volume"])')).toHaveCount(1, { timeout: 15_000 });
  const p = await posti(page);
  expect(p.slice(7, 11)).toEqual(['ora', 'rete', 'volume', null]);
  expect(p.filter(Boolean)).toEqual(p.slice(0, p.filter(Boolean).length));
});

test('r1 per Filo la griglia è quella dello schermo: una voce che il computer non dice non ha un posto', async ({ app }) => {
  test.setTimeout(60_000);
  await app.evaluate(async (_, { l, salvata }) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
    await chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME]: salvata });
  }, { l: FISSO, salvata: SALVATA });
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altro .dash-altro-cella:has(> [data-id="volume"])')).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator('#altro .dash-altro-cella:has(> [data-id="bluetooth"])')).toHaveCount(0);
  // Dove sta ogni app glielo dice l'esito di una mossa da riprovare: la si chiede con un nome che non c'è.
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: '{"operazione":"sposta","carta":"la carta del gelato","posto":3}' }] }, { text: 'Fatto.' }]);
  await page.locator('#input').fill('sposta la carta del gelato');
  await page.locator('#sendBtn').click();
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBe(2);
  const chiamate = await chiamateAlModello(app);
  const t = [...(chiamate[chiamate.length - 1] || [])].reverse().find((m) => m.role === 'tool');
  const esito = t ? String(t.content) : '';
  expect(esito).toMatch(/"griglia":\[/);
  expect(esito).not.toMatch(/"griglia":\[[^\]]*"Bluetooth"/);
});
