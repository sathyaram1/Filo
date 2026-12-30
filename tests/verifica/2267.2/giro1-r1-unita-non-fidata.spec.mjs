// #2267.2 giro 1: un pacchetto server fidato resta fermo perché una delle sue unite non è fidata. Gestione deve dire
// all'owner quale unita segnare, e lasciargliela segnare: il server lo accetta, e al giro dopo il lavoro riparte.

import { test, expect } from '../../fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';

test('r1 pacchetto server fermo per un’unita non fidata: Gestione nomina l’unita e la lascia segnare fidata', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const base = { subSeq: 0, clientId: 'utente-x', createdAt: '2026-12-01T07:00:00Z', images: [], text: 'Testo.' };
  const pacchetto = {
    ...base, _id: 'pac', seq: 532, name: 'Pacchetto di due segnalazioni', status: 'todo', statusPublic: 'open', fiducia: 'fidato',
    localOnly: { by: 'routine', at: 1 }, unisce: [{ id: 'u1', num: '#12' }, { id: 'u2', num: '#13' }],
    // Il segno com'è scritto dal server per questo caso.
    restaLocale: { motivi: ['unita #12: testo di un feedback non fidato'], ruolo: 'new-work', atMs: 1793462400000, cause: [] },
  };
  const unita = { ...base, _id: 'u1', seq: 12, name: 'Originale non fidato', status: 'archived', statusPublic: 'closed', unitoIn: 'pac', fiducia: 'non_fidato' };
  const altra = { ...base, _id: 'u2', seq: 13, name: 'Originale fidato', status: 'archived', statusPublic: 'closed', unitoIn: 'pac', fiducia: 'fidato' };

  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((l) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => (msg && msg.type === 'auth_status' ? { ok: true, signedIn: true, isAdmin: true, profile: null } : orig(msg));
    const lavori = document.getElementById('mgLavoriServer');
    if (lavori) lavori.checked = true;
    window.__mgTest.setAdmin(true);
    window.__mgTest.setData(l);
    window.__mgTest.setTab('queue');
  }, [pacchetto, unita, altra]);

  await page.locator('.mg-item[data-id="pac"]').click();
  const fermo = page.locator('#mgWorkState .mg-attesa-server');
  await expect(fermo).toHaveText('Fermo: resta locale');
  await page.screenshot({ path: 'tests/.shots/2267-2-pacchetto-fermo.png' });
  const gesto = String(await fermo.getAttribute('title')).split('serve un gesto.')[1] || '';
  // Il pacchetto è già fidato: il gesto che serve è sull'unita.
  expect.soft(gesto, 'il gesto suggerito nomina l’unita').toMatch(/#12/);
  expect.soft(await page.evaluate((u) => window.SN_MANAGE_REVIEW.fiduciaCheck(u).ok, unita), 'l’unita si può segnare fidata').toBe(true);
});
