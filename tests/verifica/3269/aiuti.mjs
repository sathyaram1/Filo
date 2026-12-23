// Aiuti delle prove del giro (#3269): conversazioni vecchie nel filo, classificatore, vettori e modelli finti.

export const chiama = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
export const VECCHIE = ['la strada per Geber', 'una lista di dizionari', 'la bolletta della luce', 'il compleanno di mia sorella',
  'i treni per Torino', 'la scheda della palestra', 'la partita di domenica', 'un romanzo da leggere', 'la ricetta del pane', 'il corso di chitarra']
  .map((s, i) => ({ id: `vecchia-${i}`, oreFa: (6 + i) * 24, scambi: [[`parliamo di ${s}`, 'Certo.']] }));
export const BOTTARGA = {
  id: 'bottarga', titolo: 'Cos\'è la bottarga e come si usa', oreFa: 5 * 24, classe: 5,
  scambi: [['cos\'è la bottarga e come si usa?', 'La bottarga sono uova di pesce salate. La pasta cuoce 10 minuti, poi si grattugia sopra.']],
};
export const RECENTE_WEB = { id: 'recente', oreFa: 3, scambi: [['cerca notizie sul Milan', 'Ha vinto due a zero.']], classe: 5 };

export async function semina(app, chat) {
  await app.evaluate(async (_e, { chat, ora }) => {
    const E = globalThis.SN_FILO_EVENTI;
    const T = E.TIPI;
    const ev = [];
    for (const c of chat) {
      const ts = (piu) => new Date(ora - c.oreFa * 3600000 + piu).toISOString();
      ev.push(E.crea(T.CHAT_APERTA, { chat: c.id }, { ts: ts(0), dispositivo: 'prova', autore: 'utente' }));
      c.scambi.forEach(([u, f], i) => {
        ev.push(E.crea(T.MESSAGGIO, { chat: c.id, msg: { role: 'user', text: u } }, { ts: ts(i * 60000 + 1000), dispositivo: 'prova', autore: 'utente' }));
        ev.push(E.crea(T.MESSAGGIO, { chat: c.id, msg: { role: 'filo', text: f, ...(c.classe ? { classeLetta: c.classe } : {}) } }, { ts: ts(i * 60000 + 5000), dispositivo: 'prova', autore: 'filo' }));
      });
      ev.push(E.crea(T.CHAT_CHIUSA, { chat: c.id }, { ts: ts(600000), dispositivo: 'prova', autore: 'utente' }));
      if (c.titolo) ev.push(E.crea(T.CHAT_TITOLO, { chat: c.id, title: c.titolo, kind: 'conversazione' }, { ts: ts(600000), dispositivo: 'prova', autore: 'filo' }));
    }
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
  }, { chat, ora: Date.now() });
}

// `corsia`: elenco di { re, intenzione, pezzi, famiglie, ricordi, ritardoMs } provato sul messaggio, o null per la corsia spenta.
// `giri`: le risposte del modello della chat, con `ritardoMs` o `errore`. `chiede`: elenco di { re, famiglie } del ripiego.
export async function prepara(app, { giri = [], corsia = null, vettoriMs = 0, chiede = [], livello = 'default' } = {}) {
  await app.evaluate(async (_e, { giri, corsia, vettoriMs, chiede, livello }) => {
    const A = globalThis.SN_CONST.ACTIONS;
    await globalThis.SN_STORAGE.updateSettings({
      theme: 'light', useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, autonomia: { livello },
      models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_CHAT_TRIAGE]: 'deepseek-flash', [A.FILO_CHAT_CORSIA]: corsia ? 'jev' : '' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry, jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } },
    });
    await process.mainModule.require(`${_e.app.getAppPath()}/src/main/services/pavimentoIsolato`).prepara();
    globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => fetch(u, o);
    const attesa = (ms, signal) => new Promise((r, no) => {
      setTimeout(r, ms);
      if (signal) signal.addEventListener('abort', () => no(Object.assign(new Error('fermato'), { name: 'AbortError' })), { once: true });
    });
    globalThis.__turno = { chat: [], famiglie: [], corsia: [], embed: 0 };
    const O = globalThis.SN_PROVIDER_OPENROUTER;
    const TEMI = ['bottarga', 'minuti', 'tema', 'sveglia'];
    O.embed = async ({ texts }) => {
      globalThis.__turno.embed += 1;
      if (vettoriMs) await attesa(vettoriMs);
      return { vectors: texts.map((t) => [...TEMI.map((w) => (String(t).toLowerCase().includes(w) ? 1 : 0)), 0.05]) };
    };
    O.decisions = async ({ model, state, questions }) => {
      const m = String((state && state.messaggio) || '');
      globalThis.__turno.corsia.push(m);
      const c = (corsia || []).find((x) => new RegExp(x.re, 'i').test(m)) || {};
      if (c.ritardoMs) await attesa(c.ritardoMs);
      const answers = {};
      for (const nome of Object.keys(questions || {})) {
        let p = 0.04;
        if (nome === 'i_nessuna') p = c.intenzione ? 0.02 : 0.95;
        else if (nome === `i_${c.intenzione}`) p = 0.98;
        else if (nome === 'r_ricordi') p = c.ricordi ?? 0.02;
        else if (nome.startsWith('f_')) p = (c.famiglie || []).includes(nome.slice(2)) ? 0.98 : 0.02;
        answers[nome] = { type: 'noul', noul: p };
      }
      return { answers, model, servedBy: 'TypeSafe', usage: { promptTokens: 300, completionTokens: 0, costUsd: 0.00001 } };
    };
    const base = (attempts) => ({ model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [], toolCalls: [], finishReason: 'stop' });
    const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, onDelta, signal }) => {
      const sistema = testoDi(messages[0] || {});
      if (sistema.includes('"chiede"')) {
        const parole = testoDi(messages[messages.length - 1]);
        globalThis.__turno.famiglie.push(messages.map(testoDi).join('\n'));
        const v = chiede.find((x) => new RegExp(x.re, 'i').test(parole));
        return { ...base(attempts), text: JSON.stringify({ chiede: v ? v.famiglie : [] }) };
      }
      if (!sistema.startsWith(globalThis.SN_CONST.PROMPTS.filoChatStatic())) return { ...base(attempts), text: '{}' };
      // Un giro con `se` risponde solo al messaggio che combacia, una volta: una chiamata che la corsia interrompe non lo consuma.
      const domanda = testoDi(messages.filter((m) => m.role === 'user').pop() || {}).split('IL MESSAGGIO DELL\'UTENTE').pop();
      const suoi = giri.filter((g) => g.se);
      const suo = suoi.find((g) => !g.usato && new RegExp(g.se, 'i').test(domanda));
      const giro = suoi.length ? suo || { text: 'dal modello', ritardoMs: 1500 } : giri[Math.min(n, giri.length - 1)] || { text: 'ok' };
      if (suo) suo.usato = true;
      n += 1;
      globalThis.__turno.chat.push(messages.map(testoDi).join('\n'));
      if (giro.ritardoMs) await attesa(giro.ritardoMs, signal);
      if (giro.errore) throw new Error(giro.errore);
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      const toolCalls = giro.toolCalls || [];
      return { ...base(attempts), text: giro.text || '', toolCalls, finishReason: toolCalls.length ? 'tool_calls' : 'stop' };
    };
  }, { giri, corsia, vettoriMs, chiede, livello });
}

export const timer = (app) => app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.listTimers()).length);
export const tema = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme);
export const visto = (app) => app.evaluate(() => globalThis.__turno);
export const ricordato = (page) => page.locator('.dash-activity-row', { hasText: 'Ricordato dal filo' });
export const conferma = (page) => page.locator('.dash-action-btn-primary:not(.dash-continua)');
