import { test, expect } from './fixtures/electron.mjs';
import { home, chiedi } from './helpers/chatFinta.mjs';

for (const semina of [false, true]) {
  test(`tempi ${semina}`, async ({ app }) => {
    const page = await home(app);
    await app.evaluate(async (_e, semina) => {
      const A = globalThis.SN_CONST.ACTIONS;
      const E = globalThis.SN_FILO_EVENTI;
      if (semina) {
        const ev = [];
        for (let i = 0; i < 11; i++) {
          const ts = (p) => new Date(Date.now() - (120 + i * 24) * 3600000 + p).toISOString();
          ev.push(E.crea(E.TIPI.CHAT_APERTA, { chat: `v${i}` }, { ts: ts(0), dispositivo: 'prova', autore: 'utente' }));
          ev.push(E.crea(E.TIPI.MESSAGGIO, { chat: `v${i}`, msg: { role: 'user', text: `parliamo di ${i}` } }, { ts: ts(1000), dispositivo: 'prova', autore: 'utente' }));
          ev.push(E.crea(E.TIPI.MESSAGGIO, { chat: `v${i}`, msg: { role: 'filo', text: 'Certo.' } }, { ts: ts(5000), dispositivo: 'prova', autore: 'filo' }));
        }
        await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
      }
      await globalThis.SN_STORAGE.updateSettings({
        useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, autonomia: { livello: 'default' },
        models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_CHAT_CORSIA]: 'jev' },
        modelRegistry: { ...globalThis.SN_TEST_MODELS.registry, jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } },
      });
      const T = globalThis.__t = [];
      const segna = (n) => T.push([n, Date.now()]);
      let max = 0; let prima = Date.now();
      setInterval(() => { const o = Date.now(); if (o - prima > 60) T.push([`blocco ${o - prima}`, o]); prima = o; }, 10);
      const O = globalThis.SN_PROVIDER_OPENROUTER;
      O.embed = async ({ texts }) => { segna('embed'); await new Promise((r) => setTimeout(r, 2500)); return { vectors: texts.map(() => [1, 0.05]) }; };
      O.decisions = async ({ model, questions }) => {
        segna('corsia chiesta');
        await new Promise((r) => setTimeout(r, 200));
        segna('corsia risponde');
        const answers = {};
        for (const n of Object.keys(questions)) answers[n] = { type: 'noul', noul: n === 'i_timer' || n === 'f_promemoria' ? 0.98 : 0.02 };
        return { answers, model, servedBy: 'x', usage: {} };
      };
      globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts }) => {
        segna('modello'); await new Promise((r) => setTimeout(r, 3000));
        return { model: attempts[0].model, provider: 'x', usage: {}, reasoningDetails: [], toolCalls: [], finishReason: 'stop', text: 'x' };
      };
      const FM = globalThis.SN_FILO_MEMORY;
      for (const n of ['touchSession', 'addTimer']) {
        const o = FM[n]; FM[n] = async (...a) => { segna(`${n} >`); const r = await o(...a); segna(`${n} <`); return r; };
      }
      void max;
    }, semina);
    const t0 = Date.now();
    await chiedi(page, 'timer 10 minuti');
    const cliccato = Date.now() - t0;
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.listTimers()).length), { intervals: [25], timeout: 10_000 }).toBe(1);
    const visto = Date.now() - t0;
    const t = await app.evaluate(() => globalThis.__t);
    console.log(`TEMPI semina=${semina} cliccato=${cliccato} visto=${visto}\n` + t.map(([n, o]) => `  ${o - t0} ${n}`).join('\n'));
  });
}
