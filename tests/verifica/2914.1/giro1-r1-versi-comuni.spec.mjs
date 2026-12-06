// #2914.1 giro 1 — altri modi comuni di dire «primo» e «ultimo» a Filo: «in prima posizione», «in ultima
// posizione», e «prima» da sola su una lista di carte. Rifatti coi passi del feedback, col modello finto.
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

async function chiedi(page, frase, risposta) {
  await page.locator('#input').fill(frase);
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: risposta })).toBeVisible({ timeout: 10_000 });
}

async function dueTimer(app) {
  const page = await home(app);
  await app.evaluate(async () => {
    await globalThis.SN_FILO_MEMORY.addTimer({ label: 'Pasta', seconds: 60 });
    await globalThis.SN_FILO_MEMORY.addTimer({ label: 'Forno', seconds: 900 });
  });
  return page;
}

const timer = (page) => page.locator('#accade > .dash-carta').evaluateAll((ns) => ns.map((n) => n.querySelector('.dash-carta-tit').textContent)
  .filter((t) => t === 'Pasta' || t === 'Forno'));

test('r1 «in prima posizione», «in ultima posizione»: il timer di sinistra si sposta', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await dueTimer(app);
  await modelloFinto(app, [
    sposta('c1', 'il timer del forno', 'in prima posizione'), { testo: 'Forno in prima posizione.' },
    sposta('c2', 'il timer del forno', 'in ultima posizione'), { testo: 'Forno in ultima posizione.' },
  ]);
  await page.reload();
  await home(app);
  await expect.poll(() => timer(page)).toEqual(['Pasta', 'Forno']);
  await chiedi(page, 'metti il forno in prima posizione', 'Forno in prima posizione');
  await expect.poll(() => timer(page), { timeout: 5_000 }).toEqual(['Forno', 'Pasta']);
  await chiedi(page, 'ora mettilo in ultima posizione', 'Forno in ultima posizione');
  await expect.poll(() => timer(page), { timeout: 5_000 }).toEqual(['Pasta', 'Forno']);
});

test('r1 «prima» da sola su una lista: il timer di sinistra sale come l’app della griglia', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await dueTimer(app);
  await modelloFinto(app, [sposta('c1', 'il timer del forno', 'prima'), { testo: 'Forno spostato prima.' }]);
  await page.reload();
  await home(app);
  await expect.poll(() => timer(page)).toEqual(['Pasta', 'Forno']);
  await chiedi(page, 'metti il forno prima', 'Forno spostato prima');
  await expect.poll(() => timer(page), { timeout: 5_000 }).toEqual(['Forno', 'Pasta']);
});

test('r1 «in ultima posizione» e «prima» sulle carte di destra', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await modelloFinto(app, [
    sposta('c1', 'editor', 'in ultima posizione'), { testo: 'Editor in fondo.' },
    sposta('c2', 'editor', 'prima'), { testo: 'Editor su di uno.' },
  ]);
  await page.reload();
  await home(app);
  const destra = () => page.locator('#tieni > .dash-carta').evaluateAll((ns) => ns.map((n) => n.dataset.chiave));
  const all = await destra();
  expect(all[0]).toBe('editor');
  await chiedi(page, 'metti l’editor in ultima posizione', 'Editor in fondo');
  await expect.poll(async () => (await destra()).at(-1), { timeout: 5_000 }).toBe('editor');
  const prima = await destra();
  await chiedi(page, 'sposta l’editor prima', 'Editor su di uno');
  await expect.poll(async () => (await destra()).indexOf('editor'), { timeout: 5_000 }).toBe(prima.indexOf('editor') - 1);
});
