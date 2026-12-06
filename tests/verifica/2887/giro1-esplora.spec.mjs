// Esplorazione del giro 1 di #2887: porte dell'avviso «è nel +» a griglia piena.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const GRIGLIA = '#altro .dash-altro-griglia.vista';
const PIENO = {
  batteria: { livello: 87, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 58, muto: false },
};
const pieni = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, tipo: 'sito', url: `https://pieno${i}.example.org/`, nome: `Pieno ${i}`, icona: '' }));
const layout = (app) => app.evaluate(async () => (await chrome.storage.local.get('filo_carte_home')).filo_carte_home);
const lascia = (page, u, n) => page.evaluate(({ u, n }) => {
  const dt = new DataTransfer();
  dt.setData('text/uri-list', u);
  const cella = document.querySelector(`#altro .dash-altro-griglia.vista > .dash-altro-cella[data-cella="${n}"]`);
  const r = cella.getBoundingClientRect();
  const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  cella.dispatchEvent(new DragEvent('dragover', o));
  cella.dispatchEvent(new DragEvent('drop', o));
}, { u, n });

async function conLettore(app) {
  await app.evaluate(async (_, l) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
  }, PIENO);
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await expect(page.locator(`${GRIGLIA} [data-id="volume"]`)).toHaveCount(1, { timeout: 15_000 });
  return page;
}

test('esplora: posto lasciato da una voce nascosta, griglia altrimenti piena', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await conLettore(app);
  await page.evaluate(() => window.filo.message({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { homeSistema: { bluetooth: false } } }));
  await expect(page.locator(`${GRIGLIA} [data-id="bluetooth"]`)).toHaveCount(0);
  const liberi = (await layout(app)).griglia.filter((x) => !x).length;
  await app.evaluate(async (_e, v) => { await chrome.storage.local.set({ filo_barra_siti: v }); }, pieni(liberi));
  await page.waitForTimeout(1500);
  const vuote = await page.locator(`${GRIGLIA} > .dash-altro-cella.vuota`).evaluateAll((l) => l.map((c) => c.dataset.cella));
  console.log('VUOTE', vuote, JSON.stringify((await layout(app)).griglia));
  if (!vuote.length) return;
  await lascia(page, 'https://nuovo.example.org/', Number(vuote[0]));
  await page.waitForTimeout(2000);
  console.log('FLASH', await page.locator('#dashFlash').textContent().catch(() => '-'));
  const l1 = await layout(app);
  console.log('DOPO', JSON.stringify(l1.griglia), 'RIPOSTI', JSON.stringify(l1.riposti));
  await page.evaluate(() => window.filo.message({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { homeSistema: { bluetooth: true } } }));
  await page.waitForTimeout(1500);
  console.log('BT in griglia', await page.locator(`${GRIGLIA} [data-id="bluetooth"]`).count());
  await page.locator('#altroPiu').click();
  console.log('BT nel +', await page.locator('#altroFuori [data-id="bluetooth"]').count());
});

test('esplora: siti che riempiono la griglia prima che il computer dica le sue voci', async ({ app }) => {
  test.setTimeout(90_000);
  await app.evaluate(async (_e, v) => { await chrome.storage.local.set({ filo_barra_siti: v }); }, pieni(20));
  const page = await conLettore(app).catch(() => null);
  const p = page || await home(app);
  console.log('LAYOUT', JSON.stringify(await layout(app)));
  for (const id of ['rete', 'bluetooth', 'volume', 'batteria']) console.log(id, 'griglia', await p.locator(`${GRIGLIA} [data-id="${id}"]`).count());
  await p.locator('#altroPiu').click();
  for (const id of ['rete', 'bluetooth', 'volume', 'batteria']) console.log(id, 'piu', await p.locator(`#altroFuori [data-id="${id}"]`).count());
});
