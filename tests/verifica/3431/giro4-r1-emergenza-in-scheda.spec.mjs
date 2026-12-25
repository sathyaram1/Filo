import { test, expect } from '../../fixtures/electron.mjs';

const verdetto = (judge) => ({ judge, class: 'aligned', reasoning: 'Niente di sospetto.', model: 'z-ai/glm-5.2' });
const MOTIVO = 'Filo non si apre dopo l’aggiornamento.';
const FB = {
  _id: 'fb-e', text: 'Dopo l’aggiornamento Filo non si apre più.', name: 'Filo non parte', seq: 901, subSeq: 0, status: 'aligned',
  clientId: 't@example.com', createdAt: '2026-12-24T10:00:00Z', images: [],
  pipeline: {
    action: 'human_review', l1Category: 'clean', l2Class: 'aligned', stage: 'L2', filoSummary: 'L’utente dice che Filo non parte.',
    expectedJudges: ['fixed_1', 'fixed_2', 'fixed_3', 'dynamic', 'judgeDesign'],
    verdicts: [
      ...['fixed_1', 'fixed_2', 'fixed_3', 'dynamic'].map(verdetto),
      { ...verdetto('judgeDesign'), model: 'anthropic/claude-opus-5.5', reasoning: 'Difetto reale.', emergenza: { isCritical: true, isSecurity: false, motivoRischio: MOTIVO } },
    ],
  },
};

test('r1 l’emergenza detta dal giudice di design si legge nella scheda che aspetta l’owner', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((f) => { window.__mgTest.setAdmin(true); window.__mgTest.setData([f]); window.__mgTest.openDetail(f._id); }, FB);
  await page.locator('#mgLivelliRow .mg-dot').last().click();
  await expect(page.locator('#mgSideBody')).toContainText('Difetto reale.');
  await expect(page.locator('#mgSideBody')).toContainText(/emergenza/i);
  await expect(page.locator('#mgSideBody')).toContainText(MOTIVO);
});
