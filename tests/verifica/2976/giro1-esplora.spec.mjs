// Esplorazione della verifica #2976: ordine delle domande in ogni scheda, con filtri, aperta, viste a larghezza vera.
import { test, expect } from '../../fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';
const ora = Date.now();
function domanda(numero, over) {
  return Object.assign({
    id: `D-${numero}`, numero, stato: 'aperta', priorita: 'importante', fiducia: 'non_fidato',
    titolo: `Domanda numero ${numero} con un titolo abbastanza lungo da andare a capo`, creataIl: ora - numero * 1000, modificataIl: ora - numero * 1000,
    opzioni: [], consiglio: null, conversazione: [],
  }, over);
}
const DOMANDE = [
  domanda(83, { gruppo: 'Protezione dai siti' }),
  domanda(232, { fiducia: 'fidato' }),
  domanda(248, { gruppo: 'Protezione dai siti' }),
  domanda(9, { priorita: 'bloccante', fiducia: 'fidato' }),
  domanda(300, { priorita: 'quando_puoi', tipo: 'da_fare' }),
  domanda(150, { stato: 'smistamento' }),
  domanda(140, { stato: 'smistamento', priorita: 'bloccante' }),
  { id: 'senza-numero', stato: 'aperta', priorita: 'importante', fiducia: 'non_fidato', titolo: 'Senza numero', creataIl: ora, modificataIl: ora, opzioni: [], consiglio: null, conversazione: [] },
];

async function apri(page, lista = DOMANDE) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((d) => window.__mgTest.setDomande(d), lista);
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  await expect(page.locator('#panel-domande')).toHaveClass(/mg-panel--active/);
}
const righe = (page) => page.locator('#mgDomandeLista .mg-domanda').evaluateAll((ls) => ls.map((l) => l.dataset.id));
async function scegli(page, voce) {
  await page.locator('#mgDomandeSortBtn').click();
  const menu = page.locator('.mg-ctxmenu');
  await expect(menu).toBeVisible();
  await menu.locator('.sn-select-option', { hasText: voce }).click();
  await expect(menu).toHaveCount(0);
}

test('esplora', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page);
  console.log('predef', await righe(page));
  await page.locator('#mgDomandeCol').screenshot({ path: 'tests/.shots/v2976-predef.png' });
  await scegli(page, 'Per numero (recenti prima)');
  console.log('num', await righe(page));
  await page.locator('#mgDomandeCol').screenshot({ path: 'tests/.shots/v2976-num.png' });
  console.log('aperta', await page.locator('#mgDomandeLista .mg-domanda[aria-current], #mgDomandeLista .mg-domanda.mg-domanda--aperta').evaluateAll((ls) => ls.map((l) => l.dataset.id)));
  await page.locator('#mgDomandeFiduciaFiltro').click();
  console.log('num+nonfidate', await righe(page));
  await page.locator('#mgDomandeFiduciaFiltro').click();
  await scegli(page, 'Per numero (vecchie prima)');
  console.log('vecchie', await righe(page));
  await page.locator('.mg-tab[data-tab="domande-smistamento"]').click();
  console.log('smist vecchie', await righe(page));
  // Tasto destro sul pulsante «Solo non fidate» e sulla casella «scegli tutte»: cosa si apre?
  await page.locator('#mgDomandeFiduciaFiltro').click({ button: 'right' });
  console.log('menu su filtro', await page.locator('.mg-ctxmenu').count());
  await page.keyboard.press('Escape');
  await page.locator('.mg-tab[data-tab="domande"]').click();
  // Nuova domanda arrivata a lista riordinata.
  await page.evaluate((d) => window.__mgTest.setDomande(d), [...DOMANDE, domanda(1, {})]);
  console.log('dopo arrivo', await righe(page));
  // Tastiera: il menu si apre e si sceglie con le frecce?
  await page.locator('#mgDomandeSortBtn').focus();
  await page.keyboard.press('Enter');
  console.log('menu da tastiera', await page.locator('.mg-ctxmenu').count());
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  console.log('dopo tastiera', await righe(page), await page.locator('.mg-ctxmenu').count());
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.documentElement.setAttribute('data-sn-theme', 'dark'));
  await page.locator('#mgDomandeSortBtn').hover();
  await page.locator('#mgDomandeCol').screenshot({ path: 'tests/.shots/v2976-scuro.png' });
  await page.locator('#mgDomandeTitolo').click({ button: 'right' });
  await page.screenshot({ path: 'tests/.shots/v2976-menu.png' });
  await page.keyboard.press('Escape');
  await page.locator('#mgSearchToggle').click();
  await page.locator('#mgSearchInput').fill('D-83');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(3000);
  console.log('sezione attiva', await page.locator('.mg-sezione[aria-selected="true"], .mg-sezione.mg-sezione--active').allTextContents());
  console.log('vuoto', await page.locator('#mgListEmpty').textContent(), await page.locator('#mgSearchMsg').textContent());
  await page.screenshot({ path: 'tests/.shots/v2976-lente.png' });
});
