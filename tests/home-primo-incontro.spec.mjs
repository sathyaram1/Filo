// #1661 — al primo avvio la home mostra solo quello che serve per cominciare: la carta dei Crediti, poi l'intervista.
// Le carte di destra e le app della griglia (tranne l'ora e le altre voci del computer, #2781) arrivano quando
// l'accoglienza si chiude, o se l'utente toglie la carta dei Crediti.
// Foto chiara e scura in tests/.shots/.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

test.use({ accoglienzaFatta: false });

async function home(app, tranne = null) {
  const escluse = [].concat(tranne || []);
  const scadenza = Date.now() + 15_000;
  while (Date.now() < scadenza) {
    const w = app.windows().find((x) => { try { return !escluse.includes(x) && x.url().startsWith('filo://newtab'); } catch (_) { return false; } });
    if (w) { await w.waitForLoadState('domcontentloaded'); return w; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('home non trovata');
}

const manda = (page, msg) => page.evaluate((m) => new Promise((ok) => chrome.runtime.sendMessage(m, (r) => ok(r))), msg);
const crediti = (page) => page.locator('#accade .dash-carta[data-chiave="crediti"]');
const visibili = (page) => page.locator('.dash-carta:visible').evaluateAll((ns) => ns.map((n) => n.dataset.chiave));
// Le app della griglia che si vedono: al primo incontro solo le voci del computer.
const appVisibili = (page) => page.locator('#altro .dash-altro-app:visible').evaluateAll((ns) => ns.map((n) => n.dataset.id));

async function stubModelli(app) {
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDERS;
    const risposta = (attempts, messages) => {
      const tutto = JSON.stringify(messages || []);
      const text = tutto.includes('preparare la dashboard')
        ? JSON.stringify({ message: 'Eccoci.', suggestions: [] })
        : JSON.stringify({ text: 'Dimmi pure.', actions: [] });
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
    P.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const r = risposta(attempts, messages);
      try { onDelta && onDelta(r.text); } catch (_) {}
      return r;
    };
    P.completeWithFallback = async ({ attempts, messages }) => risposta(attempts, messages);
  });
}

test('al primo avvio senza crediti la home mostra solo la carta dei Crediti', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await expect(crediti(page)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#altro .dash-carta[data-chiave="editor"]')).toBeHidden();
  await expect(page.locator('#altroPiu')).toBeHidden();
  expect(await visibili(page)).toEqual(['crediti']);
  // L'orologio non è una carta: resta, al suo posto nella griglia, con le altre voci del computer e nient'altro.
  await expect(page.locator('#altro .dash-sis-voce[data-voce="ora"]')).toBeVisible();
  const app0 = await appVisibili(page);
  expect(app0).toContain('ora');
  for (const id of app0) expect(['ora', 'rete', 'bluetooth', 'volume', 'batteria']).toContain(id);
  const m = await page.evaluate(() => window.SN_MSG.MSG);
  for (const tema of ['light', 'dark']) {
    await manda(page, { type: m.UPDATE_SETTINGS, settings: { theme: tema } });
    await expect(page.locator('html')).toHaveAttribute('data-sn-theme', tema);
    await page.screenshot({ path: `tests/.shots/1661-primo-incontro-${tema}.png` });
  }
  // Riaperta, è ancora il primo incontro.
  await page.reload();
  await expect(crediti(page)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#altro .dash-carta[data-chiave="editor"]')).toBeHidden();
});

test('tolta la carta dei Crediti torna la home intera, e dal «+» la si rimette', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await expect(crediti(page)).toBeVisible({ timeout: 15_000 });
  await crediti(page).click({ button: 'right' });
  await menuDi(page).scegli('Togli dalla home');
  await expect(crediti(page)).toHaveCount(0);
  await expect(page.locator('#altro .dash-carta[data-chiave="editor"]')).toBeVisible();
  const rimetti = page.locator('#altro .dash-altro-app[data-id="crediti"][data-tolta="1"] + .dash-altro-rimetti');
  // Quello che è fuori vista sta nel «+» (#2372).
  await page.locator('#altroPiu').click();
  await expect(rimetti).toBeVisible();
  await rimetti.click();
  await expect(crediti(page)).toBeVisible();
  await expect(page.locator('#altro .dash-carta[data-chiave="editor"]')).toBeHidden();
  await expect(page.locator('#altroPiu')).toBeHidden();
});

test('arrivati i crediti l’intervista resta sola, e chiusa l’accoglienza compaiono le carte', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await expect(crediti(page)).toBeVisible({ timeout: 15_000 });
  await stubModelli(app);
  // Il riscatto visto dalla home già aperta: la chiave arriva e il main avvisa le pagine.
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: 'k-test' } });
    globalThis.SN_BROADCAST_FILO({ type: globalThis.SN_MSG.MSG.USO_CAMBIATO });
  });
  await expect(page.locator('body')).toHaveAttribute('data-state', 'thread', { timeout: 20_000 });
  await expect(page.locator('.dash-bubble-filo').first()).toContainText('Ciao, sono Filo', { timeout: 10_000 });
  await expect(crediti(page)).toHaveCount(0, { timeout: 10_000 });
  await expect(page.locator('#altro .dash-carta[data-chiave="editor"]')).toBeHidden();
  await expect(page.locator('#altroPiu')).toBeHidden();
  await page.screenshot({ path: 'tests/.shots/1661-primo-incontro-intervista.png' });

  await page.locator('#skipOnboarding').click();
  await expect(page.locator('#altro .dash-carta[data-chiave="editor"]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#altroPiu')).toBeVisible();
  // Una scheda nuova, dopo, è la home di sempre.
  await page.reload();
  await expect(page.locator('#altro .dash-carta[data-chiave="editor"]')).toBeVisible({ timeout: 15_000 });
});

test('con la chiave ma senza un modello da chiamare la home resta intera: la strada è fra i suggerimenti', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await expect(crediti(page)).toBeVisible({ timeout: 15_000 });
  await app.evaluate(async () => {
    const Defaults = globalThis.__filoDefaults;
    const origGet = Defaults.get;
    Defaults.get = () => ({ ...origGet(), provider: 'openrouter', models: {} });
    await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: 'k-test' } });
  });
  await page.reload();
  await expect(page.locator('#homeMessage')).toContainText(/nessun modello/i, { timeout: 15_000 });
  await expect(page.locator('#altro .dash-carta-voce', { hasText: /Opzioni/ }).first()).toBeVisible({ timeout: 15_000 });
});

// #2650 — chi non era ancora accolto la ritrovava a ogni finestra incognito nuova: lì dentro niente di detto resta.
test('in incognito l\'intervista non si apre, a ogni finestra; la finestra normale la tiene', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await expect(crediti(page)).toBeVisible({ timeout: 15_000 });
  await stubModelli(app);
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: 'k-test' } }); });
  const aperte = [page];
  for (const giro of [1, 2]) {
    await shell.evaluate(() => window.filoShell.openIncognito());
    const inc = await home(app, aperte);
    aperte.push(inc);
    await expect(inc.locator('#altro .dash-carta[data-chiave="editor"]')).toBeVisible({ timeout: 15_000 });
    await expect(inc.locator('#input')).toBeVisible();
    await expect(inc.locator('body')).not.toHaveAttribute('data-state', 'thread');
    await expect(inc.locator('.dash-bubble-filo', { hasText: 'Ciao, sono Filo' })).toHaveCount(0);
    await expect(inc.locator('#skipOnboarding')).toHaveCount(0);
    if (giro === 1) {
      await inc.locator('#input').fill('che tempo fa domani?');
      await inc.locator('#sendBtn').click();
      await expect(inc.locator('.dash-bubble-filo', { hasText: 'Dimmi pure.' })).toBeVisible({ timeout: 15_000 });
      await expect(inc.locator('.dash-bubble-filo', { hasText: 'Ciao, sono Filo' })).toHaveCount(0);
      await inc.screenshot({ path: 'tests/.shots/2650-incognito-senza-intervista.png' });
      // Chiusa l'ultima incognito, la prossima riparte da un incognito vuoto: è lì che l'intervista tornava.
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito).close());
      await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito)), { timeout: 10_000 }).toBe(false);
    }
  }
  // Fuori dall'incognito l'intervista resta da fare, e si apre.
  await page.reload();
  await expect(page.locator('.dash-bubble-filo').first()).toContainText('Ciao, sono Filo', { timeout: 15_000 });
});

test.describe('chi è già stato accolto', () => {
  test.use({ accoglienzaFatta: true });

  test('vede tutte le carte anche senza crediti, e anche in incognito', async ({ app, shell }) => {
    test.setTimeout(60_000);
    const page = await home(app);
    await expect(crediti(page)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#altro .dash-carta[data-chiave="editor"]')).toBeVisible();
    await expect(page.locator('#altro')).toBeVisible();
    // In incognito del disco si legge solo il segno dell'accoglienza: la home deve saperlo lo stesso.
    await shell.evaluate(() => window.filoShell.openIncognito());
    const inc = await home(app, page);
    await expect(inc.locator('#accade .dash-carta[data-chiave="crediti"]')).toBeVisible({ timeout: 15_000 });
    await expect(inc.locator('#altro .dash-carta[data-chiave="editor"]')).toBeVisible();
    await expect(inc.locator('#altro')).toBeVisible();
  });

  // #2578 — con un modello pronto la home incognito apriva l'intervista, e il primo messaggio diventava una sua risposta.
  test('in incognito l\'intervista non riparte, e la chat risponde come sempre', async ({ app, shell }) => {
    test.setTimeout(60_000);
    const page = await home(app);
    await app.evaluate(async () => {
      const P = globalThis.SN_PROVIDERS;
      globalThis.__provaPrompt = [];
      const risposta = (attempts, messages) => {
        const tutto = JSON.stringify(messages || []);
        globalThis.__provaPrompt.push(tutto);
        const text = tutto.includes('preparare la dashboard') ? JSON.stringify({ message: 'Eccoci.', suggestions: [] }) : 'Dimmi pure.';
        return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      };
      P.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
        const r = risposta(attempts, messages);
        try { onDelta && onDelta(r.text); } catch (_) {}
        return r;
      };
      P.completeWithFallback = async ({ attempts, messages }) => risposta(attempts, messages);
      await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: 'k-test' } });
    });
    await shell.evaluate(() => window.filoShell.openIncognito());
    const inc = await home(app, page);
    await expect(inc.locator('#altro .dash-carta[data-chiave="editor"]')).toBeVisible({ timeout: 15_000 });
    await expect(inc.locator('#input')).toBeVisible();
    await expect(inc.locator('body')).not.toHaveAttribute('data-state', 'thread');
    await expect(inc.locator('.dash-bubble-filo', { hasText: 'Ciao, sono Filo' })).toHaveCount(0);

    await inc.locator('#input').fill('che tempo fa domani?');
    await inc.locator('#sendBtn').click();
    await expect(inc.locator('.dash-bubble-filo', { hasText: 'Dimmi pure.' })).toBeVisible({ timeout: 15_000 });
    await expect(inc.locator('.dash-bubble-filo', { hasText: 'Ciao, sono Filo' })).toHaveCount(0);
    const stato = await app.evaluate(() => globalThis.__filoStorage.runIncognito(() => globalThis.SN_FILO_MEMORY.getOnboarding()));
    expect(stato.done).toBe(true);
    expect(stato.thread).toEqual([]);
    await inc.screenshot({ path: 'tests/.shots/2578-incognito-accolto.png' });
  });
});
