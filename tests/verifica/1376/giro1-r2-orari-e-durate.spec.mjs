// #1376 giro 1 — la corsia veloce esegue la sveglia o il timer col valore giusto, anche quando l'orario o la durata
// hanno una seconda parte («di sera», «e mezza»): il classificatore finto è sicuro dell'intenzione, il modello è lento.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

async function classificatoreFinto(app, sicuro) {
  await app.evaluate(async (_e, sicuro) => {
    const C = globalThis.SN_CONST;
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({
      models: { ...(s.models || {}), [C.ACTIONS.FILO_CHAT_CORSIA]: 'jev' },
      modelRegistry: { ...(s.modelRegistry || {}), jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } },
    });
    const P = globalThis.SN_PROVIDER_OPENROUTER;
    if (!globalThis.__decisioniVere) globalThis.__decisioniVere = P.decisions;
    // Sicuro dell'intenzione e di ogni pezzo che gli si chiede: il valore lo decide quello che Filo estrae dal messaggio.
    P.decisions = async ({ model, questions }) => {
      const answers = {};
      for (const nome of Object.keys(questions || {})) {
        const p = nome === 'i_nessuna' ? 0.02 : nome === `i_${sicuro}` ? 0.97 : nome.startsWith(`p_${sicuro}_`) ? 0.97 : 0.03;
        answers[nome] = { type: 'noul', noul: p };
      }
      return { answers, model, servedBy: 'TypeSafe', usage: { promptTokens: 300, completionTokens: 0, costUsd: 0.00001 } };
    };
  }, sicuro);
}

async function rimetti(app) {
  await ripristina(app);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    if (globalThis.__decisioniVere) globalThis.SN_PROVIDER_OPENROUTER.decisions = globalThis.__decisioniVere;
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({ models: { ...(s.models || {}), [C.ACTIONS.FILO_CHAT_CORSIA]: '' } });
    const M = globalThis.SN_FILO_MEMORY;
    for (const t of await M.listTimers()) await M.removeTimersByRef({ ids: [t.id] });
  });
}

const timers = (app) => app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.listTimers())
  .map((t) => ({ endsAt: t.endsAt, ora: new Date(t.endsAt).getHours(), minuti: new Date(t.endsAt).getMinutes() })));

const CASI = [
  { frase: 'metti una sveglia alle 7 di sera', intenzione: 'sveglia', ora: 19, minuti: 0 },
  { frase: 'svegliami alle 6 e mezza', intenzione: 'sveglia', ora: 6, minuti: 30 },
  { frase: "fai partire un timer di un'ora e mezza", intenzione: 'timer', secondi: 5400 },
  { frase: 'timer di 2 minuti e 30', intenzione: 'timer', secondi: 150 },
];

for (const caso of CASI) {
  test(`r2 «${caso.frase}»: la corsia mette ${caso.secondi ? `${caso.secondi} secondi` : `le ${caso.ora}:${String(caso.minuti).padStart(2, '0')}`}`, async ({ app }) => {
    test.setTimeout(60_000);
    const page = await home(app);
    await modelloFinto(app, [{ text: 'Solo dal modello.', ritardoMs: 20_000 }]);
    await classificatoreFinto(app, caso.intenzione);
    try {
      const t0 = Date.now();
      await chiedi(page, caso.frase);
      await expect.poll(async () => (await timers(app)).length, { timeout: 10_000 }).toBeGreaterThan(0);
      const [t] = await timers(app);
      if (caso.secondi) {
        // Fra l'invio e il timer passano pochi secondi: 10 di tolleranza distinguono 150 da 120.
        expect(Math.round((Date.parse(t.endsAt) - t0) / 1000)).toBeGreaterThan(caso.secondi - 10);
        expect(Math.round((Date.parse(t.endsAt) - t0) / 1000)).toBeLessThan(caso.secondi + 10);
      } else {
        expect({ ora: t.ora, minuti: t.minuti }).toEqual({ ora: caso.ora, minuti: caso.minuti });
      }
    } finally {
      await rimetti(app);
    }
  });
}
