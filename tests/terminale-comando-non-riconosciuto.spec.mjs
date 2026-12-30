// #2873 — un comando che Filo non riconosce, in un compito che ha letto cose di altri, chiede la parola «conferma»: il
// riquadro dice quale pezzo non riconosce e non promette che l'azione non si disfa. Un comando distruttivo riconosciuto
// tiene la frase di sempre. Modello finto, livello Normale, ricerca finta per sporcare il compito.

import { test, expect } from './fixtures/electron.mjs';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmText, confirmState, clickConfirm } from './helpers/confirm.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const comando = (id, cmd, spiegazione) => ({ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: cmd, spiegazione }) });
const NUOVA = 'Non riconosco questo comando: non so dire se si può disfare.';
const VECCHIA = 'Questa azione non è reversibile.';

async function compitoDopoUnaRicerca(app) {
  await app.evaluate(() => {
    globalThis.SN_WEB_SEARCH.search = async () => ({ provider: 'finto', results: [
      { title: 'Riordinare il pc', url: 'https://riordino.test/', content: 'Consigli per tenere in ordine le cartelle.' },
    ] });
  });
  const page = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await livelloAutonomia(app, 'default');
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'CERCA_WEB', arguments: JSON.stringify({ query: 'riordinare il pc' }) }] }, { text: 'Ecco qualche consiglio.' }]);
  await chiedi(page, 'come riordino il pc?');
  await expect(page.locator('.dash-bubble').filter({ hasText: 'Ecco qualche consiglio.' })).toBeVisible({ timeout: 15_000 });
  return page;
}

// Il riquadro del comando, aperto dal suo bottone come lo apre la persona.
async function riquadroDelComando(page, spiegazione) {
  const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: spiegazione });
  await expect(bottone).toBeVisible({ timeout: 15_000 });
  await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 8_000 });
  return confirmText(page);
}

test('#2873 un comando non riconosciuto dopo una lettura: il riquadro cita il pezzo e non dice «non è reversibile»', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await compitoDopoUnaRicerca(app);
  const elenca = process.platform === 'win32' ? 'dir' : 'ls';
  try {
    await modelloFinto(app, [{ text: 'Provo.', toolCalls: [comando('x1', `pippo-2873 --x; ${elenca}`, 'Lancio pippo')] }, { text: 'Aspetto il tuo OK.' }]);
    const prima = Date.now();
    await chiedi(page, 'lancia pippo');
    const testo = await riquadroDelComando(page, 'Lancio pippo');
    console.log(`[2873] riquadro aperto in ${Date.now() - prima} ms`);
    // La foto prima delle prove: su main mostra il riquadro di prima, per il confronto.
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, '2873-comando-non-riconosciuto.png') });
    expect((await confirmState(page)).hasInput, 'dopo una lettura un costo 3 vuole la parola').toBe(true);
    const perche = testo.slice(testo.indexOf('Perché te lo chiedo'));
    expect(perche).toContain('non riconosco');
    expect(perche, 'il pezzo citato è quello che Filo non riconosce').toContain('pippo-2873 --x');
    expect(perche, 'il resto della riga è riconosciuto').not.toContain(elenca);
    expect(testo).toContain(NUOVA);
    expect(testo).not.toContain(VECCHIA);
    await clickConfirm(page, 'cancel');
    await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  } finally {
    await ripristina(app);
  }
});

// Il terminale della home: una riga incollata conta come scritta da altri, e chiede la parola come in chat (#892.1).
test('#2873 nel terminale della home una riga incollata con un pezzo non riconosciuto dice lo stesso', async ({ app }) => {
  test.setTimeout(60_000);
  let page = null;
  await expect.poll(() => {
    page = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null;
    return Boolean(page);
  }, { timeout: 10_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await livelloAutonomia(app, 'default');
  await expect.poll(() => page.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  const input = page.locator('#input');
  const riga = `/${process.platform === 'win32' ? 'dir' : 'ls'}; pippo-2873 --x`;
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), riga);
  await input.focus();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
  await expect(input).toHaveValue(riga);
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const st = await confirmState(page);
  expect(st.hasInput, 'incollata, un costo 3 vuole la parola').toBe(true);
  const testo = await confirmText(page);
  expect(testo.slice(testo.indexOf('Perché te lo chiedo'))).toContain('non riconosco');
  expect(testo.slice(testo.indexOf('Perché te lo chiedo'))).toContain('pippo-2873 --x');
  expect(testo).toContain(NUOVA);
  expect(testo).not.toContain(VECCHIA);
  await clickConfirm(page, 'cancel');
  await expect(input).toHaveValue(riga);
});

test('#2873 un comando riconosciuto che chiede la parola dopo una lettura tiene «non è reversibile»', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await compitoDopoUnaRicerca(app);
  try {
    // chmod Filo lo riconosce: cambia i permessi, costo 3 e non «per sempre» (quello dopo una lettura è un no).
    await modelloFinto(app, [{ text: 'Cambio i permessi.', toolCalls: [comando('r1', 'chmod 600 appunti.txt', 'Cambio i permessi')] }, { text: 'Aspetto il tuo OK.' }]);
    await chiedi(page, 'rendi privati gli appunti');
    const testo = await riquadroDelComando(page, 'Cambio i permessi');
    expect((await confirmState(page)).hasInput).toBe(true);
    expect(testo).toContain(VECCHIA);
    expect(testo).not.toContain(NUOVA);
    expect(testo).not.toContain('non riconosco');
    await clickConfirm(page, 'cancel');
  } finally {
    await ripristina(app);
  }
});
