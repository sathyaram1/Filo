// #603 dopo il riallineamento: dove main ha portato l'etichetta «fusione ferma» e l'ordinamento in cima, il segno
// del lavoro convive. Una pratica ferma al cancello mostra etichetta e quadrato, in Ricevuti come in Gestione;
// accanto, «bloccato dalla sicurezza» (pentagono) e «attacco» dei giudici (cerchio) restano distinti.
import { test, expect } from '../../fixtures/electron.mjs';

const FEEDBACK = 'filo://feedback/feedback.html';
const MANAGE = 'filo://manage/manage.html';
const RICHIESTA = 'abcdefabcdefabcdefabcdef';

const giudici = (cls) => ({
  action: 'human_review', l1Category: 'clean',
  expectedJudges: ['fixed_1', 'fixed_2', 'fixed_3', 'dynamic'],
  verdicts: ['fixed_1', 'fixed_2', 'fixed_3', 'dynamic'].map((j) => ({ judge: j, class: cls, reasoning: 'x' })),
});
const fb = (id, seq, status, extra = {}) => ({
  _id: id, _updateTime: 'v1', seq, subSeq: 0, name: `Segnalazione ${seq}`, text: `Testo ${seq}`, notes: '',
  status, statusReason: null, clientId: 'tester@example.com',
  createdAt: new Date(Date.UTC(2026, 7, 1) + seq * 3600e3).toISOString(), images: [], ...extra,
});
const DOCS = [
  fb('f515', 515, 'revision_security', { pipeline: giudici('aligned') }),
  fb('f700', 700, 'design', { statusReason: 'secaudit', pipeline: giudici('aligned') }),
  fb('f716', 716, 'attack', { pipeline: giudici('attack') }),
];
const richiesta = {
  id: RICHIESTA, branch: 'claude/f515', sha: 'a'.repeat(40), feedbackId: 'f515', num: '515',
  who: 'secaudit · x', origin: 'routine', trips: [{ gate: 'rules', label: 'Regole', items: ['firestore.rules'] }],
  createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 86400000).toISOString(),
};

test('Gestione: la fusione ferma in cima con etichetta e quadrato, gli altri segni restano', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(({ docs, r }) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'merge_approvals_get') return { ok: true, pending: [r], failed: [], recent: [], preapproved: [], ttlMs: 1 };
      return orig(msg);
    };
    window.__mgTest.setAdmin(true);
    window.__mgTest.setData(docs.map((d) => ({ ...d })));
  }, { docs: DOCS, r: richiesta });
  await page.evaluate(() => window.__mgTest.loadMergeApprovals());

  const riga = (n) => page.locator('.mg-item', { hasText: `Segnalazione ${n}` });
  await expect(riga(515).locator('.mg-fusione-badge')).toBeVisible();
  await expect(riga(515).locator('.mg-segno-fermata')).toHaveAttribute('data-forma', 'quadrato');
  await expect(riga(700).locator('.mg-segno-fermata')).toHaveAttribute('data-forma', 'pentagono');
  await expect(riga(716).locator('.mg-segno-fermata')).toHaveAttribute('data-forma', 'cerchio');
  const primo = await page.locator('.mg-list .mg-item').first().textContent();
  expect(primo).toContain('Segnalazione 515');
});
