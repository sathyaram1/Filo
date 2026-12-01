// Verifica #2794 giro 1, rilievo 1: il no al pannello del riordino arriva alla ripresa con la domanda, come nella
// conversazione salvata, non col nome interno dell'azione.
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { clickConfirm, scrollConfirmToEnd, fillConfirmInput, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

async function okAlBottone(page, bottone) {
  await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
  if (await page.locator(`${CONFIRM_HOST} input`).count()) await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(bottone).toHaveText(/^✓/, { timeout: 10_000 });
}
const mkdir = (id, dir, nome) => ({ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `mkdir "${join(dir, nome)}"`, spiegazione: `Creo la cartella ${nome}` }) });
const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));

test('r1 OK al comando e no al riordino: la ripresa dice il no con la domanda del pannello', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = cartellaTemporanea('verifica-2794-');
  try {
    const page = await home(app);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [
      { toolCalls: [{ id: 'i1', name: 'PULISCI_TAB', arguments: '{}' }, mkdir('c1', dir, 'undici')] },
      { text: 'Ti chiedo due conferme.' }, { text: 'RIPRESO CON TUTTO' },
    ]);
    await chiedi(page, 'riordina le schede e crea la cartella undici');
    const riordino = page.locator('.dash-action-btn', { hasText: 'Riordina e archivia' });
    await expect(riordino).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    await okAlBottone(page, page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Creo la cartella undici' }));
    await riordino.click();
    await clickConfirm(page, 'cancel', { timeout: 10_000 });
    await expect(page.locator('.dash-bubble-filo', { hasText: 'RIPRESO CON TUTTO' })).toBeVisible({ timeout: 10_000 });
    const ch = await chiamateAlModello(app);
    const ripresa = ch[ch.length - 1];
    const ultimo = testoDi(ripresa[ripresa.length - 1]);
    expect(ultimo, 'la ripresa porta il no').toMatch(/NON fatta, l'utente ha detto NO alla conferma/);
    expect(ultimo, 'con la domanda del pannello, non col nome interno').toMatch(/NON fatta, l'utente ha detto NO alla conferma[^\n]*: Riordinare le schede/);
    expect(ultimo).not.toMatch(/PULISCI_TAB/);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});
