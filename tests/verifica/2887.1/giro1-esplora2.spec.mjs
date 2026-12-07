// #2887.1 giro 1 — esplorazione: la riga riaperta dopo un ricaricamento, e un collegamento con un nome strano spinto nel «+».

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

const GRIGLIA = '#altro .dash-altro-griglia.vista';
const PIENI = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, tipo: 'sito', url: `https://pieno${i}.example.org/`, nome: i === 3 ? '<img src=x onerror=alert(1)><b>Grosso</b>' : `Pieno ${i}`, icona: '' }));

async function piena(app) {
  await app.evaluate(async (_e, v) => { await chrome.storage.local.set({ filo_barra_siti: v }); }, PIENI);
  let page = await home(app);
  await page.reload();
  page = await home(app);
  await expect(page.locator(`${GRIGLIA} .dash-altro-cella.vuota`)).toHaveCount(0, { timeout: 10_000 });
  return page;
}
const esito = async (app) => {
  const c = await chiamateAlModello(app);
  const t = [...(c[c.length - 1] || [])].reverse().find((m) => m.role === 'tool');
  return t ? String(t.content) : '';
};

test('esplora html e ricaricamento', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await piena(app);
  const posto = await page.locator(`${GRIGLIA} .dash-altro-app[data-collegamento][aria-label="<img src=x onerror=alert(1)><b>Grosso</b>"]`)
    .evaluate((b) => Number(b.closest('.dash-altro-cella').dataset.cella));
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: JSON.stringify({ operazione: 'sposta', carta: 'Pieno 25', posto: posto + 1 }) }] }, { text: 'Risposta finta.' }]);
  try {
    await page.locator('#input').fill('mossa');
    await page.locator('#sendBtn').click();
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta finta.' })).toHaveCount(1, { timeout: 15_000 });
    console.log(JSON.stringify({ tutto: await page.locator('#bubbles').evaluate((n) => n.textContent), img: await page.locator('#bubbles img[src="x"], #bubbles b').count(), esito: await esito(app) }, null, 1));
    await page.reload();
    const p2 = await home(app);
    await p2.waitForTimeout(1500);
    console.log(JSON.stringify({ ricaricata: await p2.locator('#bubbles').evaluate((n) => n.textContent) }, null, 1));
  } finally { await ripristina(app); }
});
