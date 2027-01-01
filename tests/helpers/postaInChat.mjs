// La posta provata dalla chat e dal giro in sottofondo: un modello finto che legge davvero gli esiti, e il Gmail finto in
// una scheda dietro la home. Lo usano posta-gmail.spec.mjs e posta-giro.spec.mjs.

import { expect } from '@playwright/test';
import { home } from './chatFinta.mjs';
import { paginaGmail } from './fintoGmail.mjs';

// Ogni giro: `toolCalls`, oppure `text`, oppure `daEsito` = { re, testo }: il testo nasce da ciò che gli esiti del
// giro prima contengono (il gruppo $1 della regex), come farebbe un modello che risponde con quello che ha letto.
export async function modello(app, giri) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  });
  await app.evaluate(async (_e, g) => {
    globalThis.__chiamate = [];
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, tools, onDelta, onToolCall }) => {
      globalThis.__chiamate.push({ messages: JSON.parse(JSON.stringify(messages)), tools: (tools || []).map((t) => t.function.name) });
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      const calls = (giro.toolCalls || []).map((c) => ({ ...c, arguments: JSON.stringify(c.arguments || {}) }));
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      let text = giro.text || '';
      if (giro.daEsito) {
        const esiti = messages.filter((m) => m.role === 'tool').map((m) => String(m.content)).join('\n');
        const m = esiti.match(new RegExp(giro.daEsito.re));
        text = m ? giro.daEsito.testo.replace('$1', m[1]) : 'Non l\'ho trovato.';
      }
      if (text) { try { onDelta && onDelta(text); } catch (_) {} }
      return {
        model: attempts[0].model, provider: attempts[0].provider, usage: {},
        text, toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop',
      };
    };
  }, giri);
}

export const chiamate = (app) => app.evaluate(() => globalThis.__chiamate || []);
export const esitiDi = (c) => (c ? c.messages.filter((m) => m.role === 'tool').map((m) => String(m.content)).join('\n\n') : '');

// Il Gmail finto in una scheda dietro, la chat della home davanti: come chi scrive a Filo con la posta aperta.
export async function gmailDietro(app, shell, openTab, testServer, opzioni = {}) {
  await app.evaluate((_e, o) => { process.env.FILO_GMAIL_ORIGIN = o; }, testServer.origin);
  const url = testServer.html(paginaGmail(opzioni));
  const gmail = await openTab(url);
  await expect(gmail).toHaveTitle(/Posta in arrivo.*Gmail/);
  await shell.evaluate(async () => {
    const s = await window.filoShell.tabs.snapshot();
    const casa = s.tabs.find((t) => t.url.startsWith('filo://newtab'));
    await window.filoShell.tabs.activate(casa.id);
  });
  const page = await home(app);
  return { gmail, page, url };
}
