// #1376 — la corsia veloce della chat sul main vero, con un classificatore finto al posto del router: un comando
// riconosciuto con sicurezza parte senza aspettare il modello; in dubbio, o con «solo pesi aperti», il turno è quello
// di sempre. La logica pura: tests/unit/corsiaVeloce.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from './helpers/chatFinta.mjs';

const DAL_MODELLO = 'Questa frase arriva solo dal modello della chat.';

// Il classificatore finto: `sicuro` è l'intenzione di cui è certo (null: di niente). Le richieste restano in __corsia.
async function classificatoreFinto(app, { sicuro, openWeightsOnly = false, quanto = 0.97 }) {
  await app.evaluate(async (_e, { sicuro, openWeightsOnly, quanto }) => {
    const C = globalThis.SN_CONST;
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({
      theme: 'light', openWeightsOnly,
      models: { ...(s.models || {}), [C.ACTIONS.FILO_CHAT_CORSIA]: 'jev' },
      modelRegistry: { ...(s.modelRegistry || {}), jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } },
    });
    const P = globalThis.SN_PROVIDER_OPENROUTER;
    const orig = P.decisions;
    globalThis.__corsia = { richieste: [], ripristina: () => { P.decisions = orig; } };
    P.decisions = async ({ model, questions }) => {
      globalThis.__corsia.richieste.push({ model, domande: Object.keys(questions || {}) });
      const answers = {};
      for (const nome of Object.keys(questions || {})) {
        const p = nome === 'i_nessuna' ? (sicuro ? 0.02 : 0.93) : nome === `i_${sicuro}` ? quanto : 0.04;
        answers[nome] = { type: 'noul', noul: p };
      }
      return { answers, model, servedBy: 'TypeSafe', usage: { promptTokens: 300, completionTokens: 0, costUsd: 0.00001 } };
    };
  }, { sicuro, openWeightsOnly, quanto });
}
const richiesteAlClassificatore = (app) => app.evaluate(() => (globalThis.__corsia ? globalThis.__corsia.richieste : []));
const tema = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme);
async function rimetti(app) {
  await ripristina(app);
  await app.evaluate(async () => {
    try { globalThis.__corsia?.ripristina(); } catch (_) {}
    const C = globalThis.SN_CONST;
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({ theme: 'system', openWeightsOnly: false, models: { ...(s.models || {}), [C.ACTIONS.FILO_CHAT_CORSIA]: '' } });
  });
}

test('«metti il tema scuro» riconosciuto con sicurezza: il tema cambia senza aspettare il modello lento', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await modelloFinto(app, [{ text: DAL_MODELLO, ritardoMs: 20_000 }]);
  await classificatoreFinto(app, { sicuro: 'tema_scuro' });
  const t0 = Date.now();
  await chiedi(page, 'metti il tema scuro');

  await expect.poll(() => tema(app), { timeout: 8000, intervals: [50] }).toBe('dark');
  const msTema = Date.now() - t0;
  // Il turno è finito: torna l'invio, e il modello lento non ha scritto niente.
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 8000 });
  const msTurno = Date.now() - t0;
  console.log(`[corsia] tema cambiato in ${msTema} ms, turno chiuso in ${msTurno} ms (modello finto a 20 s)`);
  expect(msTurno).toBeLessThan(10_000);
  await expect(page.locator('.dash-activity')).toHaveAttribute('data-phase', 'done');
  await expect(page.locator('.dash-bubble-filo', { hasText: DAL_MODELLO })).toHaveCount(0);
  const richieste = await richiesteAlClassificatore(app);
  expect(richieste.length).toBe(1);
  expect(richieste[0].model).toBe('typesafe/jev-1.14');
  expect(richieste[0].domande).toContain('i_tema_scuro');
  // Nella Cronologia AI la corsia ha la sua voce, coi tempi.
  const voce = await app.evaluate(async () => (await globalThis.SN_HISTORY.list())
    .find((h) => h.action === globalThis.SN_CONST.ACTIONS.FILO_CHAT_CORSIA));
  expect(voce && voce.output).toContain('tema_scuro');
  expect(typeof (voce && voce.timing && voce.timing.totalMs)).toBe('number');
  await page.screenshot({ path: 'tests/.shots/chat-corsia-veloce-tema.png' });
  await rimetti(app);
});

test('classificatore incerto: risponde il modello come sempre, e il tema non cambia', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await modelloFinto(app, [{ text: DAL_MODELLO }]);
  await classificatoreFinto(app, { sicuro: null });
  await chiedi(page, 'metti il tema scuro');

  await expect(page.locator('.dash-bubble-filo', { hasText: DAL_MODELLO })).toBeVisible({ timeout: 10_000 });
  expect(await tema(app)).toBe('light');
  expect((await chiamateAlModello(app)).length).toBe(1);
  expect((await richiesteAlClassificatore(app)).length).toBe(1);
  await rimetti(app);
});

test('«solo modelli a pesi aperti»: il classificatore non viene chiamato', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await modelloFinto(app, [{ text: DAL_MODELLO }]);
  await classificatoreFinto(app, { sicuro: 'tema_scuro', openWeightsOnly: true });
  await chiedi(page, 'metti il tema scuro');

  await expect(page.locator('.dash-bubble-filo', { hasText: DAL_MODELLO })).toBeVisible({ timeout: 10_000 });
  expect((await richiesteAlClassificatore(app)).length).toBe(0);
  expect(await tema(app)).toBe('light');
  await rimetti(app);
});

// Sotto il giro della chat c'è il fornitore vero: si guarda col ragionamento di quale richiesta parte davvero.
async function fornitoreCheRegistra(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const vero = globalThis.SN_PROVIDER_OPENROUTER;
    globalThis.__fornitore = { chiamate: [], ripristina: () => { globalThis.SN_PROVIDER_OPENROUTER = vero; } };
    globalThis.SN_PROVIDER_OPENROUTER = {
      ...vero,
      streamComplete: async ({ reasoning, onDelta, signal }) => {
        globalThis.__fornitore.chiamate.push({ reasoning: reasoning == null ? null : reasoning });
        await new Promise((ok, ko) => {
          const t = setTimeout(ok, 300);
          if (signal) signal.addEventListener('abort', () => { clearTimeout(t); ko(Object.assign(new Error('fermato'), { name: 'AbortError' })); });
        });
        onDelta('Ciao!');
        return { text: 'Ciao!', toolCalls: [], usage: {}, finishReason: 'stop' };
      },
    };
  });
}

test('«ciao Filo» riconosciuto come risposta breve: la richiesta al modello parte col ragionamento spento', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await fornitoreCheRegistra(app);
  await classificatoreFinto(app, { sicuro: 'risposta_breve' });
  try {
    await chiedi(page, 'ciao Filo');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Ciao!' })).toBeVisible({ timeout: 10_000 });
    const chiamate = await app.evaluate(() => globalThis.__fornitore.chiamate);
    expect(chiamate.at(-1).reasoning).toBe('off');

    // Il classificatore incerto: il turno di sempre, col ragionamento com'era.
    await classificatoreFinto(app, { sicuro: null });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 8000 });
    await chiedi(page, 'ciao di nuovo');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Ciao!' })).toHaveCount(2, { timeout: 10_000 });
    const dopo = await app.evaluate(() => globalThis.__fornitore.chiamate);
    expect(dopo.at(-1).reasoning).not.toBe('off');
  } finally {
    await app.evaluate(() => { try { globalThis.__fornitore?.ripristina(); } catch (_) {} });
    await rimetti(app);
  }
});
