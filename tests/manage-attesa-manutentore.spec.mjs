// LE APPROVAZIONI RESTANO ALL'OWNER, ANCHE COL SEGNO DEL MANUTENTORE (#3160, supera #3139).
//
// COSA DEVE ESSERE VERO
//   1. Un controllo bocciato (L4) o una fusione ferma (L5) col segno `attesaManutentore` di un server di prima sta in
//      «Aspettano» come gli altri, col rosso di chi aspetta l'owner; niente «aspetta il manutentore».
//   2. Dalla scheda del bocciato l'owner ha i suoi gesti: salta, o rimanda in correzione.
//   3. Un fidato aperto dal manutentore offre «Segna fidato», e il clic manda al server il sì dell'owner.

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

const MANAGE = 'filo://manage/manage.html';
const ORA = Date.now();
const ORE = 60 * 60 * 1000;

function fb(over = {}) {
  return Object.assign({
    _id: `fb-${over.seq}`, name: `Pratica ${over.seq}`, text: 'Testo.', subSeq: 0, status: 'todo', statusPublic: 'open',
    clientId: 'owner:me', senderProof: 'admin', fiducia: 'fidato', fidatoDallOwner: true, createdAt: '2026-12-10T08:00:00Z', images: [],
  }, over);
}
const L4 = fb({ seq: 951, name: 'Bocciato, col segno', status: 'design', statusReason: 'secaudit', attesaManutentore: { livello: 'L4', dalMs: ORA - 3 * ORE } });
const L5 = fb({ seq: 952, name: 'Fusione ferma, col segno', status: 'design', statusReason: 'l5', attesaManutentore: { livello: 'L5', dalMs: ORA - 20 * 60 * 1000 } });
const L4_OWNER = fb({ seq: 953, name: 'Bocciato, senza segno', status: 'design', statusReason: 'secaudit' });
const DEL_MANUTENTORE = fb({ seq: 955, name: 'Aperto dal manutentore', clientId: 'routine:manutentore', senderProof: 'server', fidatoDallOwner: false, fiduciaDa: { by: 'server', at: ORA } });
const TUTTE = [L4, L5, L4_OWNER, DEL_MANUTENTORE];

function richiesta(f, over = {}) {
  return Object.assign({
    id: `rq${f.seq}abcdef0123456789`, feedbackId: f._id, branch: `worker/${f.seq}`, sha: 'a'.repeat(40), who: 'cancello', num: `#${f.seq}`, origin: 'routine',
    blocks: [{ gate: 'guard_the_guards', label: 'Tocca aree protette', items: ['functions/src/routine/manutentoreApprova.js'], more: 0 }],
    createdAtMs: ORA - 20 * 60 * 1000, expiresAtMs: ORA + 24 * ORE, expired: false, used: false, discarded: false,
  }, over);
}

async function apri(page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((pending) => {
    window.__chiamate = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'merge_approvals_get') return { ok: true, pending, failed: [], recent: [], preapproved: [], ttlMs: 1 };
      if (t === 'fiducia_segna') { window.__chiamate.push(msg); return { ok: true, fiducia: 'fidato', gia: true }; }
      if (t === 'feedback_update' || t === 'feedback_reevaluate') return { ok: true, outcome: 'noop' };
      return orig(msg);
    };
  }, [richiesta(L5)]);
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); }, TUTTE);
}

const riga = (page, f) => page.locator(`#mgList .mg-item[data-id="${f._id}"]`);

test('controllo bocciato e fusione ferma stanno in «Aspettano» anche col segno del manutentore', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page);
  await apriScheda(page, 'queue');
  await expect(riga(page, DEL_MANUTENTORE)).toBeVisible();
  await expect(riga(page, L4)).toHaveCount(0);
  await expect(riga(page, L5)).toHaveCount(0);

  await apriScheda(page, 'waiting');
  for (const f of [L4, L5, L4_OWNER]) await expect(riga(page, f)).toBeVisible();
  await expect(page.locator('#mgList')).not.toContainText('aspetta il manutentore');
  const bordo = (f) => riga(page, f).evaluate((el) => el.style.borderLeftColor);
  expect(await bordo(L4)).toBe(await bordo(L4_OWNER));
  expect(await bordo(L4)).not.toBe('transparent');
  await expect(riga(page, L5)).toHaveClass(/mg-item--fusione/);
  await expect(riga(page, L5).locator('.mg-fusione-badge')).toHaveCount(1);
  await page.screenshot({ path: 'tests/.shots/manage-attesa-manutentore-aspettano.png' });

  await riga(page, L4).click();
  await expect(page.locator('#mgSaltaL4Btn')).toBeVisible();
});

test('un fidato aperto dal manutentore offre «Segna fidato», e il clic chiede il sì al server', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page);
  await apriScheda(page, 'queue');
  await riga(page, DEL_MANUTENTORE).click();
  const btn = page.locator('#mgFiduciaBtn');
  await expect(btn).toBeVisible();
  await expect(btn).toHaveText('🤝 Segna fidato');
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
  await expect(btn).toHaveAttribute('title', /l’ha aperto il manutentore/);
  await btn.click();
  await expect.poll(() => page.evaluate(() => window.__chiamate)).toEqual([{ type: 'fiducia_segna', feedbackId: DEL_MANUTENTORE._id }]);
  // Fatto il sì, il tasto dice che è fidato (da te): un clic lo toglierebbe.
  await expect(btn).toHaveText('🤝 Fidato');
  await expect(btn).toHaveAttribute('aria-pressed', 'true');

  // Su un fidato dall'owner il tasto resta quello di sempre.
  await apriScheda(page, 'waiting');
  await riga(page, L4_OWNER).click();
  await expect(btn).toHaveText('🤝 Fidato');
});
