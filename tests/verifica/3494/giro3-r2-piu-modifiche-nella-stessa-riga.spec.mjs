// Più modifiche chieste a Filo con una frase sola, nello stesso paragrafo.
import { test, expect } from '../../fixtures/electron.mjs';
import { docx } from '../../helpers/documentiFinti.mjs';
import { modelloFinto } from '../../helpers/chatFinta.mjs';
import { apri, nuovo, righe } from './aiuti.mjs';

const giro = (formatta) => ({ text: JSON.stringify({ text: 'Fatto.', highlight: null, choices: null, collapse: false, status: 'done', formatta }) });
async function chiedi(app, testo, formatta) {
  await modelloFinto(app, [giro(formatta)]);
  const page = await apri(app, nuovo('c.docx', docx([testo])));
  await page.locator('[placeholder^="Chiedi al"]').first().click();
  await page.keyboard.type('cambia');
  await page.keyboard.press('Enter');
  return page;
}

test('r2 — due sostituzioni nello stesso paragrafo cambiano le due parole giuste', async ({ app }) => {
  const page = await chiedi(app, 'Il signor Mario Rossi nato a Pisa paga entro trenta giorni.', [
    { op: 'sostituisci', cerca: 'Mario', con: 'Giancarlo' }, { op: 'sostituisci', cerca: 'Pisa', con: 'Lucca' }]);
  await expect.poll(() => righe(page), { timeout: 15_000 }).toEqual(['Il signor Giancarlo Rossi nato a Lucca paga entro trenta giorni.']);
});

test('r2 — un campo compilato e una parola cambiata nello stesso paragrafo', async ({ app }) => {
  const page = await chiedi(app, 'Il sottoscritto ____ chiede entro trenta giorni una prova.', [
    { op: 'riempi', campo: 1, valore: 'Anna Bianchi' }, { op: 'sostituisci', cerca: 'trenta', con: 'sessanta' }]);
  await expect.poll(() => righe(page), { timeout: 15_000 }).toEqual(['Il sottoscritto Anna Bianchi chiede entro sessanta giorni una prova.']);
});
