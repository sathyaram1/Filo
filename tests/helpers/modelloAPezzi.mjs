// Un modello finto dietro OpenRouter con ritardi realistici: manda il primo pezzo dopo `primo` ms e gli altri ogni
// `ogni` ms; a chi non chiede i pezzi risponde intero, dopo lo stesso tempo totale. `quando` sceglie la risposta dal
// testo della richiesta: [{ se: 'frammento del prompt', testo, primo?, ogni?, stato? }], vince la prima che combacia.

import { mkdirSync, appendFileSync } from 'node:fs';

/** Installa il finto nel main e imposta i modelli di prova. `impostazioni`: altre impostazioni da fondere. */
export async function modelloAPezzi(app, { quando = [], testo = 'Spiegazione arrivata.', primo = 400, ogni = 60, impostazioni = {} } = {}) {
  await app.evaluate(async (_e, cfg) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, openWeightsOnly: false, apiKeys: { openrouter: 'k-test' },
      modelRegistry: T.registry, models: { ...T.models, ...(cfg.impostazioni.models || {}) },
    });
    const { models: _m, ...altre } = cfg.impostazioni;
    if (Object.keys(altre).length) await globalThis.SN_STORAGE.updateSettings(altre);
    globalThis.__pezzi = cfg;
    globalThis.__richiesteAlModello = [];
    if (globalThis.__fetchVero) return;
    const vero = globalThis.__fetchVero = globalThis.fetch;
    const attendi = (ms) => new Promise((ok) => setTimeout(ok, ms));
    globalThis.fetch = async (url, init) => {
      const u = String(url);
      const json = (d) => new Response(JSON.stringify(d), { status: 200, headers: { 'content-type': 'application/json' } });
      if (/openrouter\.ai\/api\/v1\/models\/.+\/endpoints$/.test(u)) {
        return json({ data: { endpoints: [{ provider_name: 'DeepInfra', tag: 'deepinfra', supported_parameters: ['max_tokens', 'reasoning', 'tools'], max_completion_tokens: 65536 }] } });
      }
      if (!u.includes('openrouter.ai/api/v1/chat/completions')) return vero(url, init);
      const body = JSON.parse(init.body);
      const prompt = body.messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      const C = globalThis.__pezzi;
      const scelta = { ...C, ...((C.quando || []).find((q) => prompt.includes(q.se)) || {}) };
      globalThis.__richiesteAlModello.push({ alle: Date.now(), model: body.model, stream: body.stream === true, prompt });
      if (scelta.stato) return new Response(JSON.stringify({ error: { message: 'finto', code: scelta.stato } }), { status: scelta.stato, headers: { 'content-type': 'application/json' } });
      const pezzi = String(scelta.testo).match(/\S+\s*/g) || [''];
      if (!body.stream) {
        await attendi(scelta.primo + scelta.ogni * (pezzi.length - 1));
        return json({ provider: 'DeepInfra', choices: [{ message: { content: scelta.testo }, finish_reason: 'stop' }], usage: {} });
      }
      const enc = new TextEncoder();
      const corpo = new ReadableStream({
        async start(c) {
          for (let i = 0; i < pezzi.length; i++) {
            await attendi(i ? scelta.ogni : scelta.primo);
            const fine = i === pezzi.length - 1;
            c.enqueue(enc.encode(`data: ${JSON.stringify({ provider: 'DeepInfra', choices: [{ delta: { content: pezzi[i] }, finish_reason: fine ? 'stop' : null }] })}\n\n`));
          }
          c.enqueue(enc.encode('data: [DONE]\n\n'));
          c.close();
        },
      });
      return new Response(corpo, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
  }, { quando, testo, primo, ogni, impostazioni });
}

/** Le richieste arrivate al modello finto; con `se`, solo quelle il cui prompt contiene quel frammento. */
export const richieste = (app, se = '') => app.evaluate((_e, s) => (globalThis.__richiesteAlModello || []).filter((r) => r.prompt.includes(s)), se);

/** Scrive una riga di misura a schermo e in tests/.shots/, che non si committa. */
export function misura(nome, dati) {
  mkdirSync('tests/.shots', { recursive: true });
  const riga = `${nome}: ${JSON.stringify(dati)}`;
  console.log(riga);
  appendFileSync('tests/.shots/misure.txt', `${riga}\n`);
}
