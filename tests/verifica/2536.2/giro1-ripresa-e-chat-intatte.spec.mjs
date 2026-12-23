// #2536.2, giro 1 — la strada di «Riprendiamola», con una chat scritta fra la prima parte dell'intervista e la ripresa:
// quella chat non arriva al modello, la prima parte sì, e le conversazioni salvate restano quelle.
import { test, expect } from '../../fixtures/electron.mjs';

const homes = (app) => app.windows().filter((w) => w.url().startsWith('filo://newtab'));

async function home(app, i) {
  await expect.poll(() => homes(app).length, { timeout: 15_000 }).toBeGreaterThan(i);
  await homes(app)[i].waitForLoadState('domcontentloaded');
  return homes(app)[i];
}

async function turno(app, page, testo, risposta) {
  await app.evaluate((_e, r) => { globalThis.__risposta = JSON.stringify({ text: r, actions: [] }); }, risposta);
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: risposta })).toBeVisible({ timeout: 30_000 });
  return app.evaluate(() => globalThis.__prompt.at(-1));
}

test('ripresa dopo un’altra chat, l’intervista ha la sua prima parte e non quella chat', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 15_000 });
  const chat = await home(app, 0);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__prompt = [];
    const rispondi = ({ attempts, messages, onDelta }) => {
      const dellaChat = JSON.stringify(messages?.[0] ?? '').includes('Sei Filo, l\'assistente dentro il browser Filo');
      if (dellaChat) globalThis.__prompt.push(JSON.stringify(messages));
      const text = dellaChat ? globalThis.__risposta : 'NIENTE';
      try { onDelta && onDelta(text); } catch (_) {}
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (o) => rispondi(o);
    globalThis.SN_PROVIDERS.completeWithFallback = async (o) => rispondi(o);
  });
  await chat.reload();
  await chat.waitForLoadState('domcontentloaded');

  const prefs = await openTab('filo://preferences/preferences.html');
  await prefs.locator('#restartOnboarding').click();
  const intervista = await home(app, 1);
  await expect(intervista.locator('body')).toHaveAttribute('data-state', 'thread', { timeout: 15_000 });
  await turno(app, intervista, 'mi chiamo luca, uso il pc x lavoro', 'Piacere Luca. Come vuoi che ti scriva?');
  await intervista.goto('filo://newtab/');
  await expect(intervista.locator('#onbNoticeRedo')).toBeVisible({ timeout: 15_000 });

  await shell.locator('.tab').first().click();
  const fuori = await turno(app, chat, 'sono geometra, mi serve una formula excel per i metri quadri dei vani', 'Ecco la formula del computo.');
  expect(fuori, 'l’altra chat vede l’intervista').toContain('mi chiamo luca');

  await shell.locator('.tab').nth(2).click();
  await intervista.locator('#onbNoticeRedo').click();
  await expect(intervista.locator('body')).toHaveAttribute('data-state', 'thread', { timeout: 15_000 });
  const ripresa = await turno(app, intervista, 'dammi del tu', 'Ti do del tu.');
  expect(ripresa).toContain('DA SCOPRIRE');
  expect(ripresa).toContain('mi chiamo luca');
  expect(ripresa).toContain('Come vuoi che ti scriva?');
  expect(ripresa).not.toMatch(/geometra|metri quadri|computo/);

  const salvate = await app.evaluate(async () => JSON.stringify(await globalThis.SN_FILO_CHATS.list()));
  for (const t of ['sono geometra', 'Ecco la formula del computo.', 'mi chiamo luca', 'dammi del tu']) expect(salvate, t).toContain(t);
  const dopo = await turno(app, chat, 'e il bagno?', 'Il bagno no.');
  expect(dopo).not.toContain('DA SCOPRIRE');
  for (const t of ['sono geometra', 'Ecco la formula del computo.', 'dammi del tu']) expect(dopo, t).toContain(t);
});
