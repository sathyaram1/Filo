// #1477.1 — Gli avvisi oltre il quarto, su una pagina web e nell'editor, non spariscono: aspettano fuori vista col tempo
// fermo dietro un «+N» in cima alla pila, che li mostra tutti; aperta, la pila ha Riduci e Chiudi tutti, e lo stesso dal
// tasto destro sul «+N» e su un avviso. Regola in src/shared/avvisiTempo.js, come per la pila della barra (#1477).

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { nelMondoDiFilo } from './helpers/riquadri.mjs';

const PAGINA = '<!doctype html><html><body style="margin:0;height:100vh;font:16px sans-serif"><h1>Una pagina qualunque</h1></body></html>';

const aSchermo = (page) => page.locator('.sn-toasts > .sn-toast:visible');
const tastoPila = (page, nome) => page.locator(`.sn-toasts-testa button[data-pila="${nome}"]`);

function scatto(page, nome) {
  try { mkdirSync('tests/.shots', { recursive: true }); } catch (_) {}
  return page.screenshot({ path: `tests/.shots/${nome}.png` }).catch(() => {});
}

// Gli avvisi di una raffica di azioni sulla pagina (cinque immagini salvate di fila…), dal più vecchio.
async function raffica(app, page, durate) {
  await nelMondoDiFilo(app, page, (ds) => {
    ds.forEach((d, i) => globalThis.SN_POPUP.showToast(`Immagine ${i + 1} salvata`, { duration: d }));
  }, durate);
}

test.describe('pagina web', () => {
  test('sei avvisi di fila: quattro a schermo e «+2»; il «+2» li mostra tutti, il primo compreso, e Chiudi tutti li toglie', async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, PAGINA);
    await raffica(app, page, [0, 0, 0, 0, 0, 0]);
    await expect(aSchermo(page)).toHaveCount(4);
    await expect(aSchermo(page).first()).toContainText('Immagine 3 salvata');
    await expect(tastoPila(page, 'altre')).toHaveText('+2 avvisi');
    await expect(tastoPila(page, 'altre')).toHaveAttribute('title', 'Mostra tutti');
    await scatto(page, 'avvisi-in-attesa-pagina-chiusa');

    await tastoPila(page, 'altre').click();
    await expect(aSchermo(page)).toHaveCount(6);
    await expect(aSchermo(page).first(), 'il primo avviso si è perso').toContainText('Immagine 1 salvata');
    await expect(tastoPila(page, 'riduci')).toBeVisible();
    await expect(tastoPila(page, 'altre')).toBeHidden();
    await scatto(page, 'avvisi-in-attesa-pagina-aperta');

    await tastoPila(page, 'tutti').click();
    await expect(page.locator('.sn-toast')).toHaveCount(0, { timeout: 3000 });
    await expect(page.locator('.sn-toasts-testa')).toHaveCount(0);
  });

  test('a pila chiusa, chiuso un avviso entra quello che aspettava, col suo tempo fermo fino a lì', async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, PAGINA);
    // I due più vecchi durano un secondo e mezzo: dietro il «+N» non scadono.
    await raffica(app, page, [1500, 1500, 0, 0, 0, 0]);
    await expect(aSchermo(page)).toHaveCount(4);
    await page.waitForTimeout(3000);
    await expect(page.locator('.sn-toast', { hasText: 'Immagine 1 salvata' }), 'scaduto mentre aspettava').toHaveCount(1);
    await expect(page.locator('.sn-toast', { hasText: 'Immagine 2 salvata' })).toHaveCount(1);

    await page.locator('.sn-toast', { hasText: 'Immagine 6 salvata' }).locator('.sn-toast-x').click();
    await expect(page.locator('.sn-toast:visible', { hasText: 'Immagine 2 salvata' })).toBeVisible();
    await expect(tastoPila(page, 'altre')).toHaveText('+1 avviso');
    // Entrato, il suo tempo parte intero: se ne va da sé, e al suo posto entra l'ultimo che aspettava.
    await expect(page.locator('.sn-toast', { hasText: 'Immagine 2 salvata' })).toHaveCount(0, { timeout: 5000 });
    await expect(page.locator('.sn-toast:visible', { hasText: 'Immagine 1 salvata' })).toBeVisible();
    await expect(page.locator('.sn-toasts-testa')).toHaveCount(0);
  });

  test('tasto destro sul «+N» e su un avviso: Mostra tutti, Riduci e Chiudi tutti', async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, PAGINA);
    await raffica(app, page, [0, 0, 0, 0, 0, 0]);
    await expect(aSchermo(page)).toHaveCount(4);

    await tastoPila(page, 'altre').click({ button: 'right' });
    let menu = menuDi(page);
    await expect(menu.principale).toBeVisible({ timeout: 8000 });
    expect(await menu.haVoce('Chiudi tutti')).toBe(true);
    await menu.scegli('Mostra tutti');
    await expect(aSchermo(page)).toHaveCount(6);

    await aSchermo(page).nth(2).click({ button: 'right' });
    menu = menuDi(page);
    await expect(menu.principale).toBeVisible({ timeout: 8000 });
    expect(await menu.haVoce('Chiudi')).toBe(true);
    await menu.scegli('Riduci');
    await expect(aSchermo(page)).toHaveCount(4);

    await aSchermo(page).first().click({ button: 'right' });
    menu = menuDi(page);
    await expect(menu.principale).toBeVisible({ timeout: 8000 });
    await menu.scegli('Chiudi tutti');
    await expect(page.locator('.sn-toast')).toHaveCount(0, { timeout: 3000 });
  });
});

test.describe('editor', () => {
  async function scriviDocumento(page, testo) {
    await page.evaluate((t) => {
      const doc = document.getElementById('doc');
      doc.innerHTML = `<p>${t}</p>`;
      doc.dispatchEvent(new Event('input', { bubbles: true }));
    }, testo);
    await expect(page.locator('#doc')).toHaveText(testo);
  }

  test('sei documenti eliminati di fila: quattro avvisi e «+2»; il primo «Annulla» non si perde', async ({ app, shell, openTab }) => {
    // Durata 0: gli avvisi restano finché non li si chiude, come da Preferenze.
    await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { notifications: { durationSec: 0 } } }));
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).notifications.durationSec)).toBe(0);
    const page = await openTab('filo://editor/editor.html');
    await page.waitForSelector('#doc');
    await page.evaluate(() => { localStorage.removeItem('filo.editor.trash'); });
    await page.click('#doc');
    await scriviDocumento(page, 'documento 1');
    for (let i = 2; i <= 7; i++) {
      await page.click('#docSwitch');
      await page.click('#docNew');
      await scriviDocumento(page, `documento ${i}`);
    }
    await page.click('#docSwitch');
    await expect(page.locator('.ed-doc-item')).toHaveCount(7);
    for (let i = 0; i < 6; i++) await page.locator('.ed-doc-item').nth(0).locator('.ed-doc-del').click();
    await expect(page.locator('.ed-doc-item')).toHaveCount(1);

    const visibili = page.locator('.ed-toasts > .ed-toast.show:visible');
    await expect(visibili).toHaveCount(4);
    const piu = page.locator('.ed-toasts-testa button[data-pila="altre"]');
    await expect(piu).toHaveText('+2 avvisi');
    await scatto(page, 'avvisi-in-attesa-editor-chiusa');

    await piu.click();
    await expect(visibili).toHaveCount(6);
    // Il primo avviso, quello del primo documento eliminato, c'è ancora col suo «Annulla», e lo riporta.
    const primo = visibili.first();
    await expect(primo).toContainText('eliminato');
    await primo.locator('.ed-toast-action').click();
    // Al suo posto l'avviso del ripristino: la pila resta aperta, tutti in vista.
    await expect(visibili.filter({ hasText: 'ripristinato' })).toHaveCount(1);
    await expect(visibili).toHaveCount(6);
    await page.click('#docSwitch');
    await expect(page.locator('.ed-doc-item')).toHaveCount(2);
    await page.keyboard.press('Escape');

    await page.locator('.ed-toasts-testa button[data-pila="tutti"]').click();
    await expect(page.locator('.ed-toast')).toHaveCount(0, { timeout: 3000 });
    await expect(page.locator('.ed-toasts-testa')).toHaveCount(0);
  });
});
