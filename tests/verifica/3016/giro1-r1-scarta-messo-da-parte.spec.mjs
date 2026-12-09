// Verifica #3016 giro 1, rilievo 1: il taccuino messo da parte non fidato resta in vista sopra il recap finché un
// altro episodio non lo sostituisce, e l'owner non ha un gesto per toglierlo (le indicazioni hanno «Scarta», lui no).

import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const URL = 'filo://manage/manage.html';
const iso = (ms) => new Date(ms).toISOString();

test('r1 il taccuino messo da parte, letto e giudicato superato, si toglie dalla vista senza rimetterlo', async ({ openTab }) => {
  const taccuino = {
    ok: true, attuale: null, indicazioniNonFidate: [],
    messoDaParte: { testo: 'criterio del 26/11, superato', il: iso(Date.now() - 5 * 86400000), fiducia: 'non_fidato' },
  };
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo && window.__mgManutentore);
  await page.evaluate((taccuino) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'auth_status') return { ok: true, isAdmin: true, signedIn: true };
      if (msg && msg.type === 'manutentore_recap_get') return { ok: true, recap: [{ giorno: '2026-12-08', testo: 'Ieri: 4 fusioni.', at: null }], stato: null };
      if (msg && msg.type === 'manutentore_taccuino_get') return taccuino;
      if (msg && msg.type === 'automation_sessions_get') return { ok: true, letto: true, maxSessions: 20, priorityAccount: 'B', accountAOff: false, accountBOff: false, manutentoreAcceso: true };
      return orig(msg);
    };
  }, taccuino);
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await apriScheda(page, 'automation');
  const riga = page.locator('.mg-taccuino-riga[data-chiave="messoDaParte"]');
  await expect(riga).toBeVisible();
  // Un gesto per toglierla: un pulsante nella riga, o una voce del tasto destro.
  const pulsanti = await riga.getByRole('button').allTextContents();
  const nelPulsante = pulsanti.some((t) => /scarta|togli|nascondi|archivia/i.test(t));
  let nelMenu = false;
  if (!nelPulsante) {
    await riga.locator('.mg-taccuino-cosa').click({ button: 'right' });
    await expect(menuDi(page).voce('Copia il testo')).toBeVisible();
    nelMenu = (await menuDi(page).voce(/scarta|togli|nascondi|archivia/i).count()) > 0;
  }
  expect(nelPulsante || nelMenu, `pulsanti: ${pulsanti.join(', ')}`).toBe(true);
});
