// #3081 giro 1: una corsa che l'azione dice bloccata da GitHub (non si annulla né si cancella) nel quadro non può dire
// insieme «la toglie solo il supporto di GitHub» e «si riprova»: dice chi deve agire, non promette un tentativo inutile.
import { test, expect } from '@playwright/test';
import { pezzoAnnullo } from '../../../scripts/lib/corse-ferme.mjs';

const NOW = Date.parse('2026-12-10T14:00:00Z');
const RIFIUTI = 'cancel: 409 «Cannot cancel a workflow run that has not been queued yet.», '
  + 'force-cancel: 409 «Cannot cancel a workflow run that has not been queued yet.», delete: 403 «Could not delete the workflow run»';
const ultimo = {
  esito: 'failure', ms: NOW - 30 * 60 * 1000, url: 'https://github.com/x/actions/runs/1', esitoCorsa: 'bloccata',
  messaggio: `mai avviata da GitHub, che non la lascia né annullare né cancellare: la toglie solo il supporto di GitHub; ${RIFIUTI}`,
};

test('r1 al tetto, una corsa bloccata da GitHub non si annuncia come da riprovare', () => {
  const riga = pezzoAnnullo({ tentativi: 3, tetto: 3, riprovaMs: NOW + 60 * 60 * 1000, ultimo });
  expect(riga).toContain('supporto di GitHub');
  expect(riga).not.toMatch(/si riprova/);
});

test('r1 sotto il tetto, una corsa bloccata da GitHub non si annuncia come da richiedere al prossimo giro', () => {
  const riga = pezzoAnnullo({ tentativi: 1, tetto: 3, ultimo });
  expect(riga).not.toMatch(/il server lo chiede al prossimo giro/);
});
