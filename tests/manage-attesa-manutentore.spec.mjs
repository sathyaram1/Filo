// UN LAVORO FERMO SU UNA DECISIONE ASPETTA L'OWNER, MAI IL MANUTENTORE (#3224, #3850).
//
// COSA DEVE ESSERE VERO
//   1. Un controllo bocciato (L4) o una fusione ferma (L5) sta in «Aspettano» col segno e i colori di sempre, anche se
//      il feedback porta ancora i segni della regola di prima (`attesaManutentore`, `delManutentore`).
//   2. Un fidato aperto dal manutentore è fidato come gli altri: il tasto lo dice, e un clic toglie la fiducia (#3978).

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
const L4 = fb({ seq: 951, name: 'Bocciato, col segno di prima', status: 'design', statusReason: 'secaudit', attesaManutentore: { livello: 'L4', dalMs: ORA - 3 * ORE } });
const L5 = fb({ seq: 952, name: 'Fusione ferma, col segno di prima', status: 'design', statusReason: 'l5', attesaManutentore: { livello: 'L5', dalMs: ORA - 20 * 60 * 1000 } });
const L4_SENZA = fb({ seq: 953, name: 'Bocciato, senza segno', status: 'design', statusReason: 'secaudit' });
const L5_SENZA = fb({ seq: 954, name: 'Fusione ferma, senza segno', status: 'design', statusReason: 'l5' });
const DEL_MANUTENTORE = fb({ seq: 955, name: 'Aperto dal manutentore', clientId: 'routine:manutentore', senderProof: 'server', fidatoDallOwner: false, fiduciaDa: { by: 'server', at: ORA } });
const TUTTE = [L4, L5, L4_SENZA, L5_SENZA, DEL_MANUTENTORE];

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
  }, [richiesta(L5, { delManutentore: true }), richiesta(L5_SENZA)]);
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); }, TUTTE);
}

const riga = (page, f) => page.locator(`#mgList .mg-item[data-id="${f._id}"]`);

test('un L4 o un L5 fermo sta in «Aspettano» come gli altri: nessuna etichetta dà la decisione al manutentore', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page);
  await apriScheda(page, 'waiting');
  for (const f of [L4, L4_SENZA, L5, L5_SENZA]) await expect(riga(page, f)).toBeVisible();
  // La riga col segno di prima è uguale, colori e testo, a quella che non l'ha mai avuto.
  const aspetto = (f) => riga(page, f).evaluate((el) => ({
    bordo: el.style.borderLeftColor, fusione: el.classList.contains('mg-item--fusione'),
    badge: [...el.querySelectorAll('.mg-fusione-badge')].map((b) => [b.textContent, b.title, b.dataset.stato, b.className]),
  }));
  await expect(riga(page, L5).locator('.mg-fusione-badge')).toHaveText('fusione ferma');
  expect(await aspetto(L5)).toEqual(await aspetto(L5_SENZA));
  expect(await aspetto(L4)).toEqual(await aspetto(L4_SENZA));
  expect((await aspetto(L4)).bordo).not.toBe('transparent');
  expect((await aspetto(L5)).fusione).toBe(true);
  expect(await page.locator('#mgList').innerHTML()).not.toMatch(/aspetta il manutentore|(decide|dà) il manutentore/);
  await page.screenshot({ path: 'tests/.shots/manage-attesa-manutentore-aspettano.png' });

  await apriScheda(page, 'queue');
  await expect(riga(page, DEL_MANUTENTORE)).toBeVisible();
  for (const f of [L4, L5]) await expect(riga(page, f)).toHaveCount(0);
  await page.screenshot({ path: 'tests/.shots/manage-attesa-manutentore-fila.png' });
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
  await expect(btn).toHaveAttribute('title', /l’ha aperto il manutentore.*li decide la regola del server/);
  await btn.click();
  await expect.poll(() => page.evaluate(() => window.__chiamate)).toEqual([{ type: 'fiducia_segna', feedbackId: DEL_MANUTENTORE._id }]);
  // Fatto il sì, il tasto dice che è fidato (da te): un clic lo toglierebbe.
  await expect(btn).toHaveText('🤝 Fidato');
  await expect(btn).toHaveAttribute('aria-pressed', 'true');

  // Su un fidato dall'owner il tasto resta quello di sempre.
  await apriScheda(page, 'waiting');
  await riga(page, L4_SENZA).click();
  await expect(btn).toHaveText('🤝 Fidato');
});
