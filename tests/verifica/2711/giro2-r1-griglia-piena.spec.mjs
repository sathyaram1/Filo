// #2711 giro 2, rilievo 1 — a griglia piena un sito lasciato su un'app ne prende il posto: l'app che c'era finisce nel
// «+» e l'utente lo deve sapere (o l'app deve restare in vista).

import { test, expect } from '../../fixtures/electron.mjs';
import { nuovaHome, griglia } from './aiuto.mjs';

test('r1 a griglia piena, un indirizzo lasciato su Memorie non la fa sparire in silenzio', async ({ app, shell }) => {
  await app.evaluate(async () => {
    await chrome.storage.local.set({ filo_barra_siti: Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, tipo: 'sito', url: `https://pieno${i}.example.org/`, nome: `Pieno ${i}`, icona: '' })) });
  });
  const page = await nuovaHome(app, shell);
  await expect(griglia(page).locator('.dash-altro-cella.vuota')).toHaveCount(0, { timeout: 8000 });
  const memorie = griglia(page).locator('.dash-altro-app[aria-label="Memorie"]');
  await expect(memorie).toBeVisible();
  const cella = await memorie.locator('xpath=..').getAttribute('data-cella');
  await page.evaluate((c) => {
    const dt = new DataTransfer();
    dt.setData('text/uri-list', 'https://example.net/');
    const el = document.querySelector(`#altro .dash-altro-griglia.vista > .dash-altro-cella[data-cella="${c}"]`);
    const b = el.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 };
    el.dispatchEvent(new DragEvent('dragover', o));
    el.dispatchEvent(new DragEvent('drop', o));
  }, cella);
  await expect(griglia(page).locator('.dash-altro-app[aria-label="example.net"]')).toBeVisible();
  // Successo per l'utente: Memorie resta in vista, oppure l'avviso gli dice che è andata nel «+».
  await expect.poll(async () => (await memorie.count()) > 0
    || page.evaluate(() => /Memorie/.test(document.querySelector('#dashFlash')?.textContent || '')), { timeout: 5000 }).toBe(true);
});
