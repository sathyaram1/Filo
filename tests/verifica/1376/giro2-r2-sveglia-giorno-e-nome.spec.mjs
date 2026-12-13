// #1376 giro 2 — la corsia veloce esegue la sveglia o il timer con tutto quello che il messaggio dice: il giorno
// («domani»), la notte («le 12 e mezza di notte»), il nome del timer. Classificatore finto sicuro, modello lento.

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
  .map((t) => ({ endsAt: t.endsAt, label: t.label || '' })));

async function corsiaEsegue(app, frase, intenzione) {
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Solo dal modello.', ritardoMs: 20_000 }]);
  await classificatoreFinto(app, intenzione);
  await chiedi(page, frase);
  await expect.poll(async () => (await timers(app)).length, { timeout: 10_000 }).toBeGreaterThan(0);
  return (await timers(app))[0];
}

test('r2 «svegliami alle 12 e mezza di notte»: la sveglia suona a mezzanotte e mezza, non a mezzogiorno', async ({ app }) => {
  test.setTimeout(60_000);
  try {
    const t = await corsiaEsegue(app, 'svegliami alle 12 e mezza di notte', 'sveglia');
    const d = new Date(t.endsAt);
    expect({ ora: d.getHours(), minuti: d.getMinutes() }).toEqual({ ora: 0, minuti: 30 });
  } finally {
    await rimetti(app);
  }
});

test('r2 «metti una sveglia domani alle <fra due ore>»: suona domani, non oggi', async ({ app }) => {
  test.setTimeout(60_000);
  const ora = new Date().getHours() + 2;
  test.skip(ora > 23, 'fra due ore è già domani: il caso non si distingue');
  try {
    const t = await corsiaEsegue(app, `metti una sveglia domani alle ${ora}`, 'sveglia');
    const domani = new Date();
    domani.setDate(domani.getDate() + 1);
    const d = new Date(t.endsAt);
    expect({ giorno: d.getDate(), ora: d.getHours() }).toEqual({ giorno: domani.getDate(), ora });
  } finally {
    await rimetti(app);
  }
});

test('r2 «metti un timer di 5 minuti per la pasta»: il timer si chiama pasta', async ({ app }) => {
  test.setTimeout(60_000);
  try {
    const t = await corsiaEsegue(app, 'metti un timer di 5 minuti per la pasta', 'timer');
    expect(t.label.toLowerCase()).toContain('pasta');
  } finally {
    await rimetti(app);
  }
});
