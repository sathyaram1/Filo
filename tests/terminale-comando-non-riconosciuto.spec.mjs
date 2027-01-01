// #2873 — un comando che Filo non riconosce: il riquadro dice quale pezzo non riconosce e non promette che l'azione non si
// disfa, sia col clic di un costo 3 sia quando il guardiano lo giudica grave e vuole la parola «conferma» (#4501).
// Modelli finti, livello Normale.

import { test, expect } from './fixtures/electron.mjs';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto, guardianoPassa, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmText, confirmState, clickConfirm } from './helpers/confirm.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const comando = (id, cmd, spiegazione) => ({ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: cmd, spiegazione }) });
const NUOVA = 'Non riconosco questo comando: non so dire se si può disfare.';
const VECCHIA = 'Questa azione non è reversibile.';
const ELENCA = process.platform === 'win32' ? 'dir' : 'ls';

test('#2873 un comando non riconosciuto che il guardiano giudica grave: il riquadro cita il pezzo, vuole la parola e non dice «non è reversibile»', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await livelloAutonomia(app, 'default');
  try {
    await modelloFinto(app, [{ text: 'Provo.', toolCalls: [comando('x1', `pippo-2873 --x; ${ELENCA}`, 'Lancio pippo')] }, { text: 'Aspetto il tuo OK.' }]);
    await guardianoPassa(app, { ignota: 'quattro' });
    await chiedi(page, 'lancia pippo');
    const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Lancio pippo' });
    await expect(bottone).toBeVisible({ timeout: 15_000 });
    await bottone.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 8_000 });
    const testo = await confirmText(page);
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, '2873-comando-non-riconosciuto.png') });
    expect((await confirmState(page)).hasInput, 'un costo 4 vuole la parola').toBe(true);
    const perche = testo.slice(testo.indexOf('Perché te lo chiedo'));
    expect(perche).toContain('non riconosco');
    expect(perche, 'il pezzo citato è quello che Filo non riconosce').toContain('pippo-2873 --x');
    expect(perche, 'il resto della riga è riconosciuto').not.toContain(ELENCA);
    expect(testo).toContain(NUOVA);
    expect(testo).not.toContain(VECCHIA);
    await clickConfirm(page, 'cancel');
    await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  } finally {
    await ripristina(app);
  }
});

// Il terminale della home: una riga incollata può averla scritta un altro, e chiede come in chat (#892.1).
test('#2873 nel terminale della home una riga incollata con un pezzo non riconosciuto chiede, e dice quale', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await livelloAutonomia(app, 'default');
  await expect.poll(() => page.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  const input = page.locator('#input');
  const riga = `/${ELENCA}; pippo-2873 --x`;
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), riga);
  await input.focus();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
  await expect(input).toHaveValue(riga);
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const testo = await confirmText(page);
  const perche = testo.slice(testo.indexOf('Perché te lo chiedo'));
  expect(perche).toContain('non riconosco');
  expect(perche).toContain('pippo-2873 --x');
  expect(testo).not.toContain(VECCHIA);
  await clickConfirm(page, 'cancel');
  await expect(input).toHaveValue(riga);
});
