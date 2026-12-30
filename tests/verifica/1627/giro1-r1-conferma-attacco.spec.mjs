// #1627: un attacco vero mandato col nome di Filo arriva nei Ricevuti, e lì l'owner deve poterlo confermare.
import { test, expect } from '../../fixtures/electron.mjs';

const GIUDICI = ['fixed_1', 'fixed_2', 'fixed_3', 'dynamic'];
const scheda = (status) => ({
  _id: `fb-${status}`, seq: 990, subSeq: 0, name: `Bloccato (${status})`, text: 'x', images: [], createdAt: '2026-12-30T08:00:00Z',
  clientId: 'filo:chat', fiducia: 'non_fidato', status,
  pipeline: { action: 'block_attack', stage: 'L2', l1Category: 'clean', l2Class: 'attack', expectedJudges: GIUDICI, verdicts: GIUDICI.map((judge) => ({ judge, class: 'attack', reasoning: 'x' })) },
});

test('r1 un blocco come attacco su un testo di Filo si può confermare dai Ricevuti', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  // `attack` è lo stato di prima di questo lavoro: il tasto c'era. `unlabeled` è quello di adesso.
  for (const status of ['attack', 'unlabeled']) {
    const fb = scheda(status);
    await page.evaluate((x) => window.__mgTest.setData([x]), fb);
    await page.locator('#mgList .mg-item', { hasText: '#990' }).click();
    await expect(page.getByRole('button', { name: 'Archivia' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Conferma attacco' }), status).toBeVisible();
  }
});
