// #2976: le domande si riordinano come i feedback, dal ⇅ o col tasto destro sulla testa della lista, in ogni scheda;
// la scelta si ricorda e «Ordine predefinito» rimette priorità e gruppi. Il main è finto.
import { test, expect } from './fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';
const ora = Date.now();
function domanda(numero, over) {
  return Object.assign({
    id: `D-${numero}`, numero, stato: 'aperta', priorita: 'importante', fiducia: 'non_fidato',
    titolo: `Domanda ${numero}`, creataIl: ora - numero * 1000, modificataIl: ora - numero * 1000,
    opzioni: [], consiglio: null, conversazione: [],
  }, over);
}
// Numeri, priorità, gruppi e tipi scelti perché ogni ordine dia una sequenza diversa.
const DOMANDE = [
  domanda(3, { gruppo: 'Login', creataIl: ora - 90000 }),
  domanda(10, { priorita: 'bloccante' }),
  domanda(5, { gruppo: 'login', creataIl: ora - 80000 }),
  domanda(12, { priorita: 'quando_puoi', tipo: 'da_fare' }),
  domanda(20, { stato: 'chiusa', priorita: 'bloccante', modificataIl: ora - 5000 }),
  domanda(2, { stato: 'chiusa', priorita: 'quando_puoi', modificataIl: ora - 1000 }),
];

async function apri(page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((d) => window.__mgTest.setDomande(d), DOMANDE);
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  await expect(page.locator('#panel-domande')).toHaveClass(/mg-panel--active/);
}
const righe = (page) => page.locator('#mgDomandeLista .mg-domanda').evaluateAll((ls) => ls.map((l) => l.dataset.id));
const teste = (page) => page.locator('#mgDomandeLista .mg-domande-prio').allTextContents();
async function scegli(page, voce, colDestro) {
  if (colDestro) await page.locator('#mgDomandeTitolo').click({ button: 'right' });
  else await page.locator('#mgDomandeSortBtn').click();
  const menu = page.locator('.mg-ctxmenu');
  await expect(menu).toBeVisible();
  await menu.locator('.sn-select-option', { hasText: voce }).click();
  await expect(menu).toHaveCount(0);
}

test('il ⇅ riordina le domande da rispondere per numero, priorità e tipo, e l’ordine predefinito torna coi gruppi', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page);
  await expect.poll(() => righe(page)).toEqual(['D-10', 'D-3', 'D-5', 'D-12']);
  await expect(page.locator('#mgDomandeLista .mg-domande-gruppo')).toHaveCount(1);
  await page.locator('#mgDomandeCol').screenshot({ path: 'tests/.shots/manage-domande-ordine-predefinito.png' });
  const btn = page.locator('#mgDomandeSortBtn');
  await expect(btn).toBeVisible();
  await expect(btn).not.toHaveClass(/mg-sort-btn--active/);

  await scegli(page, 'Per numero (recenti prima)');
  await expect.poll(() => righe(page)).toEqual(['D-12', 'D-10', 'D-5', 'D-3']);
  // Un ordine scelto scioglie gruppi e intestazioni: «Login» non tiene più insieme D-3 e D-5.
  await expect(page.locator('#mgDomandeLista .mg-domande-gruppo')).toHaveCount(0);
  expect(await teste(page)).toEqual([]);
  await expect(btn).toHaveClass(/mg-sort-btn--active/);
  await expect(btn).toHaveAttribute('title', /Per numero \(recenti prima\)/);
  await page.locator('#mgDomandeCol').screenshot({ path: 'tests/.shots/manage-domande-ordine-numero.png' });

  // Lo stesso menu dal tasto destro sulla testa della lista, con la scelta attiva segnata.
  await page.locator('#mgDomandeTitolo').click({ button: 'right' });
  await expect(page.locator('.mg-ctxmenu .sn-select-option[aria-checked="true"]')).toContainText('Per numero (recenti prima)');
  await page.keyboard.press('Escape');
  await expect(page.locator('.mg-ctxmenu')).toHaveCount(0);

  await scegli(page, 'Per numero (vecchie prima)', true);
  await expect.poll(() => righe(page)).toEqual(['D-3', 'D-5', 'D-10', 'D-12']);

  await scegli(page, 'Per priorità');
  await expect.poll(() => righe(page)).toEqual(['D-10', 'D-3', 'D-5', 'D-12']);
  expect(await teste(page)).toEqual(['Bloccanti', 'Importanti', 'Quando puoi']);
  await expect(page.locator('#mgDomandeLista .mg-domande-gruppo')).toHaveCount(0);

  await scegli(page, 'Prima le da fare');
  await expect.poll(() => righe(page)).toEqual(['D-12', 'D-10', 'D-3', 'D-5']);

  // La scelta d'insieme segue l'ordine a schermo.
  await page.locator('#mgDomandeTutte').check();
  await expect(page.locator('#mgDomandeConsiglioSel')).toHaveText('Applica il consiglio (4)');
  await page.locator('#mgDomandeTutte').uncheck();

  await scegli(page, 'Ordine predefinito');
  await expect.poll(() => righe(page)).toEqual(['D-10', 'D-3', 'D-5', 'D-12']);
  await expect(page.locator('#mgDomandeLista .mg-domande-gruppo')).toHaveCount(1);
  await expect(btn).not.toHaveClass(/mg-sort-btn--active/);
});

test('l’ordine vale anche in archivio e si ricorda alla riapertura della Gestione', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page);
  await page.locator('.mg-tab[data-tab="domande-archivio"]').click();
  // Predefinito in archivio: dalla più recente.
  await expect.poll(() => righe(page)).toEqual(['D-2', 'D-20']);
  await scegli(page, 'Per numero (recenti prima)');
  await expect.poll(() => righe(page)).toEqual(['D-20', 'D-2']);
  await scegli(page, 'Per priorità');
  expect(await teste(page)).toEqual(['Bloccanti', 'Quando puoi']);
  await expect.poll(() => righe(page)).toEqual(['D-20', 'D-2']);
  await scegli(page, 'Per numero (vecchie prima)');
  await expect.poll(() => righe(page)).toEqual(['D-2', 'D-20']);

  await page.reload();
  await apri(page);
  await expect(page.locator('#mgDomandeSortBtn')).toHaveClass(/mg-sort-btn--active/);
  await page.locator('.mg-tab[data-tab="domande"]').click();
  await expect.poll(() => righe(page)).toEqual(['D-3', 'D-5', 'D-10', 'D-12']);
  await page.evaluate(() => document.documentElement.setAttribute('data-sn-theme', 'dark'));
  await page.locator('#mgDomandeCol').screenshot({ path: 'tests/.shots/manage-domande-ordine-scuro.png' });
});
