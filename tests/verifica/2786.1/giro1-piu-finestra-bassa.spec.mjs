// #2786.1 giro 1: in una finestra bassa il «+» aperto deve mostrare i tasti fuori vista senza scorrere a mano, e la X non
// deve prendersi una riga tutta sua. Le foto (prima e dopo) vanno in tests/.shots/.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOTS = join(ROOT, 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });

async function finestra(app, alta) {
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((w) => w._filoTabs)), { timeout: 15_000 }).toBe(true);
  await app.evaluate(({ BrowserWindow }, h) => BrowserWindow.getAllWindows().find((w) => w._filoTabs).setSize(1366, h), alta);
}

// Mette nel «+» i tasti chiesti, col tasto destro come farebbe l'utente.
async function casaConFuori(app, alta, ids) {
  await homeIntera(app);
  await finestra(app, alta);
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  for (const id of ids) {
    const b = page.locator(`#altro .dash-altro-griglia.vista .dash-altro-app[data-id="${id}"]`);
    await b.click({ button: 'right' });
    await menuDi(page).scegli('Metti nel «+»');
    await expect(page.locator(`#altroFuori .dash-altro-app[data-id="${id}"]`)).toHaveCount(1);
  }
  return page;
}

// Ogni tasto del pannello si vede davvero: dentro la colonna e non coperto da altro.
const inVista = (page) => page.evaluate(() => {
  const col = document.getElementById('right').getBoundingClientRect();
  return [...document.querySelectorAll('#altroFuori .dash-altro-app')].map((b) => {
    const r = b.getBoundingClientRect();
    const x = r.left + r.width / 2; const y = r.top + r.height / 2;
    const dentro = r.top >= col.top - 1 && r.bottom <= col.bottom + 1 && r.bottom <= innerHeight;
    const sopra = document.elementFromPoint(x, y);
    return { id: b.dataset.id, visto: dentro && !!sopra && b.contains(sopra) };
  });
});

const aspettaFermo = (page) => page.waitForFunction(() => new Promise((ok) => {
  const c = document.getElementById('right'); const a = c.scrollTop;
  setTimeout(() => ok(c.scrollTop === a), 250);
}), null, { timeout: 5_000 });

for (const alta of [800, 600]) {
  test(`finestra alta ${alta}: il clic sul «+» mostra il Profilo e gli altri tasti fuori vista, senza scorrere a mano`, async ({ app }) => {
    const page = await casaConFuori(app, alta, ['profilo', 'impostazioni', 'bacheca']);
    await page.screenshot({ path: join(SHOTS, `2786.1-giro1-${alta}-chiuso.png`) });
    await page.locator('#altroPiu').click();
    await expect(page.locator('#altroFuori')).toBeVisible();
    await aspettaFermo(page);
    await page.screenshot({ path: join(SHOTS, `2786.1-giro1-${alta}-aperto.png`) });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.screenshot({ path: join(SHOTS, `2786.1-giro1-${alta}-aperto-scuro.png`) });
    await page.emulateMedia({ colorScheme: 'light' });
    const v = await inVista(page);
    expect(v.map((x) => x.id).sort()).toEqual(['bacheca', 'impostazioni', 'profilo']);
    expect(v.filter((x) => !x.visto)).toEqual([]);
    // La X è il «+» stesso, nella riga dei tasti: nessuna riga in più fra la griglia e il pannello.
    const righe = await page.evaluate(() => {
      const g = document.querySelector('#altro .dash-altro-griglia.vista').getBoundingClientRect();
      const p = document.getElementById('altroFuori').getBoundingClientRect();
      const x = document.getElementById('altroPiu').getBoundingClientRect();
      return { spazio: p.top - g.bottom, piuDentroGriglia: x.bottom <= g.bottom + 1 };
    });
    expect(righe.piuDentroGriglia).toBe(true);
    expect(righe.spazio).toBeLessThan(20);
    // Il Profilo del pannello risponde al clic dove lo si vede.
    await page.locator('#altroFuori .dash-altro-app[data-id="profilo"]').click({ trial: true });
  });
}

test('sette tasti nel «+», finestra alta 600: aperto, tutti i tasti del pannello in vista', async ({ app }) => {
  const page = await casaConFuori(app, 600, ['cerca', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca', 'impostazioni', 'profilo']);
  await page.locator('#altroPiu').click();
  await aspettaFermo(page);
  await page.screenshot({ path: join(SHOTS, '2786.1-giro1-sette-aperto.png') });
  const v = await inVista(page);
  expect(v).toHaveLength(7);
  expect(v.filter((x) => !x.visto)).toEqual([]);
  await expect(page.locator('#altroPiu')).toBeInViewport();
});

test('colonna già scorsa in fondo: il clic sul «+» mostra ancora i tasti fuori vista', async ({ app }) => {
  const page = await casaConFuori(app, 700, ['profilo', 'impostazioni']);
  await page.evaluate(() => { const c = document.getElementById('right'); c.scrollTop = c.scrollHeight; });
  await page.locator('#altroPiu').scrollIntoViewIfNeeded();
  await page.locator('#altroPiu').click();
  await aspettaFermo(page);
  const v = await inVista(page);
  expect(v.filter((x) => !x.visto)).toEqual([]);
});

test('le strade equivalenti: Invio sul «+» e la voce del tasto destro portano in vista i tasti fuori vista', async ({ app }) => {
  const page = await casaConFuori(app, 600, ['profilo', 'impostazioni']);
  await page.locator('#altroPiu').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#altroFuori')).toBeVisible();
  await aspettaFermo(page);
  expect((await inVista(page)).filter((x) => !x.visto)).toEqual([]);
  // Chiuso e riaperto dal tasto destro, dopo aver riportato la colonna in cima.
  await page.locator('#altroPiu').click();
  await expect(page.locator('#altroFuori')).toBeHidden();
  await page.evaluate(() => { document.getElementById('right').scrollTop = 0; });
  await page.locator('#altroPiu').click({ button: 'right' });
  await menuDi(page).scegli('Mostra i tasti fuori vista');
  await expect(page.locator('#altroFuori')).toBeVisible();
  await aspettaFermo(page);
  expect((await inVista(page)).filter((x) => !x.visto)).toEqual([]);
});

test('apri e chiudi in fretta: il pannello finisce chiuso e il «+» resta un «+»', async ({ app }) => {
  const page = await casaConFuori(app, 600, ['profilo']);
  for (let i = 0; i < 5; i++) await page.locator('#altroPiu').click();
  await expect(page.locator('#altroFuori')).toBeVisible();
  await page.locator('#altroPiu').click();
  await expect(page.locator('#altroFuori')).toBeHidden();
  await expect(page.locator('#altroPiu')).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(() => page.locator('#altroPiu .dash-carta-ico').evaluate((n) => getComputedStyle(n).transform), { timeout: 3_000 }).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
});
