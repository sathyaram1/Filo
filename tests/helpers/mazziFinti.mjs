// Il modello finto della chat dei Mazzi sul motore a strumenti (#976), senza rete.
// `mazziFinti`: gli spec scritti prima degli strumenti dicono cosa il modello «decide» con i campi di una volta (query,
// budget, import…); qui quei campi diventano le chiamate agli strumenti, e dopo gli esiti arriva il testo. Si installa
// DOPO il finto dello spec, che avvolge: lo chiama una volta per domanda, coi messaggi fino a quella dell'utente.
// `giriMazzi`: i giri dati uno per uno (chiamate e testo), come modelloFinto della home.

// I campi di una volta → gli strumenti, nell'ordine in cui il turno li eseguiva.
export function chiamateDaiCampi(j) {
  const out = [];
  if (!j || typeof j !== 'object') return out;
  if (j.clearChat === true) return [{ name: 'svuota_chat', args: {} }];
  const lista = Array.isArray(j.import) && j.import.length ? j.import : null;
  const commander = typeof j.commander === 'string' && j.commander.trim() ? j.commander.trim() : '';
  if (commander && !lista) out.push({ name: 'imposta_commander', args: { nome: commander, ...(j.replaceCommander === true ? { sostituisci: true } : {}) } });
  if (typeof j.query === 'string' && j.query.trim()) {
    out.push({ name: 'cerca_carte', args: { query: j.query, ...(j.filter ? { criterio: j.filter } : {}), ...(j.title ? { titolo: j.title } : {}), ...(j.sort ? { ordine: j.sort } : {}) } });
  } else if (Array.isArray(j.cards) && j.cards.length) {
    out.push({ name: 'carte_dei_mazzi', args: { ids: j.cards, ...(j.title ? { titolo: j.title } : {}) } });
  }
  if (lista) {
    out.push({ name: 'importa_lista', args: {
      carte: lista.map((x) => ({ nome: x.name, quantita: x.qty })),
      ...(commander ? { commander } : {}), ...(j.replaceCommander === true ? { sostituisci_commander: true } : {}),
      ...(j.title ? { titolo: j.title } : {}),
    } });
  }
  if ('budget' in j) out.push({ name: 'imposta_budget', args: { euro: j.budget } });
  if (j.prob && typeof j.prob === 'object') {
    const p = j.prob;
    out.push({ name: 'calcola_probabilita', args: {
      turno: p.turn, servono: p.needs,
      ...(p.game ? { partita: p.game } : {}), ...(p.mulligans != null ? { mulligan: p.mulligans } : {}),
      ...(p.keep ? { tieni: p.keep } : {}), ...(p.extraDraws != null ? { pescate_in_piu: p.extraDraws } : {}),
    } });
  }
  if (Array.isArray(j.tagWith) && j.tagWith.length) out.push({ name: 'tagga_carte', args: { tag: j.tagWith } });
  if (j.evaluate) out.push({ name: 'valuta_carte', args: { cosa: j.evaluate === 'results' ? 'risultati' : 'mazzo' } });
  if (j.sort && !(typeof j.query === 'string' && j.query.trim())) out.push({ name: 'ordina_lista', args: { ordine: j.sort } });
  return out;
}

export async function mazziFinti(app) {
  await app.evaluate((_electron, src) => {
    // eslint-disable-next-line no-new-func
    const chiamate = new Function(`return (${src})`)();
    const inner = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
    const decisi = new Map(); // id della chiamata → la decisione del suo turno
    let n = 0;
    globalThis.__mazziFinti_giri = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (args) => {
      const { attempts, messages, tools, onDelta, onToolCall } = args;
      const deiMazzi = Array.isArray(tools) && tools.some((t) => t && t.function && t.function.name === 'cerca_carte');
      if (!deiMazzi) return inner(args);
      globalThis.__mazziFinti_giri.push(JSON.parse(JSON.stringify(messages)));
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const ultimo = messages[messages.length - 1];
      if (ultimo && ultimo.role === 'tool') {
        const d = decisi.get(ultimo.tool_call_id) || { testo: '', finishReason: 'stop' };
        if (d.testo && onDelta) onDelta(d.testo);
        return { ...base, text: d.testo, toolCalls: [], finishReason: d.finishReason };
      }
      let u = messages.length - 1;
      while (u > 0 && messages[u].role !== 'user') u -= 1;
      const r = await inner({ ...args, messages: messages.slice(0, u + 1), tools: undefined, toolChoice: undefined, onDelta: undefined, onToolCall: undefined });
      let j = null;
      try { j = JSON.parse(String(r.text || '')); } catch (_) {}
      const testo = j && typeof j === 'object' ? (typeof j.reply === 'string' ? j.reply : '') : String(r.text || '');
      const finishReason = r.finishReason || 'stop';
      const calls = chiamate(j).map((c) => ({ id: `mf${++n}`, name: c.name, arguments: JSON.stringify(c.args) }));
      if (!calls.length) {
        if (testo && onDelta) onDelta(testo);
        return { ...base, text: testo, toolCalls: [], finishReason };
      }
      for (const c of calls) {
        decisi.set(c.id, { testo, finishReason });
        try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {}
      }
      return { ...base, text: '', toolCalls: calls, finishReason: 'tool_calls' };
    };
  }, chiamateDaiCampi.toString());
}

// I messaggi di ogni giro della chat dei Mazzi passati dal finto (il primo di un turno vede la domanda, i dopo gli esiti).
export const giriVisti = (app) => app.evaluate(() => globalThis.__mazziFinti_giri || []);

// Giri dati uno per uno: { toolCalls: [{ id?, name, arguments (oggetto) }], text, reasoning, ritardoMs }. Quelli finiti
// ripetono l'ultimo. Un argomento "$esitoN" diventa l'N-esimo id che l'ultimo esito ha dato al modello, "$listaN" l'N-esimo
// della lista più recente che lo storico gli mostra: così il finto usa davvero quello che il modello legge.
export async function giriMazzi(app, giri) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    const s = await globalThis.SN_STORAGE.getSettings?.() || {};
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { ...(s.apiKeys || {}), openrouter: 'k-test' },
      models: { ...(s.models || {}), [C.ACTIONS.DECKS_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  });
  await app.evaluate((_electron, g) => {
    const inner = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
    let n = 0;
    globalThis.__mazziFinti_giri = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (args) => {
      const { attempts, messages, tools, onDelta, onToolCall, onReasoning } = args;
      const deiMazzi = Array.isArray(tools) && tools.some((t) => t && t.function && t.function.name === 'cerca_carte');
      if (!deiMazzi) return inner(args);
      globalThis.__mazziFinti_giri.push(JSON.parse(JSON.stringify(messages)));
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      if (giro.reasoning && onReasoning) onReasoning(giro.reasoning);
      if (giro.ritardoMs) await new Promise((r) => setTimeout(r, giro.ritardoMs));
      const ids = (m) => [...String((m && m.content) || '').matchAll(/\[id: ([^\]]+)\]/g)].map((x) => x[1]);
      const esito = ids([...messages].reverse().find((m) => m.role === 'tool'));
      const lista = ids([...messages].reverse().find((m) => m.role === 'assistant' && /\[Lista 1 /.test(String(m.content || ''))));
      const sostituisci = (v) => {
        if (typeof v === 'string') {
          const m = /^\$(esito|lista)(\d+)$/.exec(v);
          return m ? ((m[1] === 'esito' ? esito : lista)[Number(m[2]) - 1] || v) : v;
        }
        if (Array.isArray(v)) return v.map(sostituisci);
        if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, sostituisci(x)]));
        return v;
      };
      const calls = (giro.toolCalls || []).map((c, i) => ({ id: c.id || `g${n}_${i}`, name: c.name, arguments: JSON.stringify(sostituisci(c.arguments || {})) }));
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text && onDelta) onDelta(giro.text);
      return {
        model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [],
        text: giro.text || '', toolCalls: calls, finishReason: calls.length ? 'tool_calls' : (giro.finishReason || 'stop'),
      };
    };
  }, giri);
}
