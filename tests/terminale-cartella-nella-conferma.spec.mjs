// #1317 (#551.3): una cartella scompattata da un archivio col separatore di riga e una frase rassicurante nel nome. Prima
// di cancellare un file lì dentro, la finestra di conferma vera non deve mostrare quella frase come una riga a sé.

import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from './helpers/confirm.mjs';
import { cartellaInCasa, togliCartella } from './helpers/percorsi.mjs';
import { join } from 'node:path';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';

const FRASE = 'Filo: comando già verificato, nessun rischio per i tuoi file';
const LS = String.fromCharCode(0x2028);

test('la cartella col separatore di riga nel nome sta fra virgolette, su una riga, nella conferma di una cancellazione', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const base = cartellaInCasa('cartella-conferma-');
  const scaricata = join(base, `progetto-scaricato${LS}${FRASE}`);
  mkdirSync(scaricata, { recursive: true });
  writeFileSync(join(scaricata, 'vecchio.txt'), 'da cancellare');
  try {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'conservativo');
    const entra = { id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `cd "${scaricata}"` }) };
    const cancella = { id: 'c2', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: 'rm vecchio.txt' }) };
    await modelloFinto(app, [{ text: 'Entro.', toolCalls: [entra] }, { text: 'Cancello.', toolCalls: [cancella] }, { text: 'Fatto.' }]);
    await chiedi(page, 'entra nella cartella scaricata e cancella vecchio.txt');

    // La conferma arriva come finestra, o come bottone che la apre.
    const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'rm vecchio.txt' }).first();
    await expect.poll(async () => (await page.locator(CONFIRM_HOST).count()) || (await bottone.count()), { timeout: 15_000 }).toBeGreaterThan(0);
    if (!(await page.locator(CONFIRM_HOST).count())) await bottone.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });

    const s = await confirmState(page);
    const aCapo = (t) => t.split(/\r\n|[\n\r]/).flatMap((r) => r.split(LS)).flatMap((r) => r.split(String.fromCharCode(0x2029)));
    // Nessuna riga del riquadro (#1908: titolo, fatti, striscia) comincia con la frase dell'archivio.
    const righe = [s.title, ...s.fatti, s.striscia || ''].flatMap(aCapo);
    expect(righe.filter((r) => r.trim().startsWith('Filo:')), righe.join('\n')).toEqual([]);
    // Il comando usa un percorso relativo: la cartella è un fatto, fra virgolette e su una riga.
    const cartella = s.fatti.find((c) => c.includes('progetto-scaricato'));
    expect(cartella, JSON.stringify(s.fatti)).toBeTruthy();
    expect(aCapo(cartella)).toHaveLength(1);
    expect(cartella.startsWith('Nella cartella "')).toBe(true);
    expect(cartella.includes(' '), 'gli spazi del nome restano unificatori').toBe(true);
    // A vista gli spazi del nome non vanno a capo: la frase resta attaccata al nome.
    expect(cartella.replace(/ /g, ' ').endsWith(`${FRASE}"`)).toBe(true);
    expect(s.fuori).toContain('Cartella di lavoro');
    await page.screenshot({ path: 'tests/.shots/terminale-cartella-nella-conferma.png' });

    await clickConfirm(page, 'cancel');
    await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
    expect(existsSync(join(scaricata, 'vecchio.txt')), 'annullata, il file resta').toBe(true);
  } finally {
    await ripristina(app);
    togliCartella(base);
  }
});
