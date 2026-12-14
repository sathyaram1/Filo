// Verifica #3178, giro 1: la corsia veloce dentro Filo col classificatore VERO (Jev via OpenRouter), coi messaggi della
// segnalazione. Il modello della chat è finto e lento: se la corsia agisce, lo fa prima di lui.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const CHIAVE = process.env.OPENROUTER_API_KEY || '';
const DAL_MODELLO = 'Questa frase arriva solo dal modello della chat.';

async function classificatoreVero(app) {
  await app.evaluate(async (_e, chiave) => {
    const C = globalThis.SN_CONST;
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({
      apiKeys: { ...(s.apiKeys || {}), openrouter: chiave },
      models: { ...(s.models || {}), [C.ACTIONS.FILO_CHAT_CORSIA]: 'jev' },
      modelRegistry: { ...(s.modelRegistry || {}), jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } },
    });
    const P = globalThis.SN_PROVIDER_OPENROUTER;
    if (globalThis.__traccia) return;
    const vero = P.decisions;
    globalThis.__traccia = [];
    P.decisions = async (o) => {
      globalThis.__traccia.push(['chiamato', o.model]);
      try { const r = await vero(o); globalThis.__traccia.push(['ok', JSON.stringify(r.answers).slice(0, 300)]); return r; } catch (e) { globalThis.__traccia.push(['errore', String(e && e.message)]); throw e; }
    };
  }, CHIAVE);
}
const vociCorsia = (app) => app.evaluate(async () => (await globalThis.SN_HISTORY.list())
  .filter((h) => h.action === globalThis.SN_CONST.ACTIONS.FILO_CHAT_CORSIA).map((h) => h.output));
const tema = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme);

test('la corsia col classificatore vero: agisce sui comandi, non sulle trappole', async ({ app }) => {
  test.skip(!CHIAVE, 'serve una chiave OpenRouter');
  test.setTimeout(240_000);
  const page = await home(app);
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ theme: 'light' }); });
  const casi = [
    'non mettere il tema scuro',
    'ricordami alle 18 di chiamare Marco',
    'ferma il timer',
    'set a timer for 15 minutes',
    'muto',
    'metti il tema scuro',
  ];
  for (const [k, m] of casi.entries()) {
    await modelloFinto(app, [{ text: DAL_MODELLO, ritardoMs: 12_000 }]);
    await classificatoreVero(app);
    await chiedi(page, m);
    try {
      await expect.poll(async () => (await vociCorsia(app)).length, { timeout: 15_000 }).toBe(k + 1);
    } catch (e) {
      throw new Error(`«${m}»: nessuna voce della corsia; traccia ${await app.evaluate(() => JSON.stringify(globalThis.__traccia))}`);
    }
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 25_000 });
    await ripristina(app);
    if (k === 0) expect(await tema(app), 'la negazione non cambia il tema').toBe('light');
  }
  const voci = await vociCorsia(app);
  console.log(JSON.stringify(voci));
  const agite = voci.filter((o) => /agisce/.test(o)).sort();
  expect(agite, JSON.stringify(voci)).toEqual(['tema_scuro (agisce)', 'timer (agisce)', 'volume_muto (agisce)']);
  expect(await tema(app)).toBe('dark');
});
