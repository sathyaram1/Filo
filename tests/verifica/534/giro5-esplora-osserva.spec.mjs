import { join } from 'node:path';
import { test } from '../../fixtures/electron.mjs';
import { home, chiedi, modelloFinto } from '../../helpers/chatFinta.mjs';

const dico = (k, v) => console.log(`§§ ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const PAG = '<!doctype html><title>Gruppo cena</title><h1>Gruppo cena</h1><div id="msgs"><p>Anna: ciao</p></div><img width=300 height=300 src="data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'300\' height=\'300\'><rect width=\'300\' height=\'300\' fill=\'red\'/></svg>">';

test('a interruttore spento, dalla chat: osserva e cerca con Lens per numero di scheda', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const url = testServer.html(PAG);
  await openTab(url);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ schedeAperte: { leggere: false } }));
  await shell.evaluate(async () => {
    const s = await window.filoShell.tabs.snapshot();
    await window.filoShell.tabs.activate(s.tabs.find((t) => t.url.startsWith('filo://newtab')).id);
  });
  const page = await home(app);
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'o1', name: 'scheda', arguments: JSON.stringify({ azione: 'osserva', scheda: 2 }) }] },
    { text: 'Fatto osserva.' },
  ]);
  await chiedi(page, 'tieni d\'occhio la scheda 2');
  await page.waitForTimeout(6000);
  dico('bolla', await page.locator('.dash-bubble-filo').last().innerText());
  await page.screenshot({ path: join(process.cwd(), 'tests', '.shots', 'g5-osserva.png') });
  const b = page.locator('.dash-action-btn').last();
  if (await b.count()) { await b.click(); await page.waitForTimeout(1500); await page.screenshot({ path: join(process.cwd(), 'tests', '.shots', 'g5-osserva2.png') }); }
  const ok = page.locator('button', { hasText: /^(ok|sì|procedi|conferma|fallo|esegui)$/i }).last();
  if (await ok.count()) { await ok.click(); await page.waitForTimeout(1500); }
  dico('osservate', await app.evaluate(() => globalThis.SN_OSSERVA_MAIN.stato()));
});
