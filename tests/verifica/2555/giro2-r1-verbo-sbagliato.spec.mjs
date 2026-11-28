// Verifica #2555 giro 2, rilievo 1: il verbo di una voce scritta da una pagina di Filo si ricava dalla prima parola, e
// voci vere finiscono su un verbo che non è il loro. Le voci sono quelle che Scaricamenti e la Gestione danno al menu,
// passate dalla stessa porta delle pagine.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

async function apri(pagina, etichette) {
  await pagina.evaluate((et) => {
    window.__fatto = [];
    window.SN_MENU_ICONS.apriVoci({ x: 200, y: 200, voci: et.map((label) => ({ label, onClick: () => window.__fatto.push(label) })) });
  }, etichette);
  const menu = menuDi(pagina);
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  return menu;
}

async function nomeAlPassaggio(menu, etichetta) {
  const b = menu.locator(`.sn-menu-griglia .sn-menu-row-btn[aria-label="${etichetta}"]`);
  await expect(b, `«${etichetta}» non è un'icona sua`).toHaveCount(1);
  await b.hover();
  return (await menu.locator('.sn-menu-nome').textContent()) || '';
}

test('r1 uno scaricamento in corso: «Pausa» non si legge «Ferma», «Annulla» non ha l\'icona di annullare l\'ultima azione', async ({ openTab }) => {
  const pagina = await openTab('filo://downloads/downloads.html');
  await pagina.waitForLoadState('domcontentloaded');
  const menu = await apri(pagina, ['Pausa', 'Annulla', 'Copia percorso', 'Ri-scarica', 'Rimuovi dalla lista']);
  expect(await nomeAlPassaggio(menu, 'Pausa')).not.toMatch(/^Ferma/);
  const annulla = await menu.valuta(() => {
    const b = document.querySelector('.sn-menu-griglia .sn-menu-row-btn[aria-label="Annulla"]');
    return b ? b.dataset.snVerbo : null;
  });
  expect(annulla, 'annullare uno scaricamento non è annullare l\'ultima azione').not.toBe('undo');
});

test('r1 una domanda archiviata nella Gestione: «Riapri» è un\'icona sua, non una variante nascosta di «Apri»', async ({ openTab }) => {
  const pagina = await openTab('filo://downloads/downloads.html');
  await pagina.waitForLoadState('domcontentloaded');
  const menu = await apri(pagina, ['Apri', 'Discutiamone', 'Riapri']);
  const nomi = await menu.valuta(() => [...document.querySelectorAll('.sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow)')]
    .map((b) => b.getAttribute('aria-label')));
  expect(nomi).toContain('Riapri');
});
