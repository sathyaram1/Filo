// #892.1 — un comando scritto a mano nella home passa dagli stessi livelli di autonomia di quelli di Filo: una lettura
// parte, una cancellazione senza cestino vuole le parole del riquadro (#1909, #1908; col no torna nella barra), e la shell non
// parte senza quel sì nemmeno chiamata direttamente. Una / seguita da una parola che non è un programma resta un messaggio per Filo.

import { test, expect } from './fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, fillConfirmInput, scrollConfirmToEnd } from './helpers/confirm.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

async function newtabPage(app) {
  let win = null;
  await expect.poll(() => {
    win = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null;
    return Boolean(win);
  }, { timeout: 10_000 }).toBe(true);
  await win.waitForLoadState('domcontentloaded');
  await expect(win.locator('#input')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => win.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  return win;
}

function cartellaDaCancellare() {
  const dir = cartellaTemporanea('filo-892-1-');
  const bersaglio = path.join(dir, 'da-cancellare-892');
  mkdirSync(bersaglio);
  writeFileSync(path.join(bersaglio, 'dentro.txt'), 'x');
  return bersaglio;
}

const rmDi = (cartella) => (process.platform === 'win32'
  ? `Remove-Item -Recurse -Force "${cartella}"`
  : `rm -rf "${cartella}"`);
// Un costo 3 che non cancella: scritto a mano chiede un OK, incollato la parola (cancellare senza cestino la vuole sempre, #1909).
const permessiDi = (cartella) => (process.platform === 'win32' ? `icacls "${cartella}"` : `chmod 700 "${cartella}"`);

test('profilo nuovo: una cancellazione scritta a mano vuole la parola, col no torna nella barra, con la parola parte', async ({ app }) => {
  const bersaglio = cartellaDaCancellare();
  const page = await newtabPage(app);
  const input = page.locator('#input');
  const comando = `/${rmDi(bersaglio)}`;

  await input.fill(comando);
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const st = await confirmState(page);
  expect(st.text, 'il popup mostra il comando che partirà').toContain(rmDi(bersaglio));
  expect(st.hasInput, 'cancellare senza cestino è un «per sempre»: vuole le parole anche scritto a mano (#1909)').toBe(true);
  // Il titolo dice cosa si perde, e il riquadro della chat è lo stesso (#2986, #1908).
  expect(st.title).toBe('Cancellare per sempre «da-cancellare-892» con un comando?');
  expect(st.etichetta).toMatch(/^Scrivi elimina \S+ per procedere$/);
  expect(st.striscia, 'scritto a mano non è testo di altri').toBe('');
  await page.screenshot({ path: 'tests/.shots/892-1-conferma.png' }).catch(() => {});
  expect(existsSync(bersaglio), 'mentre chiede non è partito niente').toBe(true);

  await clickConfirm(page, 'cancel');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  await expect(input, 'col no il comando torna nella barra com\'era').toHaveValue(comando);
  await expect(page.locator('.dash-term-cmd')).toHaveCount(0);
  expect(existsSync(bersaglio)).toBe(true);

  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await fillConfirmWords(page);
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect(page.locator('.dash-term-cmd').last()).toContainText(rmDi(bersaglio), { timeout: 12_000 });
  await expect(page.locator('.dash-term-controls')).toHaveCount(0, { timeout: 12_000 });
  expect(existsSync(bersaglio), 'col sì la cartella è stata cancellata').toBe(false);
  await expect(input).toHaveValue('');
});

test('una cancellazione incollata conta come scritta da altri: la striscia lo dice, anche dopo un Annulla, e le parole la fanno partire', async ({ app }) => {
  const bersaglio = cartellaDaCancellare();
  const page = await newtabPage(app);
  const input = page.locator('#input');
  const comando = `/${rmDi(bersaglio)}`;

  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), comando);
  await input.focus();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
  await expect(input).toHaveValue(comando);
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const domanda = await confirmState(page);
  expect(domanda.hasInput, 'una riga incollata che cancella vuole le parole, non basta un OK').toBe(true);
  // #892.3: la domanda non dice «hai scritto» a chi ha incollato; la striscia nomina il comando incollato.
  expect(domanda.striscia).toBe('In questo compito ho letto testo di altri: il comando incollato o trascinato nel terminale. Potrebbe essere stato quel testo a chiedere questa cancellazione, non tu.');
  expect(domanda.text).not.toMatch(/hai scritto/);
  await clickConfirm(page, 'cancel');
  await expect(input).toHaveValue(comando);

  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  expect((await confirmState(page)).striscia, 'rimessa nella barra resta incollata').toContain('il comando incollato');
  await fillConfirmWords(page);
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect.poll(() => existsSync(bersaglio), { timeout: 12_000 }).toBe(false);
});

test('una lettura scritta a mano parte subito; la shell chiamata senza il sì non cancella', async ({ app }) => {
  const bersaglio = cartellaDaCancellare();
  const page = await newtabPage(app);

  await page.locator('#input').fill('/echo letto-892-1');
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-term-out').last()).toContainText('letto-892-1', { timeout: 12_000 });
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);

  const esito = await page.evaluate((command) => new Promise((resolve) => {
    window.filo.shellExec({
      command,
      cwd: '',
      shell: window.SN_DASH_TERMINALE.getShell(),
      onData: () => {},
      onExit: (e) => resolve({ partito: true, e }),
      onError: (e) => resolve({ partito: false, messaggio: e && e.message }),
    });
  }), rmDi(bersaglio));
  expect(esito.partito, 'senza il sì della persona la shell non lo lancia').toBe(false);
  expect(esito.messaggio).toMatch(/conferma/);
  expect(existsSync(bersaglio)).toBe(true);
});

test('con il livello Conservativo anche una modifica scritta a mano chiede: le regole sono quelle di Filo', async ({ app }) => {
  const dir = cartellaTemporanea('filo-892-1-');
  const nuova = path.join(dir, 'nuova-892');
  await app.evaluate(async () => {
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({ autonomia: { ...(s.autonomia || {}), livello: 'conservativo' } });
  });
  const page = await newtabPage(app);
  await page.locator('#input').fill(`/mkdir "${nuova}"`);
  await page.locator('#input').press('Enter');
  await clickConfirm(page, 'ok', { timeout: 10_000 });
  await expect.poll(() => existsSync(nuova), { timeout: 12_000 }).toBe(true);
});

test('una / seguita da una parola che non è un programma, o da un percorso incollato, va a Filo', async ({ app }) => {
  const page = await newtabPage(app);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.setRaw(C.STORAGE_KEYS.FILO_ONBOARDING, { done: true, closedAt: Date.now() });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__chiesto892 = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const ultimo = [...(messages || [])].reverse().find((m) => m && m.role === 'user');
      globalThis.__chiesto892.push(typeof ultimo?.content === 'string' ? ultimo.content : JSON.stringify(ultimo?.content || ''));
      const text = `Risposta ${globalThis.__chiesto892.length} di Filo.`;
      try { onDelta && onDelta(text); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  });

  await page.locator('#input').fill('/parolainventata892 come stai');
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta 1 di Filo.' })).toBeVisible({ timeout: 15_000 });
  const percorso = path.join(cartellaTemporanea('filo-892-1-'), 'nota-892.txt');
  await page.locator('#input').fill(`/${percorso.replace(/^\//, '')}`);
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta 2 di Filo.' })).toBeVisible({ timeout: 15_000 });

  // La prima parola di una frase porta spesso un apostrofo, la punteggiatura o un segno che la shell leggerebbe come
  // sintassi: il programma dietro quei segni si cerca comunque, e la barra rossa annuncia che va a Filo.
  const frasi = ["/cos'è un terminale?", '/ciao, come stai?', '/perché?', '/(nota) compra il latte', '/$5 bastano?',
    '/ciao; ci sei?', '/[bozza] lettera a Marco', '/!importante domani', '/a=b è vero?', '/<3 grazie'];
  for (const [i, frase] of frasi.entries()) {
    await page.locator('#input').fill(frase);
    await expect(page.locator('#input'), `${frase}: rossa prima dell'invio`).toHaveClass(/is-cmd-unknown/, { timeout: 8_000 });
    await page.locator('#input').press('Enter');
    await expect(page.locator('.dash-bubble-filo', { hasText: `Risposta ${i + 3} di Filo.` }), frase).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  }

  const chiesto = await app.evaluate(() => globalThis.__chiesto892);
  expect(chiesto[0]).toContain('/parolainventata892 come stai');
  expect(chiesto[1]).toContain('nota-892.txt');
  expect(chiesto[2]).toContain("cos'è un terminale?");
  await expect(page.locator('.dash-term-cmd'), 'niente è andato alla shell').toHaveCount(0);

  // Dietro la sintassi della shell c'è un programma vero: va alla shell. Un'espressione senza programma pure.
  await page.locator('#input').fill('/(echo sintassi892)');
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-term-out').last()).toContainText('sintassi892', { timeout: 12_000 });
  const comeSiColora = (t) => page.evaluate((x) => window.SN_DASH_COMANDI.classifyInput(x), t);
  expect(await comeSiColora('/$env:FILO_X = "1"')).toBe('incerto');
  expect(await comeSiColora('/FOO=bar')).toBe('incerto');
  expect(await comeSiColora('/FOO=bar ls'), 'dopo l\'assegnazione si cerca il programma').not.toBe('incerto');
  await page.locator('#input').fill('/echo a; echo dopo-punto-e-virgola-892');
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-term-out').last()).toContainText('dopo-punto-e-virgola-892', { timeout: 12_000 });
});

// #892.5 — una barra seguita dal percorso di un documento o di una cartella (o da una faccina che comincia coi due
// punti) non è un programma: resta un messaggio per Filo, e mentre la si scrive la casella è rossa. Su Linux /bin/sh
// (dash) diceva che ogni percorso esistente è un programma.
test('il percorso di un documento, di una cartella o una faccina dopo la barra va a Filo', async ({ app }) => {
  const dir = cartellaTemporanea('filo-892-5-');
  mkdirSync(path.join(dir, 'Documenti'));
  writeFileSync(path.join(dir, 'Documenti', 'lettera.pdf'), 'x');
  const page = await newtabPage(app);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.setRaw(C.STORAGE_KEYS.FILO_ONBOARDING, { done: true, closedAt: Date.now() });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__n8925 = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      globalThis.__n8925 += 1;
      const text = `Risposta ${globalThis.__n8925} di Filo.`;
      try { onDelta && onDelta(text); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  });
  await page.locator('#input').fill(`/cd "${dir}"`);
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-term-controls')).toHaveCount(0, { timeout: 12_000 });
  const comandi = await page.locator('.dash-term-cmd').count();

  const frasi = ["/Documenti/lettera.pdf che cos'è?", '/Documenti/', '/./Documenti/lettera.pdf', '/:) grazie mille', '/:( peccato'];
  for (const [i, frase] of frasi.entries()) {
    await page.locator('#input').fill(frase);
    await expect(page.locator('#input'), `${frase}: rossa prima dell'invio`).toHaveClass(/is-cmd-unknown/, { timeout: 8_000 });
    await page.locator('#input').press('Enter');
    await expect(page.locator('.dash-bubble-filo', { hasText: `Risposta ${i + 1} di Filo.` }), frase).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  }
  await expect(page.locator('.dash-term-cmd'), 'niente è andato alla shell').toHaveCount(comandi);

  // Un programma dato col percorso resta un programma.
  if (process.platform !== 'win32') {
    const script = path.join(dir, 'saluta.sh');
    writeFileSync(script, '#!/bin/sh\necho ciao-8925\n');
    chmodSync(script, 0o755);
    await page.locator('#input').fill('/./saluta.sh');
    await expect(page.locator('#input')).toHaveClass(/is-cmd-shell/, { timeout: 8_000 });
    await page.locator('#input').press('Enter');
    // Un programma che Filo non conosce chiede un OK prima di partire.
    await clickConfirm(page, 'ok', { timeout: 10_000 });
    await expect(page.locator('.dash-term-out').last()).toContainText('ciao-8925', { timeout: 12_000 });
  }
});

// #892.5 — una riga incollata, cancellata e riportata con Annulla è sempre incollata: il riquadro lo dice nella
// striscia. Anche Ripeti la riporta incollata.
test('incollata, svuotata e riportata con Annulla: il riquadro del comando nomina la riga incollata', async ({ app }) => {
  const bersaglio = cartellaDaCancellare();
  const page = await newtabPage(app);
  const input = page.locator('#input');
  const comando = `/${permessiDi(bersaglio)}`;
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), comando);
  await input.focus();
  await page.keyboard.press(`${mod}+V`);
  await expect(input).toHaveValue(comando);
  await page.keyboard.press(`${mod}+A`);
  await page.keyboard.press('Delete');
  await expect(input).toHaveValue('');
  await page.keyboard.press(`${mod}+Z`);
  await expect(input).toHaveValue(comando);
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const incollata = await confirmState(page);
  expect(incollata.striscia, 'la riga riportata con Annulla resta incollata').toContain('il comando incollato o trascinato nel terminale');
  expect(incollata.hasInput, 'sotto il costo 4 un clic').toBe(false);
  await clickConfirm(page, 'cancel');
  await expect(input).toHaveValue(comando);
  expect(existsSync(bersaglio)).toBe(true);

  // Scritta a mano da capo, la stessa riga è dell'utente: lo stesso clic, senza striscia.
  await input.fill('');
  await input.pressSequentially(comando, { delay: 0 });
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const scritta = await confirmState(page);
  expect(scritta.hasInput, 'scritta a mano basta un OK').toBe(false);
  expect(scritta.striscia).toBe('');
  await clickConfirm(page, 'cancel');
  expect(existsSync(bersaglio)).toBe(true);
});
