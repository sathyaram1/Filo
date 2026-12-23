// Una riga del diario cancellata per sempre non deve più arrivare al modello, come una riga della memoria.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, fillConfirmInput, scrollConfirmToEnd } from '../../helpers/confirm.mjs';
import { QUADERNO, semina, riga, correggi, manda, sezione } from './semina.mjs';

async function perSempre(page, testo) {
  const nascoste = page.locator('.qd-gruppo[data-gruppo="nascoste"]');
  const n = nascoste.locator('.qd-riga', { hasText: testo });
  await expect(n).toHaveCount(1);
  if (!await n.isVisible()) await nascoste.locator('summary').click();
  await n.hover();
  await n.locator('.qd-tasto[title="Cancella per sempre"]').click();
  await expect.poll(() => confirmText(page)).toContain(testo);
  await clickConfirm(page, 'ok');
  await expect(page.locator('#esito')).toContainText('Cancellata per sempre');
}

test('r1 corretta nel quaderno e poi cancellata per sempre: il testo non torna al modello', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const casa = await home(app);
  await semina(app);
  const page = await openTab(QUADERNO);
  await correggi(page, 'Pepe', 'portato Pepe a fare il vaccino');
  await riga(page, 'vaccino').locator('.qd-tasto.qd-via').click({ force: true });
  await perSempre(page, 'vaccino');
  try {
    await modelloFinto(app, [{ text: 'Eccomi.' }]);
    expect(await manda(app, casa, 'buongiorno', 'Eccomi.')).not.toContain('portato Pepe a fare il vaccino');
  } finally { await ripristina(app); }
});

test('r1 tolta in chat e poi cancellata per sempre dal quaderno: il testo non torna al modello', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const casa = await home(app);
  await semina(app);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'memoria', arguments: JSON.stringify({ azione: 'dimentica', testo: 'Pepe' }) }] },
      { text: 'Tolta.' }, { text: 'Eccomi.' },
    ]);
    await chiedi(casa, 'dimentica di Pepe');
    await expect(casa.locator('.dash-bubble').filter({ hasText: 'Tolta.' })).toBeVisible({ timeout: 15_000 });
    const page = await openTab(QUADERNO);
    await perSempre(page, 'Pepe');
    expect(await manda(app, casa, 'buongiorno', 'Eccomi.')).not.toContain('portato Pepe dal veterinario');
  } finally { await ripristina(app); }
});

test('r1 «dimentica per sempre» chiesto in chat: il testo non torna al modello', async ({ app }) => {
  test.setTimeout(120_000);
  const casa = await home(app);
  await semina(app);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'memoria', arguments: JSON.stringify({ azione: 'dimentica', testo: 'Pepe', per_sempre: true }) }] },
      { text: 'Aspetto il tuo sì.' }, { text: 'Eccomi.' },
    ]);
    await chiedi(casa, 'dimentica per sempre di Pepe');
    await casa.locator('.dash-action-btn', { hasText: 'cancellare per sempre' }).click({ timeout: 15_000 });
    await fillConfirmInput(casa, 'conferma');
    await scrollConfirmToEnd(casa);
    await clickConfirm(casa, 'danger');
    await expect.poll(() => sezione(app), { timeout: 10_000 }).not.toContain('Pepe');
    expect(await manda(app, casa, 'buongiorno', 'Eccomi.')).not.toContain('portato Pepe dal veterinario');
  } finally { await ripristina(app); }
});

test('r1 corretta, poi cancellata la conversazione da cui viene: il testo non torna al modello', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const casa = await home(app);
  await semina(app);
  const page = await openTab(QUADERNO);
  await correggi(page, 'Pepe', 'portato Pepe a fare il vaccino');
  await app.evaluate(() => globalThis.SN_FILO_CHATS.remove('diario-2'));
  await expect(riga(page, 'vaccino')).toHaveCount(0);
  try {
    await modelloFinto(app, [{ text: 'Eccomi.' }]);
    expect(await manda(app, casa, 'buongiorno', 'Eccomi.')).not.toContain('portato Pepe a fare il vaccino');
  } finally { await ripristina(app); }
});
