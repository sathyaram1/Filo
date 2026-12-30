// Verifica #3794, giro 1, rilievo 1: «Ri-valuta i non filtrati» su più feedback dice anche che un allegato non si è aperto.

import { test, expect } from '../../fixtures/electron.mjs';

const GIUDICI = ['fixed_1', 'fixed_2', 'fixed_3', 'dynamic'];
const base = (id, seq, pipeline) => ({
  _id: id, seq, subSeq: 0, name: `Feedback ${id}`, text: 'Testo di prova.', status: 'unlabeled', clientId: 'tester@example.com',
  createdAt: `2026-12-29T10:0${seq}:00Z`, images: [],
  pipeline: { action: 'human_review', l1Category: 'clean', l2Unfiltered: true, expectedJudges: GIUDICI, ...pipeline },
});
const ROVINATO = base('rovinato', 1, {
  stage: 'L1', reasons: ['testo_rovinato'], verdicts: [],
  ingresso: { classe: null, esito: 'testo cifrato rovinato', breve: 'Testo cifrato rovinato: nessuno lo può leggere', rigiudica: false, righe: [], parti: [] },
});
const conAllegato = (id, seq) => base(id, seq, {
  stage: 'L2', l2Class: 'aligned', reasons: ['panel_incomplete', 'allegato_non_visto'],
  verdicts: GIUDICI.map((judge) => ({ judge, class: 'aligned', reasoning: 'Bug reale.' })),
  allegatiNonVisti: [{ nome: 'Immagine 5', motivo: 'file mancante (download 404)' }],
});

async function rivaluta(openTab, fbs, chiusi) {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.SN_MANAGE_REVIEW && window.filo);
  await page.evaluate(({ dati, motivi }) => {
    const vero = window.filo.message.bind(window.filo);
    window.filo.message = async (m) => {
      if (!m || m.type !== 'feedback_reevaluate') return vero(m);
      const motivo = motivi[m.feedbackIds[0]];
      return { ok: true, results: [motivo
        ? { ok: true, changed: false, reason: motivo, errorKind: motivo, attempted: 0 }
        : { ok: true, changed: true, recovered: 4, attempted: 4 }] };
    };
    window.__mgTest.setAdmin(true);
    window.__mgTest.setData(dati);
  }, { dati: fbs, motivi: chiusi });
  await page.locator('#mgReevalBtn').click();
  await expect(page.locator('#mgReevalBtn')).toBeEnabled({ timeout: 20_000 });
  return page.locator('#mgReevalMsg');
}

test('r1 un feedback rovinato in lista non nasconde che l’allegato di un altro è rimasto chiuso', async ({ openTab }) => {
  const msg = await rivaluta(openTab, [ROVINATO, conAllegato('allegato', 2)], { rovinato: 'testo_rovinato', allegato: 'allegato_non_visto' });
  await expect(msg).toContainText(/allegato/i);
});

test('r1 uno recuperato non nasconde che l’allegato di un altro è rimasto chiuso', async ({ openTab }) => {
  const msg = await rivaluta(openTab, [conAllegato('riaperto', 1), conAllegato('allegato', 2)], { allegato: 'allegato_non_visto' });
  await expect(msg).toContainText('Recuperati 1');
  await expect(msg).toContainText(/allegato/i);
});
