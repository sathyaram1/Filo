// Giro 1 di #4389, rilievi r1, r2 e r3: le origini di Gestione sui casi che le tre parole raccontano male.
import { test, expect } from '../../fixtures/electron.mjs';

const mk = (_id, seq, chi) => ({ _id, seq, subSeq: 0, name: `Titolo ${seq}`, text: 'Testo', status: 'unlabeled', createdAt: '2026-12-30T10:00:00Z', images: [], ...chi });
const FBS = [
  mk('auto', 6101, { clientId: 'auto:complaint', senderProof: 'admin', mittenteClasse: 'filo_per_utente' }),
  mk('collaudo', 6102, { clientId: 'test:giro', mittenteClasse: 'test' }),
  mk('man', 6103, { clientId: 'routine:manutentore', senderProof: 'server', mittenteClasse: 'routine', mittenteRuolo: 'manutentore' }),
  mk('ignoto', 6104, {}),
  mk('own', 6105, { clientId: 'owner:filo:chat', senderProof: 'admin', mittenteClasse: 'owner' }),
];

async function apri(openTab) {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); window.__mgTest.setTab('inbox'); }, FBS);
  await expect(page.locator('.mg-item')).toHaveCount(FBS.length);
  return page;
}

test('r1 · una segnalazione automatica partita dalla copia dell’owner non sta fra gli Utenti', async ({ openTab }) => {
  const page = await apri(openTab);
  await expect(page.locator('.mg-item[data-id="auto"] .mg-item-author')).toHaveText('Tu');
});

test('r2 · un feedback con origine Routine sta dal lato delle automazioni anche nella conversazione', async ({ openTab }) => {
  const page = await apri(openTab);
  for (const id of ['man', 'collaudo', 'ignoto']) {
    await page.evaluate((x) => window.__mgTest.openDetail(x), id);
    await expect(page.locator('#senderLink'), id).toHaveText('Routine');
    await expect.soft(page.locator('.mg-bubble').first(), id).toHaveClass(/mg-bubble--model/);
  }
});

test('r3 · gli hover si leggono come nomi di autori', async ({ openTab }) => {
  const page = await apri(openTab);
  await expect.soft(page.locator('.mg-item[data-id="own"] .mg-item-author')).not.toHaveAttribute('title', /owner, scritto da Filo/);
  await expect.soft(page.locator('#mgOriginiFiltro [data-origine="utenti"]')).not.toHaveAttribute('title', 'utente, Filo, per conto di un utente');
});
