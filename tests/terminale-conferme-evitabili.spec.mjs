// #2986 — le conferme del terminale nascono dall'effetto del comando, non dalla sua forma: un separatore fra virgolette
// è un dato, ogni conferma dice perché (all'utente nel riquadro e al modello), e a terminale acceso il prompt dice la
// shell vera e le regole. Modello finto, livello Normale, compito pulito.

import { test, expect } from './fixtures/electron.mjs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { confirmText, clickConfirm, CONFIRM_HOST } from './helpers/confirm.mjs';

const comando = (id, cmd, spiegazione) => ({ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: cmd, spiegazione }) });
const terminale = (app, extra = {}) => app.evaluate((_e, x) => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true, ...x } }), extra);

async function preparaChat(app, giri) {
  const page = await home(app);
  await terminale(app);
  await livelloAutonomia(app, 'default');
  await modelloFinto(app, giri);
  return page;
}

// Il testo del riquadro che si apre dal bottone della conferma.
async function testoDellaConferma(page, spiegazione) {
  const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: spiegazione });
  await expect(bottone).toBeVisible({ timeout: 10_000 });
  await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
  return confirmText(page);
}

test('#2986 una ricerca con «a|b» fra virgolette in un file della cartella personale parte senza conferma', async ({ app }) => {
  test.setTimeout(60_000);
  const file = join(homedir(), `filo-2986-${Date.now()}.txt`);
  writeFileSync(file, 'prima riga\nriga con alfa\nriga con beta\n');
  // Select-String è la forma della richiesta; fuori da Windows lo stesso effetto si vede con grep, che lì c'è.
  const cerca = process.platform === 'win32' ? `Select-String -Pattern "alfa|beta" "${file}"` : `grep -E "alfa|beta" "${file}"`;
  try {
    const page = await preparaChat(app, [
      { text: 'Cerco.', toolCalls: [comando('s1', `Select-String -Pattern "alfa|beta" "${file}"`, 'Cerco con Select-String'), comando('g1', cerca, 'Cerco le due parole')] },
      { text: 'Trovate.' },
    ]);
    const prima = Date.now();
    await chiedi(page, 'cerca alfa o beta nel file');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Trovate.' })).toBeVisible({ timeout: 20_000 });
    const tempo = Date.now() - prima;
    await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
    const ch = await chiamateAlModello(app);
    expect(ch.length).toBe(2);
    const esiti = JSON.stringify(ch[1]);
    expect(esiti, 'nessuno dei due comandi ha aspettato un OK').not.toContain('In attesa della conferma');
    expect(esiti, 'l\'uscita della ricerca arriva al modello').toContain('riga con alfa');
    expect(esiti).toContain('riga con beta');
    console.log(`[2986] due ricerche senza conferma, risposta in ${tempo} ms`);
  } finally {
    rmSync(file, { force: true });
    await ripristina(app);
  }
});

test('#2986 git grep con «a|b» chiede un clic e il riquadro dice che cerca in cartelle intere', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await preparaChat(app, [
    { text: 'Cerco nel progetto.', toolCalls: [comando('g1', 'git grep -n "alfa|beta"', 'Cerco nel progetto')] },
    { text: 'Aspetto il tuo OK.' },
  ]);
  await chiedi(page, 'cerca alfa o beta nel progetto');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 10_000 });
  const testo = await testoDellaConferma(page, 'Cerco nel progetto');
  // Il perché è un fatto del riquadro, scritto dal classificatore (#1908).
  expect(testo).toContain('Cerca dentro intere cartelle');
  const stato = await page.evaluate(() => window.SN_CONFIRM_UI._test.state());
  expect(stato.hasInput, 'un clic, non la parola «conferma»').toBe(false);
  mkdirSync(join('tests', '.shots'), { recursive: true });
  await page.screenshot({ path: join('tests', '.shots', '2986-git-grep-conferma.png') });
  // Il modello riceve lo stesso motivo nell'attesa.
  expect(JSON.stringify((await chiamateAlModello(app))[1])).toContain('Motivo della conferma: cerca dentro intere cartelle');
  await clickConfirm(page, 'cancel');
  await ripristina(app);
});

test('#2986 un programma che Filo non conosce chiede e dice perché, a te e al modello', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await preparaChat(app, [
    { text: 'Provo.', toolCalls: [comando('x1', 'frobnicate-2986 --tutto', 'Lancio frobnicate')] },
    { text: 'Aspetto il tuo OK.' },
  ]);
  await chiedi(page, 'lancia frobnicate');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 10_000 });
  const testo = await testoDellaConferma(page, 'Lancio frobnicate');
  // Il riquadro dice anche quale pezzo non riconosce, citato come il comando (#2873).
  expect(testo).toContain('Perché te lo chiedo: non riconosco');
  expect(testo.slice(testo.indexOf('Perché te lo chiedo'))).toContain('frobnicate-2986 --tutto');
  mkdirSync(join('tests', '.shots'), { recursive: true });
  await page.screenshot({ path: join('tests', '.shots', '2986-programma-ignoto.png') });
  expect(JSON.stringify((await chiamateAlModello(app))[1])).toContain('Motivo della conferma: non conosco questo programma');
  await clickConfirm(page, 'cancel');
  await ripristina(app);
});

test('#2986 a terminale acceso il prompt dice la shell impostata e le regole del livello', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  // Una shell diversa da quella di partenza: il prompt deve dire quella scelta.
  const [shell, nome] = process.platform === 'win32' ? ['cmd', 'cmd, il Prompt dei comandi'] : ['bash', 'bash'];
  await terminale(app, { shell });
  await modelloFinto(app, [{ text: 'Ciao.' }]);
  await chiedi(page, 'ciao');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ciao.' })).toBeVisible({ timeout: 10_000 });
  const richiesta = JSON.stringify((await chiamateAlModello(app))[0]);
  expect(richiesta).toContain(`I comandi da terminale li esegue ${nome}`);
  expect(richiesta).toContain('Il livello di un comando lo calcola Filo');
  expect(richiesta).toContain('git grep -e a -e b');
  await ripristina(app);
});

test('#2986 a terminale spento il prompt non parla di shell né di regole dei comandi', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: false } }));
  await modelloFinto(app, [{ text: 'Ciao.' }]);
  await chiedi(page, 'ciao');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ciao.' })).toBeVisible({ timeout: 10_000 });
  const richiesta = JSON.stringify((await chiamateAlModello(app))[0]);
  expect(richiesta).toContain("IL COMPUTER DELL'UTENTE");
  // Spento, nessuna shell: né quella vera né una indovinata dal sistema.
  expect(richiesta).not.toMatch(/comand[oi] da terminale/);
  expect(richiesta).not.toContain('Il livello di un comando lo calcola Filo');
  await ripristina(app);
});
