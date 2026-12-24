// #3497, giro 3, r2: chi scrive in Opzioni un altro modello di un produttore ammesso legge quanto costa mentre sceglie,
// non dopo aver riaperto la pagina.
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { accendi, spegni, coiCrediti, stato } from './giro3-finto-openrouter.mjs';

test.beforeAll(accendi);
test.afterAll(spegni);
test.beforeEach(() => { stato.azzera(); });

async function apri(openTab) {
  const o = await openTab('filo://options/options.html');
  await expect(o.locator('#aggiungiScelta')).toBeVisible({ timeout: 20_000 });
  return o;
}
const riga = (o) => o.locator('.sn-scelta-row[data-action="image_gen"]');

test('r2 l\'id di Recraft scritto in Opzioni porta il suo costo mentre si sceglie', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const o = await apri(openTab);
  await o.locator('#aggiungiScelta').selectOption('image_gen');
  await expect(riga(o)).toContainText(/crediti · 5-8 s/, { timeout: 15_000 });
  await riga(o).locator('.sn-chain-input').first().fill('recraft/recraft-v4.1-flash');
  await o.keyboard.press('Tab');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).modelliScelti.image_gen), { timeout: 10_000 }).toMatch(/^recraft\//);
  const subito = await expect(riga(o)).not.toContainText('prezzo non noto', { timeout: 15_000 }).then(() => '', (e) => e);
  if (subito) {
    const testoPrima = await riga(o).innerText();
    await o.reload();
    await expect(riga(o)).toContainText('crediti', { timeout: 20_000 });
    await o.waitForTimeout(3000);
    console.log('[r2] mentre si sceglie:', JSON.stringify(testoPrima), '· riaperta la pagina:', JSON.stringify(await riga(o).innerText()));
    await o.screenshot({ path: join(process.cwd(), 'tests', '.shots', 'g3-r2-riaperta.png') });
    throw subito;
  }
});

test('r2 il cambio di modello chiesto in chat dice il costo prima del sì', async ({ app }) => {
  await coiCrediti(app);
  const v = await app.evaluate(async () => {
    const rq = process.mainModule.require;
    const path = rq('node:path');
    const servizio = (n) => rq(path.join(process.cwd(), 'src', 'main', 'services', n));
    return servizio('costoModelli.js').verificaCambio(
      { action: 'image_gen', refs: ['recraft/recraft-v4.1-flash'], nome: 'Immagini create in chat' }, { Defaults: servizio('defaultsStore.js') });
  });
  console.log('[r2] la conferma in chat:', JSON.stringify(v));
  expect(v.rifiuto || '').toBe('');
  expect(v.costo).toMatch(/\d/);
});
