// Esplorazione del giro 1 di #2887: porte dell'avviso «è nel +» a griglia piena.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

const GRIGLIA = '#altro .dash-altro-griglia.vista';
const pieni = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, tipo: 'sito', url: `https://pieno${i}.example.org/`, nome: `Pieno ${i}`, icona: '' }));
async function conCollegamenti(app, voci) {
  await app.evaluate(async (_e, v) => { await chrome.storage.local.set({ filo_barra_siti: v }); }, voci);
  const page = await home(app);
  await page.reload();
  return home(app);
}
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

test('esplora: posto vuoto di una voce nascosta, griglia altrimenti piena', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await conCollegamenti(app, pieni);
  await expect(page.locator(`${GRIGLIA} > .dash-altro-cella.vuota`)).toHaveCount(0, { timeout: 10_000 });
  await page.evaluate(() => window.filo.message({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { homeSistema: { bluetooth: false } } }));
  await page.waitForTimeout(1500);
  const vuote = await page.locator(`${GRIGLIA} > .dash-altro-cella.vuota`).evaluateAll((l) => l.map((c) => c.dataset.cella));
  console.log('VUOTE dopo nascosto', vuote, JSON.stringify((await layout(app)).griglia));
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

test('esplora: a parole un sito dal «+» al posto di Memorie, a griglia piena', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await conCollegamenti(app, pieni);
  await expect(page.locator(`${GRIGLIA} > .dash-altro-cella.vuota`)).toHaveCount(0, { timeout: 10_000 });
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'BARRA_SITI', arguments: JSON.stringify({ operazione: 'sposta', voce: 'Pieno 19', prima: 'Memorie' }) }] }, { text: 'Fatto uno.' },
    { toolCalls: [{ id: 'c2', name: 'CARTA_HOME', arguments: JSON.stringify({ operazione: 'sposta', carta: 'Pieno 18', posto: 1 }) }] }, { text: 'Fatto due.' }]);
  try {
    await page.locator('#input').fill('metti pieno 19 al posto di memorie');
    await page.locator('#sendBtn').click();
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto uno.' })).toHaveCount(1, { timeout: 15_000 });
    const c = await chiamateAlModello(app);
    const t = [...(c[c.length - 1] || [])].reverse().find((m) => m.role === 'tool');
    console.log('TOOL1', String(t && t.content).slice(0, 600));
    console.log('FLASH1', await page.locator('#dashFlash').textContent().catch(() => '-'));
    await page.locator('#input').fill('metti pieno 18 al primo posto');
    await page.locator('#sendBtn').click();
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto due.' })).toHaveCount(1, { timeout: 15_000 });
    const c2 = await chiamateAlModello(app);
    const t2 = [...(c2[c2.length - 1] || [])].reverse().find((m) => m.role === 'tool');
    console.log('TOOL2', String(t2 && t2.content).slice(0, 600));
    console.log('RIGHE', (await page.locator('#bubbles').innerText()).slice(0, 1500));
    console.log('FLASH2', await page.locator('#dashFlash').textContent().catch(() => '-'));
  } finally { await ripristina(app); }
});

test('esplora: un\'app presa dal «+» lasciata su Memorie a griglia piena', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await conCollegamenti(app, pieni);
  await expect(page.locator(`${GRIGLIA} > .dash-altro-cella.vuota`)).toHaveCount(0, { timeout: 10_000 });
  await page.locator('#altroPiu').click();
  const da = page.locator('#altroFuori .dash-altro-app').first();
  await expect(da).toBeVisible();
  const nome = await da.getAttribute('aria-label');
  const a = page.locator(`${GRIGLIA} > .dash-altro-cella:has(> [data-id="cronologia"])`);
  const s = await da.boundingBox();
  const t = await a.boundingBox();
  console.log('BOX', JSON.stringify(s), JSON.stringify(t));
  await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(s.x + s.width / 2 + ((t.x + t.width / 2) - (s.x + s.width / 2)) * i / 8, s.y + s.height / 2 + ((t.y + t.height / 2) - (s.y + s.height / 2)) * i / 8);
  await page.mouse.up();
  await page.waitForTimeout(1500);
  console.log('PRESO', nome, 'FLASH3', await page.locator('#dashFlash').textContent().catch(() => '-'));
  console.log('MEMORIE in griglia', await page.locator(`${GRIGLIA} [data-id="cronologia"]`).count());
});
