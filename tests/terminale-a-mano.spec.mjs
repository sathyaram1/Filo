// #892.1 — un comando scritto a mano nella home passa dagli stessi livelli di autonomia di quelli di Filo: una lettura
// parte, una cancellazione chiede un OK (#1909.7; incollata la parola «conferma»; col no torna nella barra), e la shell
// non parte senza quel sì nemmeno chiamata direttamente. Una / seguita da una parola che non è un programma resta un messaggio per Filo.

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
// Un costo 3 che non cancella: scritto a mano chiede un OK, incollato la parola.
const permessiDi = (cartella) => (process.platform === 'win32' ? `icacls "${cartella}"` : `chmod 700 "${cartella}"`);

test('profilo nuovo: una cancellazione scritta a mano chiede un OK, col no torna nella barra, col sì parte', async ({ app }) => {
  const bersaglio = cartellaDaCancellare();
  const page = await newtabPage(app);
  const input = page.locator('#input');
  const comando = `/${rmDi(bersaglio)}`;

  await input.fill(comando);
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const st = await confirmState(page);
  expect(st.text, 'il popup mostra il comando che partirà').toContain(rmDi(bersaglio));
  expect(st.hasInput, 'l\'ha scritto l\'utente: basta un OK (#1909.7)').toBe(false);
  // Lo stesso perché del riquadro della chat (#2986).
  expect(st.fuori, 'fuori dal comando citato la domanda dice a parole cosa rischia chi preme OK').toMatch(/cancella per sempre/);
  await page.screenshot({ path: 'tests/.shots/892-1-conferma.png' }).catch(() => {});
  expect(existsSync(bersaglio), 'mentre chiede non è partito niente').toBe(true);

  await clickConfirm(page, 'cancel');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  await expect(input, 'col no il comando torna nella barra com\'era').toHaveValue(comando);
  await expect(page.locator('.dash-term-cmd')).toHaveCount(0);
  expect(existsSync(bersaglio)).toBe(true);

  await input.press('Enter');
  await clickConfirm(page, 'ok', { timeout: 10_000 });
  await expect(page.locator('.dash-term-cmd').last()).toContainText(rmDi(bersaglio), { timeout: 12_000 });
  await expect(page.locator('.dash-term-controls')).toHaveCount(0, { timeout: 12_000 });
  expect(existsSync(bersaglio), 'col sì la cartella è stata cancellata').toBe(false);
  await expect(input).toHaveValue('');
});

test('una cancellazione incollata conta come scritta da altri: chiede la parola «conferma», anche dopo un Annulla', async ({ app }) => {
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
  expect(domanda.hasInput, 'una riga incollata che cancella vuole la parola, non basta un OK').toBe(true);
  expect(domanda.text, 'la domanda non dice «hai scritto» a chi ha incollato (#892.3)').toMatch(/^Il comando da lanciare nel terminale/);
  expect(domanda.text).toContain('incollato o trascinato, non scritto tu');
  await clickConfirm(page, 'cancel');
  await expect(input).toHaveValue(comando);

  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  expect((await confirmState(page)).hasInput, 'rimessa nella barra resta incollata').toBe(true);
  await fillConfirmInput(page, 'conferma');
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

  // #1909.7 — l'OK per cancellare vale solo per chi dichiara che la riga è scritta a mano: chi tace ha la parola.
  const vuoleLaParola = (daFuori) => page.evaluate(async ([command, d]) => {
    const v = await window.filo.shellVaglia({ command, shell: window.SN_DASH_TERMINALE.getShell(), ...d });
    window.filo.shellAnnulla(v.gettone);
    return v.digita;
  }, [rmDi(bersaglio), daFuori]);
  expect(await vuoleLaParola({ daFuori: false }), 'dichiarata a mano').toBe(false);
  expect(await vuoleLaParola({}), 'senza dichiarazione').toBe(true);
  expect(await vuoleLaParola({ daFuori: true }), 'incollata').toBe(true);
});

// #1909.7 — a mano cancellare chiede un OK: se il riquadro vuole la parola è per altro, e deve dire cosa.
test('scritto a mano, un comando che cancella e chiede anche i permessi di amministratore dice perché vuole la parola', async ({ app }) => {
  const bersaglio = cartellaDaCancellare();
  const page = await newtabPage(app);
  await page.locator('#input').fill(`/${rmDi(bersaglio)} && sudo true`);
  await page.locator('#input').press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const st = await confirmState(page);
  expect(st.hasInput, 'i permessi di amministratore vogliono la parola').toBe(true);
  expect(st.fuori).toMatch(/cancella per sempre, senza passare dal cestino; in più chiede i permessi di amministratore/);
  await clickConfirm(page, 'cancel');
  expect(existsSync(bersaglio)).toBe(true);
});

test('il testo trascinato nella barra resta di altri anche svuotato e riportato con Annulla', async ({ app }) => {
  const bersaglio = cartellaDaCancellare();
  const page = await newtabPage(app);
  const input = page.locator('#input');
  const comando = `/${rmDi(bersaglio)}`;
  await input.focus();
  await page.evaluate((t) => {
    const dati = new DataTransfer();
    dati.setData('text/plain', t);
    document.getElementById('input').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dati }));
  }, comando);
  await expect(input).toHaveValue(comando);
  await input.focus();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  await expect(input).toHaveValue('');
  await page.keyboard.press('ControlOrMeta+Z');
  await expect(input).toHaveValue(comando);
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  expect((await confirmState(page)).hasInput, 'trascinato, tolto e riportato: vuole ancora la parola').toBe(true);
  await clickConfirm(page, 'cancel');
  expect(existsSync(bersaglio)).toBe(true);
});

// Il comando scritto mentre Filo lavora parte a turno finito; col no torna nella barra, davanti a quello che c'era.
test('una riga incollata nella barra resta di altri quando un comando in attesa ci torna davanti', async ({ app }) => {
  const bersaglio = cartellaDaCancellare();
  const page = await newtabPage(app);
  const input = page.locator('#input');
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.setRaw(C.STORAGE_KEYS.FILO_ONBOARDING, { done: true, closedAt: Date.now() });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const attesa = new Promise((r) => { globalThis.__finisci19097 = r; });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts }) => {
      globalThis.__partito19097 = true;
      await attesa;
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: 'Fatto.', toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  });
  await input.fill('ciao');
  await input.press('Enter');
  await expect.poll(() => app.evaluate(() => globalThis.__partito19097 === true), { timeout: 15_000 }).toBe(true);
  await input.fill(`/${rmDi(bersaglio)}`);
  await input.press('Enter');
  await expect(page.locator('.dash-bubble-attesa')).toHaveCount(1);
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), rmDi(bersaglio));
  await input.focus();
  await page.keyboard.press('ControlOrMeta+V');
  await expect(input).toHaveValue(rmDi(bersaglio));

  await app.evaluate(() => globalThis.__finisci19097());
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  expect((await confirmState(page)).hasInput, 'il comando in attesa l\'ha scritto l\'utente').toBe(false);
  await clickConfirm(page, 'cancel');
  await expect(input).toHaveValue(`/${rmDi(bersaglio)}\n${rmDi(bersaglio)}`);
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  expect((await confirmState(page)).hasInput, 'dentro c\'è una riga incollata: vuole la parola').toBe(true);
  await clickConfirm(page, 'cancel');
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

// #892.5 — una riga incollata, cancellata e riportata con Annulla è sempre incollata: un comando che chiede vuole la
// parola «conferma». Anche Ripeti la riporta incollata.
test('incollata, svuotata e riportata con Annulla: un comando che chiede vuole «conferma»', async ({ app }) => {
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
  expect((await confirmState(page)).hasInput, 'la riga riportata con Annulla resta incollata').toBe(true);
  await clickConfirm(page, 'cancel');
  await expect(input).toHaveValue(comando);
  expect(existsSync(bersaglio)).toBe(true);

  // Scritta a mano da capo, la stessa riga è dell'utente: chiede un OK, non la parola.
  await input.fill('');
  await input.pressSequentially(comando, { delay: 0 });
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  expect((await confirmState(page)).hasInput, 'scritta a mano basta un OK').toBe(false);
  await clickConfirm(page, 'cancel');
  expect(existsSync(bersaglio)).toBe(true);
});
