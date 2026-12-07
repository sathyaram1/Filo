// #2887.1 giro 1 — a parole, a griglia piena: anche il sito nuovo che non ci sta e la carta tolta che non trova posto
// finiscono nel «+», e Filo (e la riga) lo devono dire come per l'app spinta fuori.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

const GRIGLIA = '#altro .dash-altro-griglia.vista';
const PIENI = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, tipo: 'sito', url: `https://pieno${i}.example.org/`, nome: `Pieno ${i}`, icona: '' }));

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
async function aParole(app, page, tipo, args) {
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: tipo, arguments: JSON.stringify(args) }] }, { text: 'Risposta finta.' }]);
  await page.locator('#input').fill('mossa a parole');
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta finta.' })).toHaveCount(1, { timeout: 15_000 });
}

test('r1 a griglia piena «metti wikipedia fra le app»: il sito va nel «+» e Filo legge che è lì', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await piena(app);
  try {
    await aParole(app, page, 'BARRA_SITI', { operazione: 'aggiungi', elemento: 'wikipedia.org' });
    await expect(page.locator(`${GRIGLIA} .dash-altro-app[aria-label="wikipedia.org"]`)).toHaveCount(0);
    await expect(page.locator('#bubbles')).toContainText('nel «+»');
    expect(await esito(app)).toContain('nel «+»');
  } finally { await ripristina(app); }
});

test('r1 a griglia piena «togli la carta dell\'Editor»: l\'Editor va nel «+», e né la riga né Filo dicono che è un\'icona fra le app', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await piena(app);
  try {
    await aParole(app, page, 'CARTA_HOME', { operazione: 'togli', carta: 'editor' });
    await expect(page.locator('#tieni .dash-carta[data-chiave="editor"]')).toHaveCount(0);
    await expect(page.locator(`${GRIGLIA} .dash-altro-app[data-id="editor"]`)).toHaveCount(0);
    await expect(page.locator('#bubbles')).toContainText('Editor è nel «+»');
    const e = await esito(app);
    expect(e).not.toContain('ora è un\'icona fra le app');
    expect(e).toContain('nel «+»');
  } finally { await ripristina(app); }
});
