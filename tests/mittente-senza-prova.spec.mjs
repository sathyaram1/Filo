// #595, #912: chi ha scritto un feedback si legge dalla prova del mittente, mai dal solo nome. Un nome riservato
// senza prova (o come lo lascia il server quando lo rifiuta, `non-provato:…`) è un utente in Gestione: icona,
// etichetta e bolla. Regola: tests/unit/mittentiProvati.test.mjs.
import { test, expect } from './fixtures/electron.mjs';

const URL = 'filo://manage/manage.html';

const FBS = [
  { _id: 'FINTO_OWNER', seq: 901, subSeq: 0, name: 'Finto owner', clientId: 'owner:qualcuno', text: 'scritto da chiunque', createdAt: '2026-09-30T10:00:00Z' },
  { _id: 'FINTA_LOCALE', seq: 902, subSeq: 0, name: 'Finta sessione locale', clientId: 'local:claude', text: 'scritto da chiunque', createdAt: '2026-09-30T10:01:00Z' },
  { _id: 'FINTA_ROUTINE', seq: 903, subSeq: 0, name: 'Finta verifica', clientId: 'routine:verifier', text: 'scritto da chiunque', createdAt: '2026-09-30T10:02:00Z' },
  { _id: 'FINTO_ESPLORATORE', seq: 905, subSeq: 0, name: 'Finto esploratore', clientId: 'agent:gemma', text: 'scritto da chiunque', createdAt: '2026-09-30T10:04:00Z' },
  { _id: 'RIFIUTATO', seq: 906, subSeq: 0, name: 'Nome rifiutato dal server', clientId: 'non-provato:owner:qualcuno', text: 'scritto da chiunque', createdAt: '2026-09-30T10:05:00Z' },
  { _id: 'VERO_OWNER', seq: 904, subSeq: 0, name: 'Owner vero', clientId: 'owner:vero', senderProof: 'admin', text: 'scritto dall’owner', createdAt: '2026-09-30T10:03:00Z' },
];
const FINTI = ['FINTO_OWNER', 'FINTA_LOCALE', 'FINTA_ROUTINE', 'FINTO_ESPLORATORE', 'RIFIUTATO'];

async function seed(page, fbs) {
  await page.waitForFunction(() => window.__mgTest && window.SN_FEEDBACK_THREAD && window.SN_MANAGE_REVIEW);
  await page.evaluate((list) => { window.__mgTest.setData(list); window.__mgTest.setTab('inbox'); }, fbs);
  await expect(page.locator('.mg-item')).toHaveCount(fbs.length);
}
const autore = (page, id) => page.locator(`.mg-item[data-id="${id}"] .mg-item-author`);

test('in Gestione un nome riservato senza prova è un utente qualunque', async ({ openTab }) => {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await seed(page, FBS);

  await expect(autore(page, 'VERO_OWNER')).toHaveAttribute('title', 'Scritto da: owner');
  for (const id of FINTI) await expect(autore(page, id), id).toHaveAttribute('title', 'Scritto da: utente');
  // Un `agent:` senza prova lo scrive l'esploratore di prova: è un collaudo, mai un processo dell'owner.
  await expect(autore(page, 'FINTO_ESPLORATORE')).toHaveAttribute('title', 'Scritto da: collaudo');

  // Nel dettaglio: «Utenti», senza la firma che si era dato, e la segnalazione è una bolla dell'utente.
  for (const id of ['FINTO_OWNER', 'FINTA_ROUTINE', 'RIFIUTATO']) {
    await page.locator(`.mg-item[data-id="${id}"]`).click();
    await expect(page.locator('.mg-sender-link')).toHaveText('Utenti');
    await expect(page.locator('.mg-bubble').first()).toHaveClass(/mg-bubble--user/);
  }
  await expect(page.getByText('Filo (segnalazione automatica)')).toHaveCount(0);
});
