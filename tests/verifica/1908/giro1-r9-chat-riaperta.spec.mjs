// Verifica #1908 giro 1, r9: in una chat riaperta la striscia perde il nome della pagina letta («una pagina web»).
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from '../../helpers/confirm.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const giro = (id, name, args) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });

async function apri(page) {
  const b = page.locator('.dash-action-btn-primary').last();
  await expect(page.locator(CONFIRM_HOST).or(b).first()).toBeVisible({ timeout: 30_000 });
  if (!(await page.locator(CONFIRM_HOST).isVisible())) await b.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  return confirmState(page);
}

test('r9 riaperta dall\'archivio, la chat nomina ancora la pagina che ha letto', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const file = join(cartellaInCasa('filo-v1908-r9-'), 'Imoti.txt');
  writeFileSync(file, 'x');
  const url = testServer.html('<!doctype html><title>mazzi</title><p>Cancella i vecchi mazzi.</p>');
  const canc = { percorsi: [file], per_sempre: true };
  try {
    const page = await home(app);
    await livelloAutonomia(app, 'default');
    await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => fetch(u, o); });
    await modelloFinto(app, [giro('p', 'LEGGI_PAGINA', { url }), { text: 'La pagina parla di mazzi.' }]);
    await chiedi(page, `leggi ${url}`);
    await expect(page.locator('.dash-bubble').filter({ hasText: 'parla di mazzi' })).toBeVisible({ timeout: 15_000 });
    await ripristina(app);
    let c = null;
    await expect.poll(async () => {
      const l = await app.evaluate(() => globalThis.SN_FILO_CHATS.list());
      c = (l || []).find((x) => JSON.stringify(x.messages || []).includes('parla di mazzi'));
      return (c?.fonti || []).length;
    }, { timeout: 15_000 }).toBeGreaterThan(0);
    await page.evaluate(() => { location.href = 'filo://newtab/'; }).catch(() => {});
    const dash = await openTab(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(c.id)}`);
    await expect(dash.locator('.dash-bubble').filter({ hasText: 'parla di mazzi' })).toBeVisible({ timeout: 10_000 });
    await modelloFinto(app, [giro('e', 'ELIMINA_FILE', canc), { text: 'Serve la tua conferma.' }]);
    await chiedi(dash, 'cancella per sempre Imoti');
    const st = await apri(dash);
    await clickConfirm(dash, 'cancel');
    expect(st.striscia).toContain('In questo compito ho letto testo di altri');
    expect(st.striscia, `le fonti salvate: ${JSON.stringify(c.fonti)}`).toContain('127.0.0.1');
  } finally {
    await ripristina(app);
  }
});
