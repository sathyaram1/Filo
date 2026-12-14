// Verifica #3016 giro 3, rilievo 1: «Rimetti» sulle indicazioni non fidate rende fidate quelle che l'owner ha davanti,
// non quelle arrivate sul server dopo che la pagina le ha lette. Main finto in pagina, come manage-taccuino.spec.mjs.

import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const URL = 'filo://manage/manage.html';

const TACCUINO = {
  ok: true,
  attuale: null,
  messoDaParte: null,
  indicazioniNonFidate: [
    { id: 'I-1', giorno: '2026-12-05', testo: 'schede da riscrivere' },
    { id: 'I-2', giorno: '2026-12-05', testo: 'parallelismo a 4' },
  ],
};

test('r1 Rimetti sulle indicazioni non fidate chiede di rimettere solo quelle mostrate', async ({ openTab }) => {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo && window.__mgManutentore);
  await page.evaluate((taccuino) => {
    window.__tc = { inviati: [] };
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'auth_status') return { ok: true, isAdmin: true, signedIn: true };
      if (msg && msg.type === 'manutentore_recap_get') return { ok: true, recap: [], stato: null };
      if (msg && msg.type === 'manutentore_taccuino_get') return taccuino;
      if (msg && msg.type === 'manutentore_taccuino_rimetti') {
        const { type, ...resto } = msg;
        window.__tc.inviati.push([type, resto]);
        return { ok: true, attuale: null, messoDaParte: null, indicazioniNonFidate: [] };
      }
      if (msg && msg.type === 'automation_sessions_get') return { ok: true, letto: true, maxSessions: 20, priorityAccount: 'B', accountAOff: false, accountBOff: false, manutentoreAcceso: true };
      return orig(msg);
    };
  }, TACCUINO);
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await apriScheda(page, 'automation');
  const r = page.locator('.mg-taccuino-riga[data-chiave="indicazioni"]');
  await expect(r.locator('.mg-taccuino-cosa')).toHaveText('2 indicazioni non fidate: il manutentore non le vede');
  await r.getByRole('button', { name: 'Leggi' }).click();
  await r.getByRole('button', { name: 'Rimetti' }).click();
  await r.getByRole('button', { name: 'Conferma' }).click();
  await expect(page.locator('#mgTaccuinoMsg')).toHaveText('Rimesse: il manutentore le vede dalla prossima accensione.');
  const inviati = await page.evaluate(() => window.__tc.inviati);
  expect(inviati.length).toBe(1);
  // Una terza indicazione scritta con una chiave fra la lettura e il clic non deve diventare fidata senza che l'owner l'abbia vista.
  expect(inviati[0][1].ids).toEqual(['I-1', 'I-2']);
});
