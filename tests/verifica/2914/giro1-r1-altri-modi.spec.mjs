// Verifica #2914.2, giro 1, rilievo 1: altri modi comuni di dire «primo» e «ultimo» lasciano la carta ferma.
import { test, expect } from '../../fixtures/electron.mjs';

async function home(app) {
  const scadenza = Date.now() + 15_000;
  while (Date.now() < scadenza) {
    const w = app.windows().find((x) => { try { return x.url().startsWith('filo://newtab'); } catch (_) { return false; } });
    if (w) {
      await w.waitForLoadState('domcontentloaded');
      await expect(w.locator('#tieni .dash-carta').first()).toBeVisible({ timeout: 10_000 });
      return w;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('home non trovata');
}

async function modelloFinto(app, risposte) {
  await app.evaluate(async (_e, risp) => {
    const C = globalThis.SN_CONST;
    await chrome.storage.local.set({ filo_onboarding: { done: true } });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__giro = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      const r = risp[Math.min(globalThis.__giro++, risp.length - 1)];
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      if (r.testo) { try { onDelta && onDelta(r.testo); } catch (_) {} }
      return { ...base, text: r.testo || '', toolCalls: r.strumenti || [], finishReason: r.strumenti ? 'tool_calls' : 'stop' };
    };
  }, risposte);
}

const sposta = (id, carta, verso) => ({ strumenti: [{ id, name: 'CARTA_HOME', arguments: JSON.stringify({ operazione: 'sposta', carta, verso }) }] });

async function preparata(app, risposte) {
  const page = await home(app);
  await app.evaluate(async () => {
    await globalThis.SN_FILO_MEMORY.addTimer({ label: 'Pasta', seconds: 60 });
    await globalThis.SN_FILO_MEMORY.addTimer({ label: 'Forno', seconds: 900 });
  });
  await modelloFinto(app, risposte);
  await page.reload();
  await home(app);
  const timer = () => page.locator('#accade > .dash-carta').evaluateAll((ns) => ns.map((n) => n.querySelector('.dash-carta-tit').textContent)
    .filter((t) => t === 'Pasta' || t === 'Forno'));
  const chiedi = async (frase, risposta) => {
    await page.locator('#input').fill(frase);
    await page.locator('#sendBtn').click();
    await expect(page.locator('.dash-bubble-filo', { hasText: risposta })).toBeVisible({ timeout: 10_000 });
  };
  await expect.poll(timer).toEqual(['Pasta', 'Forno']);
  return { page, timer, chiedi };
}

test('r1 «nella prima posizione»: il timer del forno sale in cima', async ({ app }) => {
  test.setTimeout(60_000);
  const { timer, chiedi } = await preparata(app, [sposta('c1', 'il timer del forno', 'nella prima posizione'), { testo: 'Fatto.' }]);
  await chiedi('metti il forno nella prima posizione', 'Fatto');
  await expect.poll(timer, { timeout: 10_000 }).toEqual(['Forno', 'Pasta']);
});

test('r1 «prima delle altre»: il timer del forno sale in cima', async ({ app }) => {
  test.setTimeout(60_000);
  const { timer, chiedi } = await preparata(app, [sposta('c1', 'il timer del forno', 'prima delle altre'), { testo: 'Fatto.' }]);
  await chiedi('metti il forno prima delle altre', 'Fatto');
  await expect.poll(timer, { timeout: 10_000 }).toEqual(['Forno', 'Pasta']);
});

test('r1 «in fondo alla lista»: l\'Editor scende in fondo alle carte di destra', async ({ app }) => {
  test.setTimeout(60_000);
  const { page, chiedi } = await preparata(app, [sposta('c1', 'editor', 'in fondo alla lista'), { testo: 'Fatto.' }]);
  const ordine = () => page.locator('#tieni > .dash-carta').evaluateAll((ns) => ns.map((n) => n.dataset.chiave));
  expect((await ordine())[0]).toBe('editor');
  await chiedi('metti l’editor in fondo alla lista', 'Fatto');
  await expect.poll(async () => (await ordine()).at(-1), { timeout: 10_000 }).toBe('editor');
});
