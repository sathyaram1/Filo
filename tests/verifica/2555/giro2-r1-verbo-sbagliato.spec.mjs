// Verifica #2555 giro 2, rilievo 1: il verbo di una voce scritta da una pagina di Filo si ricava dalla prima parola, e
// voci vere finiscono su un verbo che non è il loro. Le voci sono quelle che Scaricamenti e la Gestione danno al menu,
// passate dalla stessa porta delle pagine.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { home } from '../../helpers/chatFinta.mjs';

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

test('r1 la pastiglia «Tema scuro» della home: accenderla o spegnerla non si legge «Spegni Filo»', async ({ app }) => {
  const page = await home(app);
  const pastiglia = page.locator('.dash-pastiglia', { hasText: 'Tema scuro' });
  await expect(pastiglia).toBeVisible({ timeout: 8_000 });
  await pastiglia.click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  const prima = menu.locator('.sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow)').first();
  await prima.hover();
  const nome = (await menu.locator('.sn-menu-nome').textContent()) || '';
  expect(nome, 'la riga del nome dice di spegnere Filo').not.toMatch(/Spegni Filo/);
  expect(await prima.getAttribute('data-sn-verbo')).not.toBe('filoOff');
});

test('r1 la carta Impostazioni rapide della home: «Preferenze» non ha l\'icona generica dell\'elenco', async ({ app }) => {
  const page = await home(app);
  const carta = page.locator('article.dash-carta', { has: page.locator('.dash-pastiglia') });
  await expect(carta).toBeVisible({ timeout: 8_000 });
  const box = await carta.boundingBox();
  await page.mouse.click(box.x + 8, box.y + 8, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.locator('.sn-menu-griglia .sn-menu-row-btn[aria-label="Preferenze"]')).toHaveCount(1);
  const generica = await menu.valuta(() => {
    const b = document.querySelector('.sn-menu-griglia .sn-menu-row-btn[aria-label="Preferenze"]');
    const tmp = document.createElement('div');
    tmp.innerHTML = window.SN_ICONS.list(20);
    return b.querySelector('svg').innerHTML === tmp.querySelector('svg').innerHTML;
  });
  expect(generica, 'l\'icona è quella generica dell\'elenco').toBe(false);
});

test('r1 una domanda archiviata nella Gestione: «Riapri» è un\'icona sua, non una variante nascosta di «Apri»', async ({ openTab }) => {
  const pagina = await openTab('filo://downloads/downloads.html');
  await pagina.waitForLoadState('domcontentloaded');
  const menu = await apri(pagina, ['Apri', 'Discutiamone', 'Riapri']);
  const nomi = await menu.valuta(() => [...document.querySelectorAll('.sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow)')]
    .map((b) => b.getAttribute('aria-label')));
  expect(nomi).toContain('Riapri');
});
