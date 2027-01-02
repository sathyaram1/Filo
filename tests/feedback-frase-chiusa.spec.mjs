// #857: in Gestione la «Frase per chi ha segnalato» parte chiusa, ed Esc la richiude, rende il fuoco al tasto e
// salva. Senza la correzione Esc non la richiudeva.

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

const MANAGE = 'filo://manage/manage.html';

const BASE = {
  clientId: 'tester-abc',
  status: 'todo',
  createdAt: '2026-09-28T10:00:00.000Z',
  notes: 'Report della lavorazione.',
};
const CODA = [
  { ...BASE, _id: 'fc-uno', seq: 1, text: 'Il pulsante di condivisione non risponde' },
];

test('Gestione: Esc nella frase la richiude, rende il fuoco al tasto e salva', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.SN_FEEDBACK && window.filo);
  await page.evaluate((f) => {
    window.__updates = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'feedback_update') { window.__updates.push(msg); return { ok: true }; }
      return orig(msg);
    };
    window.__mgTest.setAdmin(true);
    window.__mgTest.setData([f]);
    window.__mgTest.setTab('queue');
    window.__mgTest.openDetail(f._id);
  }, CODA[0]);

  const modulo = page.locator('#mgUserNote');
  const tastoMg = page.locator('#mgUserNoteToggle');
  await tastoMg.click();
  await expect(page.locator('#mgUserNoteText')).toBeFocused();
  await page.locator('#mgUserNoteText').fill('Ora la condivisione apre il foglio di sistema.');
  await page.locator('#mgUserNoteText').press('Escape');

  await expect(modulo).toBeHidden();
  await expect(tastoMg).toBeFocused();
  await expect(tastoMg).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(() => page.evaluate(() => window.__updates.map((u) => u.userNote))).toEqual(['Ora la condivisione apre il foglio di sistema.']);
  await expect(tastoMg).toHaveClass(/mg-usernote-piena/);

  // Un Esc chiude una cosa sola: con la ricerca aperta, chiude la frase e la ricerca resta.
  await apriScheda(page, 'cerca');
  await expect.poll(() => page.evaluate(() => window.__mgTest.isSearchMode())).toBe(true);
  await page.evaluate((id) => window.__mgTest.openDetail(id), CODA[0]._id);
  await tastoMg.click();
  await expect(page.locator('#mgUserNoteText')).toBeFocused();
  await page.locator('#mgUserNoteText').press('Escape');
  await expect(modulo).toBeHidden();
  expect(await page.evaluate(() => window.__mgTest.isSearchMode())).toBe(true);
});
