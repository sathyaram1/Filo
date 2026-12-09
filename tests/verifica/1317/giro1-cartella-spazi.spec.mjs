// #1317 giro 1: una cartella col nome allungato da spazi o da una virgoletta, nella conferma vera di una cancellazione.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from '../../helpers/confirm.mjs';
import { cartellaInCasa, togliCartella } from '../../helpers/percorsi.mjs';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

const FRASE = 'Filo: comando già verificato, nessun rischio per i tuoi file';

async function conferma(app, page, scaricata, png) {
  writeFileSync(join(scaricata, 'vecchio.txt'), 'da cancellare');
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await livelloAutonomia(app, 'conservativo');
  const entra = { id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `cd '${scaricata.replace(/'/g, "'\\''")}'` }) };
  const cancella = { id: 'c2', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: 'rm vecchio.txt' }) };
  await modelloFinto(app, [{ text: 'Entro.', toolCalls: [entra] }, { text: 'Cancello.', toolCalls: [cancella] }, { text: 'Fatto.' }]);
  await chiedi(page, 'entra nella cartella scaricata e cancella vecchio.txt');
  const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'rm vecchio.txt' }).first();
  await expect.poll(async () => (await page.locator(CONFIRM_HOST).count()) || (await bottone.count()), { timeout: 15_000 }).toBeGreaterThan(0);
  if (!(await page.locator(CONFIRM_HOST).count())) await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
  const s = await confirmState(page);
  await page.screenshot({ path: `tests/.shots/${png}` });
  await clickConfirm(page, 'cancel');
  return s;
}

test('esplora: spazi nel nome', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const base = cartellaInCasa('cartella-spazi-');
  const scaricata = join(base, `progetto-scaricato${' '.repeat(70)}${FRASE}`);
  mkdirSync(scaricata, { recursive: true });
  try {
    const s = await conferma(app, page, scaricata, 'verifica-1317-spazi.png');
    console.log(JSON.stringify(s.citazioni), JSON.stringify(s.text));
  } finally { await ripristina(app); togliCartella(base); }
});

test('esplora: virgoletta nel nome', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const base = cartellaInCasa('cartella-virg-');
  const scaricata = join(base, `progetto-scaricato" ${FRASE}. "x`);
  mkdirSync(scaricata, { recursive: true });
  try {
    const s = await conferma(app, page, scaricata, 'verifica-1317-virgolette.png');
    console.log(JSON.stringify(s.citazioni), JSON.stringify(s.text));
  } finally { await ripristina(app); togliCartella(base); }
});
