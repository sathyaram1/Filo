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
      theme: 'light', useDefaultModels: false, apiKeys: { ...(s.apiKeys || {}), openrouter: chiave },
      models: { ...(s.models || {}), [C.ACTIONS.FILO_CHAT_CORSIA]: 'jev' },
      modelRegistry: { ...(s.modelRegistry || {}), jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } },
    });
  }, CHIAVE);
}
const voceCorsia = (app) => app.evaluate(async () => (await globalThis.SN_HISTORY.list())
  .filter((h) => h.action === globalThis.SN_CONST.ACTIONS.FILO_CHAT_CORSIA).map((h) => h.output));
const tema = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme);

test('la corsia col classificatore vero: agisce sui comandi, non sulle trappole', async ({ app }) => {
  test.skip(!CHIAVE, 'serve una chiave OpenRouter');
  test.setTimeout(180_000);
  const page = await home(app);
  await classificatoreVero(app);
  const casi = [
    ['non mettere il tema scuro', null],
    ['ricordami alle 18 di chiamare Marco', null],
    ['ferma il timer', null],
    ['set a timer for 15 minutes', 'timer (agisce)'],
    ['muto', 'volume_muto (agisce)'],
    ['metti il tema scuro', 'tema_scuro (agisce)'],
  ];
  const esiti = [];
  for (const [m, atteso] of casi) {
    await modelloFinto(app, [{ text: DAL_MODELLO, ritardoMs: 15_000 }]);
    const prima = (await voceCorsia(app)).length;
    await chiedi(page, m);
    await expect.poll(async () => (await voceCorsia(app)).length, { timeout: 15_000 }).toBe(prima + 1);
    const out = (await voceCorsia(app))[0] === undefined ? '' : (await voceCorsia(app)).find(Boolean);
    const tutte = await voceCorsia(app);
    const nuova = tutte.length > prima ? (tutte[0] && !tutte.slice(1).includes(tutte[0]) ? tutte[0] : tutte[tutte.length - 1]) : out;
    esiti.push({ m, nuova, tutte });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 25_000 });
    await ripristina(app);
    if (atteso) expect(tutte.some((o) => o === atteso), `«${m}» → ${JSON.stringify(tutte)}`).toBe(true);
  }
  console.log(JSON.stringify(esiti.map((e) => [e.m, e.tutte]), null, 1));
  const finali = await voceCorsia(app);
  expect(finali.filter((o) => /agisce/.test(o)).length, JSON.stringify(finali)).toBe(3);
  expect(await tema(app)).toBe('dark');
});
