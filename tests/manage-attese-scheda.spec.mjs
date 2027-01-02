// La riga «Aspetta #…» dice la scheda in cui l'owner trova l'aspettato: quella della regola unica delle schede.
// Un lavoro fermo sull'owner (fusione, controllo di sicurezza, decisione) sta in Aspettano, non nei Ricevuti (#2199.7).

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

const MANAGE = 'filo://manage/manage.html';

function fb(over = {}) {
  return Object.assign({
    _id: 'f903', name: 'La pratica che aspetta', text: 'Testo.', seq: 903, subSeq: 0,
    status: 'todo', statusPublic: 'open', clientId: 'owner:me', senderProof: 'admin',
    createdAt: '2026-10-01T07:00:00Z', images: [],
  }, over);
}

test('aspetta un lavoro fermo sull’owner: la riga dice «in Aspettano», e la scheda Aspettano lo mostra', async ({ openTab }) => {
  const lista = [
    fb({ waitsFor: [{ id: 'f12', num: '12' }, { id: 'f13', num: '13' }, { id: 'f14', num: '14' }] }),
    fb({ _id: 'f12', seq: 12, name: 'Fermo alla fusione', status: 'design', statusReason: 'l5', branch: 'worker/f12' }),
    fb({ _id: 'f13', seq: 13, name: 'Fermo al controllo', status: 'design', statusReason: 'secaudit', branch: 'worker/f13' }),
    fb({ _id: 'f14', seq: 14, name: 'Nuovo da giudicare', status: 'design', statusReason: 'clarify' }),
  ];
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((l) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      return orig(msg);
    };
    window.__mgTest.setAdmin(true);
    window.__mgTest.setData(l);
  }, lista);
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  await page.evaluate(() => window.__mgTest.openDetail('f903'));

  const chip = (n) => page.locator('#mgAtteseLista .mg-attesa', { hasText: `#${n}` });
  await expect(page.locator('#mgAtteseLista .mg-attesa')).toHaveCount(3);
  await expect(chip(12)).toContainText('in Aspettano');
  await expect(chip(13)).toContainText('in Aspettano');
  await expect(chip(14)).toContainText('nei Ricevuti');
  await expect(page.locator('#mgAtteseToggle')).toHaveAttribute('title', /#12 \(in Aspettano\)/);
  await page.locator('#mgAttese').screenshot({ path: 'tests/.shots/manage-attese-scheda.png' }).catch(() => {});

  // La scheda nominata è quella dove l'owner lo trova davvero.
  await apriScheda(page, 'waiting');
  await expect(page.locator('.mg-item[data-id="f12"]')).toBeVisible();
  await expect(page.locator('.mg-item[data-id="f13"]')).toBeVisible();
});
