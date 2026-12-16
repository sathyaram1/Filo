// Verifica #1845 giro 1, rilievo 1: a inizio giorno il server stima un giudizio 0,10 $ anche senza stima nel contatore
// (che è ancora di ieri); con un tetto più basso non giudica nessuno, e Gestione deve dirlo.
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, ROUTINES } from './server-finto.mjs';

test('r1 tetto a 0,05 $ e contatore ancora di ieri: il server non giudica, Gestione dice «Tetto raggiunto»', async ({ app, openTab }) => {
  const ieri = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const page = await apri(app, openTab, {
    'config/routines': { ...ROUTINES },
    'config/automation': { judgeBudgetUsd: 0.05 },
    'identities/spesa-giudici': { giorno: ieri, spesoUsd: 1.2, prenotatoUsd: 0, stimaUsd: 0.3 },
  });
  await expect(page.locator('#mgJudgeSpesaTesto')).toHaveText('Oggi: 0,00 $ su 0,05 $');
  await expect(page.locator('#mgJudgeSpesa')).toHaveClass(/is-pieno/);
  await expect(page.locator('#mgJudgeSpesaNota')).toHaveText(/^Tetto raggiunto\. /);
});
