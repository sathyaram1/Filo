import { test, expect } from './fixtures/electron.mjs';
import { home, chiedi } from './helpers/chatFinta.mjs';

test('tempi', async ({ app }) => {
  const page = await home(app);
  await app.evaluate(async () => {
    const A = globalThis.SN_CONST.ACTIONS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, autonomia: { livello: 'default' },
      models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_CHAT_CORSIA]: 'jev' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry, jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } },
    });
    const T = globalThis.__t = [];
    const segna = (n) => T.push([n, Date.now()]);
    const O = globalThis.SN_PROVIDER_OPENROUTER;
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
    const avvolgi = (ogg, nome, etichetta = nome) => {
      if (!ogg || typeof ogg[nome] !== 'function') { segna(`manca ${etichetta}`); return; }
      const o = ogg[nome];
      ogg[nome] = (...a) => { segna(`${etichetta} >`); const r = o.apply(ogg, a); if (r && r.then) r.then(() => segna(`${etichetta} <`), () => {}); return r; };
    };
    avvolgi(globalThis.SN_FILO_MEMORY, 'touchSession');
    avvolgi(globalThis.SN_FILO_MEMORY, 'getOnboarding');
    avvolgi(globalThis.SN_FILO_MEMORY, 'addTimer');
    avvolgi(globalThis.SN_FILO_CHATS, 'append', 'archivio');
    avvolgi(globalThis.SN_CORSIA_VELOCE, 'richiesta');
    avvolgi(globalThis.SN_DOMANDE_TURNO, 'richiesta', 'domande');
    avvolgi(globalThis.SN_COSTS, 'isOverLimit');
    avvolgi(globalThis.SN_CODA_ADATTIVA, 'esegui', 'coda');
    const { Session } = process.mainModule.require('node:inspector');
    const s = globalThis.__s = new Session();
    s.connect();
    await new Promise((r) => s.post('Profiler.enable', r));
    await new Promise((r) => s.post('Profiler.start', r));
  });
  for (let giro = 0; giro < 3; giro++) {
    const t0 = Date.now();
    await chiedi(page, `timer ${10 + giro} minuti`);
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.listTimers()).length), { intervals: [50], timeout: 10_000 }).toBe(giro + 1);
    const visto = Date.now() - t0;
    const t = await app.evaluate(() => globalThis.__t.splice(0));
    console.log(`TEMPI giro ${giro} visto=${visto}\n` + t.map(([n, o]) => `  ${o - t0} ${n}`).join('\n'));
    if (giro === 0) {
      const righe = await app.evaluate(async () => {
        const { profile } = await new Promise((r) => globalThis.__s.post('Profiler.stop', (_e, x) => r(x)));
        const per = new Map(profile.nodes.map((n) => [n.id, { ...n, self: 0 }]));
        profile.samples.forEach((id, i) => { per.get(id).self += profile.timeDeltas[i] / 1000; });
        const tot = (n) => n.self + (n.children || []).reduce((s, c) => s + tot(per.get(c)), 0);
        const nomi = new Map();
        const visita = (n, sopra) => {
          const k = `${n.callFrame.functionName || '(anonima)'} ${n.callFrame.url.split('/').slice(-2).join('/')}:${n.callFrame.lineNumber + 1}`;
          if (!sopra.has(k)) nomi.set(k, (nomi.get(k) || 0) + tot(n));
          const s2 = new Set(sopra).add(k);
          for (const c of n.children || []) visita(per.get(c), s2);
        };
        visita(per.get(profile.nodes[0].id), new Set());
        return [...nomi].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([k, v]) => `${v.toFixed(0)} ms ${k}`);
      });
      console.log(righe.join('\n'));
    }
    await page.waitForTimeout(1500);
  }
});
