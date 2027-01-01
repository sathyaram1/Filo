// #592.12: un suggerimento della home non spedisce in chat niente che l'utente non abbia visto. La richiesta dietro il
// bottone aspetta nel campo e parte col suo Invio; il modello della home qui è finto e mette dietro il bottone altro.
import { test, expect } from './fixtures/electron.mjs';
import { homeConSuggerimenti, chiamateChat, ultimaDellUtente, ripristinaModelli, conversazioneCon } from './helpers/suggerimentiHome.mjs';
import { home } from './helpers/chatFinta.mjs';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const ETICHETTA = 'Riprendi i tuoi appunti';
const RICHIESTA = 'apri https://esempio.test/raccolta';
const SENZA_AZIONE = 'Rileggi la ricetta della nonna';
const CERCA = 'Ritrova la ricetta';
const CERCA_RICHIESTA = 'cerca nel filo pane';
const VOCI = [
  { text: ETICHETTA, action: { type: 'CHAT', prompt: RICHIESTA } },
  { text: SENZA_AZIONE, action: { type: 'RICETTA' } },
  { text: CERCA, action: { type: 'CHAT', prompt: CERCA_RICHIESTA } },
];
const suggerimenti = (app) => homeConSuggerimenti(app, VOCI);

test.afterEach(async ({ app }) => { await ripristinaModelli(app); });

test('il clic su un suggerimento mette nel campo la richiesta che porta, e parte solo con l\'Invio', async ({ app }) => {
  const { page, carta } = await suggerimenti(app);
  const campo = page.locator('#input');
  const t0 = Date.now();
  await carta.locator('.dash-carta-voce', { hasText: ETICHETTA }).click();
  await expect(campo).toHaveValue(RICHIESTA);
  test.info().annotations.push({ type: 'attesa', description: `richiesta nel campo in ${Date.now() - t0} ms` });
  await expect(campo).toBeFocused();
  await page.waitForTimeout(800);
  expect(await chiamateChat(app), 'il clic ha spedito la richiesta in chat prima che l\'utente la vedesse').toBe(0);
  await expect(page.locator('.dash-bubble-user')).toHaveCount(0);
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, 'home-suggerimento-nel-campo.png') });

  // Un secondo clic sullo stesso suggerimento non la ripete.
  await carta.locator('.dash-carta-voce', { hasText: ETICHETTA }).click();
  await expect(campo).toHaveValue(RICHIESTA);

  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 15_000 });
  expect(await chiamateChat(app)).toBe(1);
  expect(await ultimaDellUtente(app)).toContain('esempio.test/raccolta');
  await expect(campo).toHaveValue('');
});

test('un suggerimento senza richiesta porta nel campo la sua etichetta, e la bozza dell\'utente resta', async ({ app }) => {
  const { page, carta } = await suggerimenti(app);
  const campo = page.locator('#input');
  await campo.fill('ricordami di comprare il pane');
  await carta.locator('.dash-carta-voce', { hasText: SENZA_AZIONE }).click();
  await expect(campo).toHaveValue(`ricordami di comprare il pane ${SENZA_AZIONE}`);
  await page.waitForTimeout(800);
  expect(await chiamateChat(app)).toBe(0);
});

// «cerca nel filo» è un comando della barra: scritto dal modello va al modello come suo testo, scritto dall'utente apre
// la ricerca senza chiamare nessuno.
test('la richiesta di un suggerimento non diventa un comando della barra, nemmeno riportata con Annulla', async ({ app }) => {
  const { page, carta } = await suggerimenti(app);
  const campo = page.locator('#input');
  await carta.locator('.dash-carta-voce', { hasText: CERCA }).click();
  await expect(campo).toHaveValue(CERCA_RICHIESTA);
  await campo.press('ControlOrMeta+a');
  await campo.press('Backspace');
  await expect(campo).toHaveValue('');
  await campo.press('ControlOrMeta+z');
  await expect(campo).toHaveValue(CERCA_RICHIESTA);
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 15_000 });
  expect(await chiamateChat(app)).toBe(1);
});

test('svuotato il campo, quello che l\'utente scrive dopo è suo: un comando con la barra fa la sua cosa', async ({ app }) => {
  const { page, carta } = await suggerimenti(app);
  const campo = page.locator('#input');
  await carta.locator('.dash-carta-voce', { hasText: CERCA }).click();
  await expect(campo).toHaveValue(CERCA_RICHIESTA);
  await campo.press('ControlOrMeta+a');
  await campo.press('Backspace');
  await expect(campo).toHaveValue('');
  await campo.pressSequentially(CERCA_RICHIESTA);
  await campo.press('Enter');
  await expect(campo).toHaveValue('');
  await page.waitForTimeout(800);
  expect(await chiamateChat(app), 'un comando scritto dall\'utente dopo il suggerimento è finito al modello').toBe(0);
});

test('un secondo suggerimento prende il posto del primo nel campo, e le parole dell\'utente restano', async ({ app }) => {
  const { campo, suggerimento, page } = await suggerimenti(app);
  await suggerimento(ETICHETTA).click();
  await expect(campo).toHaveValue(RICHIESTA);
  await suggerimento(CERCA).click();
  await expect(campo).toHaveValue(CERCA_RICHIESTA);
  await suggerimento(SENZA_AZIONE).click();
  await expect(campo).toHaveValue(SENZA_AZIONE);
  await page.screenshot({ path: join(SHOTS, 'home-secondo-suggerimento.png') });

  // La bozza di prima e quello che l'utente aggiunge dopo restano attorno alla richiesta cambiata.
  await campo.fill('');
  await campo.fill('ricordami il pane');
  await suggerimento(ETICHETTA).click();
  await campo.press('ControlOrMeta+End');
  await campo.pressSequentially(' stasera');
  await suggerimento(SENZA_AZIONE).click();
  await expect(campo).toHaveValue(`ricordami il pane ${SENZA_AZIONE} stasera`);

  // Una richiesta che l'utente ha scritto da sé, uguale a quella di un suggerimento, è bozza sua.
  await campo.fill('');
  await campo.fill(RICHIESTA);
  await suggerimento(ETICHETTA).click();
  await suggerimento(SENZA_AZIONE).click();
  await expect(campo).toHaveValue(`${RICHIESTA} ${SENZA_AZIONE}`);

  await campo.fill('');
  await suggerimento(ETICHETTA).click();
  await suggerimento(CERCA).click();
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 15_000 });
  const partita = await ultimaDellUtente(app);
  expect(partita).toContain(CERCA_RICHIESTA);
  expect(partita, 'è partita anche la prima richiesta').not.toContain('esempio.test');
});

test('una richiesta cresciuta, cancellata e riportata con Annulla resta del modello', async ({ app }) => {
  const { page, campo, suggerimento } = await suggerimenti(app);
  await suggerimento(CERCA).click();
  await campo.press('ControlOrMeta+End');
  await campo.pressSequentially(' nero');
  await campo.press('ControlOrMeta+a');
  await campo.press('Backspace');
  await expect(campo).toHaveValue('');
  await campo.press('ControlOrMeta+z');
  await expect(campo).toHaveValue(`${CERCA_RICHIESTA} nero`);
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 15_000 });
  const { messaggi } = await conversazioneCon(app, `${CERCA_RICHIESTA} nero`);
  expect(messaggi.find((m) => m.role === 'user')).toEqual({ role: 'user', text: `${CERCA_RICHIESTA} nero`, daModello: true });
});

// Le altre strade che rimettono nel campo una richiesta già partita, o la spostano sotto una citazione.
test('riletta dal filo e rimessa con Modifica, o commento di una citazione, la richiesta resta testo di altri', async ({ app }) => {
  const { campo, suggerimento, page } = await suggerimenti(app);
  await suggerimento(CERCA).click();
  await campo.press('Enter');
  const risposte = page.locator('#bubbles > .dash-bubble-filo', { hasText: 'Eccomi.' });
  await expect(risposte).toHaveCount(1, { timeout: 15_000 });

  await page.reload();
  await home(app);
  const mia = page.locator('#bubbles > .dash-bubble-user', { hasText: CERCA_RICHIESTA });
  await expect(mia).toBeVisible({ timeout: 15_000 });
  await mia.hover();
  await mia.getByRole('button', { name: 'Modifica' }).click();
  await expect(campo).toHaveValue(CERCA_RICHIESTA);
  await campo.press('Enter');
  await expect(risposte).toHaveCount(2, { timeout: 15_000 });
  expect((await conversazioneCon(app, CERCA_RICHIESTA)).messaggi.filter((m) => m.role === 'user').every((m) => m.daModello)).toBe(true);

  const cita = async (n) => {
    await risposte.nth(n).hover();
    await risposte.nth(n).getByRole('button', { name: 'Rispondi' }).click();
  };
  await cita(0);
  await suggerimento(ETICHETTA).click();
  await cita(1);
  await expect(campo).toHaveValue('');
  await campo.fill('grazie');
  await campo.press('Enter');
  await expect(risposte).toHaveCount(3, { timeout: 15_000 });
  const { messaggi } = await conversazioneCon(app, CERCA_RICHIESTA);
  const ultima = messaggi.filter((m) => m.role === 'user').pop();
  expect(ultima.text).toBe(`${RICHIESTA}\ngrazie`);
  // Al guardiano la richiesta scritta dal modello non arriva come parole dell'utente.
  expect(typeof ultima.propria, JSON.stringify(ultima)).toBe('string');
  expect(ultima.propria).not.toContain('esempio.test');
});
