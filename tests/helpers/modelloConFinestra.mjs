// Il fornitore finto della chat di Filo con una finestra (#1596): conta come la stima di Filo e oltre la finestra rifiuta
// come OpenRouter o Anthropic. Lo usano le prove delle letture che insieme non stanno nella finestra.

// Il fornitore finto conta come la stima di Filo: messaggi e strumenti, più il tetto della risposta. Oltre `finestra` token
// rifiuta, con le misure (o senza, `misure: false`). `listino`: il listino di OpenRouter dice la stessa finestra.
// `piani`: uno per richiesta accettata; `strumenti` chiama azioni prendendo l'indirizzo dagli esiti già tornati
// (`urlDa`, o il gruppo 1 di `gruppoDa`) e il punto da cui riprendere da quello che ha davanti (il gruppo 1 di `daDa`, come
// farebbe un modello vero), con l'`id` dato se c'è (alcuni modelli ripetono lo stesso a ogni giro), `finale` risponde
// dicendo quali `marchi` (MARCHIO_<nome>) ha davanti, `guasto` fallisce come un fornitore giù. Le richieste accettate
// stanno in `__accettate` come testo e in `__accettateMessaggi` come messaggi. `posto`:
// al posto di `finestra`, i caratteri liberi oltre la prima richiesta della chat (la finestra si misura lì, e il listino
// la dice da allora: Filo lo legge prima di mandare le letture).
// `anthropic`: il rifiuto arriva com'è dietro OpenRouter, dentro «Provider returned error», e passa dal lettore vero
// degli errori; `forma` 'together' o 'gemini': lo stesso, con le parole di quel fornitore (#1596.3; Gemini conta il solo
// ingresso, contro la finestra meno il tetto); `pesante`: il fornitore conta il testo più pesante di come lo stima Filo.
export async function modelloConFinestra(app, {
  finestra = 0, posto = 0, listino = false, misure = true, piani, anthropic = false, forma = '', pesante = false, marchi = ['ALFA', 'BETA', 'GAMMA'],
}) {
  await app.evaluate(async (_e, { finestra, posto, listino, misure, piani, anthropic, forma, pesante, marchi }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      // Il fornitore finto sta sopra quello vero, che col tetto di serie (#1302) rifarebbe da sé la richiesta col tetto
      // che ci sta: qui si prova la finestra delle letture, con un tetto che lascia posto al testo. Sotto un quarto della
      // finestra, più piccola da #1564 (parte fissa leggera): oltre, Filo riserva solo un quarto e il resto è del fornitore.
      lunghezzaRisposte: { conversazioni: 8192 },
    });
    const vero = globalThis.__fetchVeroListino || globalThis.fetch;
    globalThis.__fetchVeroListino = vero;
    globalThis.fetch = async (input, init) => {
      const url = String((input && input.url) || input);
      if (/^https:\/\/openrouter\.ai\/api\/v1\/models/.test(url)) {
        if (!listino) return new Response('giù', { status: 503 });
        if (!finestra) globalThis.__listinoPrimaDellaChat = true;
        const data = url.includes('output_modalities') ? [] : [{ id: 'deepseek/deepseek-v4-flash', context_length: finestra, pricing: { prompt: '0.0000001', completion: '0.0000002' } }];
        return new Response(JSON.stringify({ data }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return vero(input, init);
    };
    globalThis.__rifiutate = 0;
    globalThis.__accettate = [];
    globalThis.__accettateMessaggi = [];
    globalThis.__listinoPrimaDellaChat = false;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, tools, onDelta, onToolCall }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      // La chat è la richiesta che apre con la parte fissa: il messaggio della home comincia con le stesse parole (#1562).
      const chat = !!messages[0] && messages[0].role === 'system' && String(messages[0].content || '').startsWith(globalThis.SN_CONST.PROMPTS.filoChatStatic());
      if (!chat) return { ...base, text: '{}', toolCalls: [], finishReason: 'stop' };
      const testi = messages.map((m) => String(typeof m.content === 'string' ? m.content : JSON.stringify(m.content)));
      // Conta con la stima di Filo: una cifra scritta qui resta indietro quando la stima si ritara (#2473, #2594).
      const stima = globalThis.SN_FILO_CONTESTO.CARATTERI_PER_TOKEN;
      const ingresso = Math.ceil((testi.reduce((s, t) => s + t.length, 0) + (tools ? JSON.stringify(tools).length : 0)) / (pesante ? stima * 0.9 : stima));
      const uscita = Number(attempts[0].maxTokens) || 16384;
      if (!finestra) finestra = ingresso + uscita + Math.ceil(posto / stima);
      if (ingresso + uscita > finestra) {
        globalThis.__rifiutate++;
        if (anthropic || forma) {
          let raw;
          let provider = 'Anthropic';
          if (forma === 'together') {
            provider = 'Together';
            raw = JSON.stringify({ error: { message: `Input validation error: \`inputs\` tokens + \`max_new_tokens\` must be <= ${finestra}. Given: ${ingresso} \`inputs\` tokens and ${uscita} \`max_new_tokens\``, type: 'invalid_request_error' } });
          } else if (forma === 'gemini') {
            provider = 'Google AI Studio';
            raw = JSON.stringify({ error: { code: 400, message: `The input token count (${ingresso}) exceeds the maximum number of tokens allowed (${finestra - uscita}).`, status: 'INVALID_ARGUMENT' } });
          } else {
            const message = ingresso > finestra ? `prompt is too long: ${ingresso} tokens > ${finestra} maximum`
              : `input length and \`max_tokens\` exceed context limit: ${ingresso} + ${uscita} > ${finestra}, decrease input length or \`max_tokens\` and try again`;
            raw = JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message } });
          }
          const body = JSON.stringify({ error: { message: 'Provider returned error', code: 400, metadata: { raw, provider_name: provider } } });
          throw await globalThis.SN_PROVIDER_OPENROUTER.httpError(new Response(body, { status: 400 }), { tools: !!tools, maxTokens: uscita, model: attempts[0].model });
        }
        const detto = misure
          ? `This endpoint's maximum context length is ${finestra} tokens. However, you requested about ${ingresso + uscita} tokens (${ingresso} of text input, ${uscita} of output). Please reduce the length of either one.`
          : 'Prompt is too long for this model.';
        const e = new Error(`OpenRouter 400: {"error":{"message":"${detto}","code":400}}`);
        e.status = 400;
        e.provider = 'openrouter';
        throw e;
      }
      const tutto = testi.join('\n');
      const k = globalThis.__accettate.push(tutto) - 1;
      globalThis.__accettateMessaggi.push(JSON.parse(JSON.stringify(messages)));
      const piano = piani[Math.min(k, piani.length - 1)];
      if (piano.guasto) { const e = new Error('guasto finto'); e.status = 500; throw e; }
      if (piano.finale) {
        const visti = marchi.filter((x) => tutto.includes(`MARCHIO_${x}`));
        const text = `${piano.finale} (visti: ${visti.join(', ') || 'nessuno'})`;
        try { onDelta && onDelta(text); } catch (_) {}
        return { ...base, text, toolCalls: [], finishReason: 'stop' };
      }
      const esiti = messages.filter((m) => m.role !== 'system').map((m) => String(m.content || '')).join('\n');
      const toolCalls = piano.strumenti.map((s, i) => {
        const args = { ...(s.args || {}) };
        if (s.urlDa) args.url = (esiti.match(new RegExp(s.urlDa, 'g')) || [])[s.indice || 0] || '';
        if (s.gruppoDa) { const m = new RegExp(s.gruppoDa).exec(esiti); args.url = m ? m[1] : ''; }
        if (s.daDa) { const m = new RegExp(s.daDa).exec(esiti); if (m) args.da = Number(m[1]); }
        return { id: s.id || `c${k}_${i}`, name: s.nome, arguments: JSON.stringify(args) };
      });
      for (const c of toolCalls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      return { ...base, text: '', toolCalls, finishReason: 'tool_calls' };
    };
  }, { finestra, posto, listino, misure, piani, anthropic, forma, pesante, marchi });
}
