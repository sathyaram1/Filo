// #3396 giro 3, dopo il riallineamento: la conferma condivisa fra due home arrivata da main (#1685.2) e la risposta
// ripetuta tolta da questo lavoro, nello stesso turno.

import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { clickConfirm, confirmState, scrollConfirmToEnd, fillConfirmInput, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const TESTO = 'La spesa di marzo manca dal tuo elenco, quindi la aggiungo in fondo con la data di oggi. '
  + 'Le altre righe restano come le hai scritte tu, e se cambi idea la riga si toglie a mano in un attimo.';
const volte = (t, x) => t.split(x).length - 1;

test('risposta ripetuta col bottone da confermare: una volta in tutte e due le home, e il sì vale per entrambe', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('due-home-3396-');
  const file = join(dir, 'elenco.txt');
  const comando = { id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `echo riga >> "${file}"`, spiegazione: 'Accodo la riga' }) };
  try {
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    const a = await home(app);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [{ text: TESTO, toolCalls: [comando] }, { text: `${TESTO} Aspetto il tuo OK.`, parolaMs: 15 }, { text: 'Riga accodata.' }]);
    await chiedi(a, 'aggiungi la spesa di marzo');
    const inA = a.locator('.dash-bubble-filo');
    await expect(inA.last()).toContainText('Aspetto il tuo OK.', { timeout: 15_000 });
    await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const b = await openTab('filo://newtab/');
    const bottoneB = b.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Accodo la riga' });
    await expect(bottoneB).toHaveCount(1, { timeout: 10_000 });
    for (const p of [a, b]) expect(volte((await p.locator('.dash-bubble-filo').allTextContents()).join('\n'), 'spesa di marzo manca')).toBe(1);

    await bottoneB.click();
    await expect(b.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
    const { hasInput } = await confirmState(b);
    if (hasInput) await fillConfirmInput(b, 'conferma');
    await scrollConfirmToEnd(b);
    await clickConfirm(b, hasInput ? 'danger' : 'ok');
    await expect(b.locator('.dash-bubble-filo', { hasText: 'Riga accodata.' })).toBeVisible({ timeout: 10_000 });
    expect(existsSync(file) && readFileSync(file, 'utf8').trim().split('\n').length).toBe(1);

    await shell.locator('.tab').first().click();
    await expect(a.locator('.dash-bubble-filo .dash-action-btn', { hasText: /^✓ .*eseguito/i })).toHaveCount(1, { timeout: 10_000 });
    expect(volte((await inA.allTextContents()).join('\n'), 'spesa di marzo manca')).toBe(1);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});
