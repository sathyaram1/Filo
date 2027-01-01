import { basename } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { computer, MB } from './aiuto.mjs';

const messaggio = (casa) => casa.locator('.dash-bubble.dash-salute-trovato');

test('r2: le foto di «Foto» e di «Download/Foto»: il pulsante nomina la cartella delle foto, e il riquadro il file', async ({ app }) => {
  const pc = await computer(app);
  for (const d of ['Foto', 'Downloads/Foto']) pc.scrivi(`${d}/compleanno.zip`, Buffer.alloc(2 * MB, 'a'), 100);
  const casa = await home(app);
  expect(await pc.notteEMattina()).toBe('detto');
  const m = messaggio(casa);
  await m.locator('.filo-spiega').click();
  const riquadro = casa.locator('.filo-spiega-riquadro');
  await expect(riquadro).toBeVisible();
  await casa.waitForTimeout(400);
  await casa.screenshot({ path: 'tests/.shots/verifica-r2-home.png' });
  await expect(m.locator('.dash-salute-azioni button').first()).not.toContainText(basename(pc.casa));
  await expect(m.locator('.dash-salute-azioni button').first()).toContainText('Foto');
  await expect(riquadro).toContainText('compleanno.zip');
});

test('r2: due copie nella stessa cartella si scelgono, e il pulsante dice quale resta', async ({ app }) => {
  const pc = await computer(app);
  for (const n of ['Contratto definitivo.zip', 'Contratto firmato 2026.zip']) pc.scrivi(`Documents/${n}`, Buffer.alloc(2 * MB, 'a'), 100);
  const casa = await home(app);
  expect(await pc.notteEMattina()).toBe('detto');
  const m = messaggio(casa);
  await m.locator('.filo-spiega').click();
  const riga = casa.locator('.filo-spiega-riquadro .dash-salute-riga', { hasText: 'Contratto firmato 2026.zip' });
  await casa.waitForTimeout(400);
  await casa.screenshot({ path: 'tests/.shots/verifica-r2-stessa.png' });
  await riga.click({ button: 'right' });
  await expect.poll(() => menuDi(casa).scritte()).toContain('Tieni questa');
});

test('r2: il sì scritto in chat apre una conferma che dice quale copia resta', async ({ app }) => {
  const pc = await computer(app);
  for (const d of ['Archivio', 'Downloads/Vecchie']) pc.scrivi(`${d}/a.zip`, Buffer.alloc(2 * MB, 'a'), 100);
  expect(await pc.notteEMattina()).toBe('detto');
  const c = await app.evaluate(() => globalThis.SN_SALUTE_MAIN.daConfermare());
  expect(c.testo).toContain('Archivio');
});
