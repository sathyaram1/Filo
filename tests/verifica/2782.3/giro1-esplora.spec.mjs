// Verifica #2782.3 giro 1, esplorazione: le linee restano solo fra due voci anche quando una voce sparisce dopo l'apertura.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const aVista = (menu) => menu.principale.evaluate((p) => [...p.children].filter((n) => n.getClientRects().length).map((n) => {
  if (n.classList.contains('sn-menu-sep')) return 'linea';
  if (n.classList.contains('sn-menu-griglia')) return 'icone';
  return (n.querySelector('.sn-menu-label') || n).textContent.trim();
}));

async function apri(openTab, voci) {
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1' && !!window.SN_MENU, null, { timeout: 10_000 });
  await page.evaluate(`window.__snAgg = null; SN_MENU.open({ x: 200, y: 120, items: ${voci} }); true`);
  return { page, menu: menuDi(page) };
}

test('la proposta tolta dopo l\'apertura non lascia una linea in fondo', async ({ openTab }) => {
  const { page, menu } = await apri(openTab, `[
    { type: 'item', label: 'Voce di prova', onClick() {} },
    { type: 'inline', content: 'Primo' },
    { type: 'separator' },
    { type: 'correction', label: 'proposta', onClick() {}, onMount: (_r, u) => { window.__snAgg = u; } },
    { type: 'separator' },
  ]`);
  await expect.poll(() => aVista(menu)).toEqual(['icone', 'Primo', 'linea', 'proposta']);
  await page.evaluate(() => window.__snAgg({ remove: true }));
  await expect.poll(() => aVista(menu)).toEqual(['icone', 'Primo']);
});

test('la proposta nascosta dopo l\'apertura non lascia una linea in fondo', async ({ openTab }) => {
  const { page, menu } = await apri(openTab, `[
    { type: 'item', label: 'Voce di prova', onClick() {} },
    { type: 'inline', content: 'Primo' },
    { type: 'separator' },
    { type: 'correction', label: 'proposta', onClick() {}, onMount: (_r, u) => { window.__snAgg = u; } },
  ]`);
  await expect.poll(() => aVista(menu)).toEqual(['icone', 'Primo', 'linea', 'proposta']);
  await page.evaluate(() => window.__snAgg({ hidden: true }));
  await expect.poll(() => aVista(menu)).toEqual(['icone', 'Primo']);
  await page.evaluate(() => window.__snAgg({ hidden: false }));
  await expect.poll(() => aVista(menu)).toEqual(['icone', 'Primo', 'linea', 'proposta']);
});

test('una spiegazione tolta dopo l\'apertura non lascia una linea in fondo', async ({ openTab }) => {
  const { page, menu } = await apri(openTab, `[
    { type: 'item', label: 'Voce di prova', onClick() {} },
    { type: 'inline', content: 'Primo' },
    { type: 'separator' },
    { type: 'inline', content: 'Secondo', onMount: (el) => { window.__snEl = el; } },
  ]`);
  await expect.poll(() => aVista(menu)).toEqual(['icone', 'Primo', 'linea', 'Secondo']);
  await page.evaluate(() => window.__snEl.remove());
  await expect.poll(() => aVista(menu)).toEqual(['icone', 'Primo']);
  await page.screenshot({ path: 'tests/.shots/verifica-2782.3-esplora.png' });
});
