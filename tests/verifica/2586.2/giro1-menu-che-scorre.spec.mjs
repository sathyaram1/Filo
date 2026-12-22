// Verifica #2586.2, giro 1: i passi della segnalazione rifatti in «Aperti per dopo», col menu scritto alla sua altezza
// vera, quindici categorie e un nome battuto tasto per tasto; e il menu a icone di oggi in una finestra bassa.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const fotogrammi = (page, ms = 250) => page.evaluate((t) => new Promise((ok) => {
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, t)));
}), ms);

// Abbastanza schede da far scorrere la pagina da sé.
async function conSchede(openTab) {
  const page = await openTab('filo://home/home.html');
  await page.evaluate(() => chrome.storage.local.set({
    savedPages: Array.from({ length: 60 }, (_, i) => ({
      id: `p${i}`, url: `https://example.com/${i}`, title: `Pagina ${i}`, favicon: '', thumbnail: '',
      savedAt: new Date(Date.now() - i * 60_000).toISOString(),
    })),
  }));
  await page.reload();
  await expect(page.locator('#grid .sn-card[data-page-id="p0"]')).toBeVisible();
  await page.waitForFunction(() => !!window.SN_MENU && !!window.SN_MENU_ICONS);
  return page;
}
const scorsa = (page) => page.evaluate(() => document.scrollingElement.scrollTop);

test('quindici categorie nel menu di una scheda: con la rotella si arriva all’ultima e si clicca', async ({ openTab }) => {
  const page = await conSchede(openTab);
  await page.evaluate(() => { window.SN_MENU_ICONS.apriVoci = () => false; });
  await page.locator('#grid .sn-card[data-page-id="p0"]').click({ button: 'right' });
  const menu = page.locator('.home-ctxmenu');
  await expect(menu).toBeVisible();
  await menu.evaluate((m) => {
    for (let i = 1; i <= 16; i++) {
      const o = document.createElement('div');
      o.className = 'sn-select-option';
      o.textContent = i === 16 ? 'Nuova categoria' : `Categoria ${i}`;
      o.addEventListener('click', () => { window.__scelta = o.textContent; });
      m.appendChild(o);
    }
  });
  await fotogrammi(page);
  const r = await menu.boundingBox();
  await page.mouse.move(r.x + 40, r.y + r.height / 2);
  // Tacche normali di rotella, fino in fondo e oltre.
  for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 100); await fotogrammi(page, 60); }
  await expect(menu).toBeVisible();
  expect(await scorsa(page), 'la pagina sotto è rimasta ferma').toBe(0);
  const ultima = menu.locator('.sn-select-option').last();
  const u = await ultima.boundingBox();
  expect(u.y + u.height, 'l’ultima voce è dentro il riquadro').toBeLessThanOrEqual(r.y + r.height + 1);
  await page.mouse.click(u.x + 20, u.y + u.height / 2);
  expect(await page.evaluate(() => window.__scelta)).toBe('Nuova categoria');
});

test('un nome di sessanta caratteri battuto in un campo del menu non lo chiude', async ({ openTab }) => {
  const page = await conSchede(openTab);
  await page.evaluate(() => { window.SN_MENU_ICONS.apriVoci = () => false; });
  await page.locator('#grid .sn-card[data-page-id="p0"]').click({ button: 'right' });
  const menu = page.locator('.home-ctxmenu');
  await expect(menu).toBeVisible();
  await menu.evaluate((m) => {
    const c = document.createElement('input');
    c.id = 'nomeCat';
    c.style.cssText = 'width:120px;display:block';
    // Il menu di oggi non ha campi e prende le lettere per sé (salta alla voce): al campo aggiunto qui restano sue.
    window.addEventListener('keydown', (e) => { if (e.target === c) e.stopPropagation(); }, true);
    m.prepend(c);
  });
  await fotogrammi(page);
  await page.locator('#nomeCat').click();
  const nome = 'ricette della nonna per le feste di Natale con la famiglia';
  await page.keyboard.type(nome, { delay: 15 });
  await fotogrammi(page);
  expect(await page.locator('#nomeCat').evaluate((c) => c.scrollLeft), 'il testo ha scorso nel campo').toBeGreaterThan(0);
  await expect(menu).toBeVisible();
  await expect(page.locator('#nomeCat')).toHaveValue(nome);
});

test('il menu a icone di oggi: la rotella sopra non lo chiude in una finestra bassa, la pagina che scorre sì', async ({ app, openTab }) => {
  const page = await conSchede(openTab);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).setContentSize(1000, 420));
  await fotogrammi(page, 400);
  const scheda = page.locator('#grid .sn-card[data-page-id="p0"]');
  await scheda.click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await expect(menu.voce('Rimuovi').first()).toBeVisible();
  await fotogrammi(page, 400);
  await page.mouse.move(5, 300);
  await page.mouse.wheel(0, 200);
  await expect.poll(() => scorsa(page)).toBeGreaterThan(0);
  await expect(menu.principale).toBeHidden();
  // Riaperto dopo lo scorrimento, una voce fa la sua cosa.
  const altra = page.locator('#grid .sn-card[data-page-id="p20"]');
  await altra.scrollIntoViewIfNeeded();
  await fotogrammi(page, 400);
  await altra.click({ button: 'right' });
  await expect(menu.principale).toBeVisible();
  await menu.voce('Rimuovi').first().click();
  await expect(altra).toHaveCount(0);
});
