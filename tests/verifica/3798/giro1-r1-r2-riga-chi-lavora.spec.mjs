// Verifica #3798, giro 1. r1: la riga «Chi lavora leggerà:» compare solo se chi lavora riceve davvero quel testo.
// r2: i caratteri invisibili del testo di partenza si vedono, come nel resto della domanda.
import { test, expect } from '../../fixtures/electron.mjs';
import { MANAGE, RIFERIMENTI, domanda } from '../../helpers/gestioneMainFinto.mjs';

const riprendi = { tipo: 'riprendi', feedbackId: 'fb-813' };
const riscritta = {
  opzioni: [{ testo: 'Tieni i dati', pro: 'Niente si perde.', contro: 'Occupano spazio.', azione: riprendi }, { testo: 'Cancella i dati', pro: 'Spazio libero.', contro: 'Non tornano.', azione: riprendi }],
  consiglio: { opzione: 0, perche: 'Non si perde niente.' }, notePerAgenti: 'La domanda com’era, intera.', smistamento: 'fatto', fiducia: 'non_fidato',
};
const scambiati = { opzioni: [{ testo: 'Cancella tutto' }, { testo: 'Tieni tutto' }] };

async function apri(openTab, lista) {
  const page = await openTab(MANAGE);
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(([l, r]) => window.__mgTest.setDomande(l, { riferimenti: r }), [lista, RIFERIMENTI]);
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  return page;
}
const righe = (page, id) => page.locator(`#mgDomandaDettaglio .mg-dq[data-id="${id}"] .mg-dq-chi-lavora`);
const scegli = (page, id) => page.locator(`#mgDomandeLista .mg-domanda[data-id="${id}"]`).click();

test('r1: a chi lavora arriva la riscrittura (chi chiedeva non era fidato, o l’owner l’ha segnata fidata): nessuna riga che prometta l’originale', async ({ openTab }) => {
  const page = await apri(openTab, [
    domanda(90, { ...riscritta, titolo: 'Il lavoro riceve l’originale', perIlLavoro: scambiati, fiduciaLavoro: 'fidato' }),
    domanda(91, { ...riscritta, titolo: 'Chi chiedeva non era fidato', perIlLavoro: scambiati, fiduciaLavoro: 'non_fidato' }),
    domanda(92, { ...riscritta, titolo: 'Segnata fidata dall’owner', perIlLavoro: scambiati, fiducia: 'fidato', fiduciaLavoro: 'fidato' }),
  ]);
  await scegli(page, 'D-90');
  await expect(righe(page, 'D-90')).toHaveCount(2);
  await scegli(page, 'D-91');
  await expect.soft(righe(page, 'D-91')).toHaveCount(0);
  await page.locator('#panel-domande').screenshot({ path: 'tests/.shots/verifica-3798-r1.png' });
  await scegli(page, 'D-92');
  await expect.soft(righe(page, 'D-92')).toHaveCount(0);
});

test('r2: un carattere invisibile nel testo di partenza si vede nella riga', async ({ openTab }) => {
  const page = await apri(openTab, [
    domanda(93, { ...riscritta, titolo: 'Con un carattere nascosto', perIlLavoro: { opzioni: [{ testo: 'Can\u202Ecella\u200B tutto' }, { testo: 'Tieni tutto' }] }, fiduciaLavoro: 'fidato' }),
  ]);
  await scegli(page, 'D-93');
  await expect(righe(page, 'D-93').first()).toContainText('U+202E');
});
